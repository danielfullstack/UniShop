const localApiUrl = "http://127.0.0.1:3000/api/v1";

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createApiClient(baseUrl, fetcher = globalThis.fetch) {
  return async function request(path, {
    user, method = "GET", body, signal, query, includeMeta = false, forceRefresh = false,
  } = {}) {
    let endpoint;
    try {
      const base = new URL(baseUrl);
      const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
      if ((base.protocol !== "https:" && !(loopback && base.protocol === "http:")) ||
          base.username || base.password || base.search || base.hash || !/^\/[a-z0-9/-]+$/i.test(path)) {
        throw new Error("Invalid API URL");
      }
      endpoint = new URL(base.href.replace(/\/+$/, "") + path);
      if (query) endpoint.search = query.toString();
    } catch {
      throw new ApiError(0, "API_CONFIG", "La dirección de la API no está configurada correctamente.");
    }

    const send = async (refresh) => {
      signal?.throwIfAborted();
      const headers = { Accept: "application/json" };
      if (user) headers.Authorization = `Bearer ${await user.getIdToken(refresh)}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      signal?.throwIfAborted();
      const timeout = AbortSignal.timeout(8000);
      let response;
      try {
        response = await fetcher(endpoint.href, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
          redirect: "error",
          cache: "no-store",
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        throw new ApiError(0, "API_UNAVAILABLE", "No se pudo conectar con UniShop. Inténtalo de nuevo.");
      }

      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new ApiError(response.status, payload?.error?.code);
      if (!payload || !Object.hasOwn(payload, "data")) {
        throw new ApiError(0, "API_RESPONSE", "UniShop devolvió una respuesta inesperada.");
      }
      return includeMeta ? payload : payload.data;
    };

    try {
      return await send(forceRefresh);
    } catch (error) {
      if (user && !forceRefresh && error instanceof ApiError &&
          error.status === 401 && error.code === "TOKEN_EXPIRED") {
        return send(true);
      }
      throw error;
    }
  };
}

export const apiRequest = createApiClient(
  import.meta.env?.VITE_API_URL || (import.meta.env?.DEV ? localApiUrl : undefined),
);
