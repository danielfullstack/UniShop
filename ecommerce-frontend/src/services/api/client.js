const localApiUrl = "http://127.0.0.1:3000/api/v1";

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function endpointFor(baseUrl, path, query) {
  try {
    const base = new URL(baseUrl);
    const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
    if ((base.protocol !== "https:" && !(loopback && base.protocol === "http:")) ||
        base.username || base.password || base.search || base.hash || !/^\/[a-z0-9/-]+$/i.test(path)) {
      throw new Error("Invalid API URL");
    }
    let end = base.pathname.length;
    while (end > 0 && base.pathname[end - 1] === "/") end--;
    const endpoint = new URL(base.origin + base.pathname.slice(0, end) + path);
    if (query) endpoint.search = query.toString();
    return endpoint.href;
  } catch {
    throw new ApiError(0, "API_CONFIG", "La dirección de la API no está configurada correctamente.");
  }
}

export function createApiClient(baseUrl, fetcher = globalThis.fetch) {
  return async function request(path, {
    user, method = "GET", body, signal, query, includeMeta = false, forceRefresh = false,
    file, idempotencyKey, ifMatch, responseType = "json",
  } = {}) {
    const endpoint = endpointFor(baseUrl, path, query);

    const send = async (refresh) => {
      signal?.throwIfAborted();
      const headers = { Accept: responseType === "download" ? "*/*" : responseType === "blob" ? "image/webp,image/png,image/jpeg" : "application/json" };
      if (user) headers.Authorization = `Bearer ${await user.getIdToken(refresh)}`;
      if (ifMatch !== undefined) headers["If-Match"] = `"${ifMatch}"`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (file) {
        headers["Content-Type"] = file.type;
        headers["Idempotency-Key"] = idempotencyKey;
      }
      signal?.throwIfAborted();
      const timeout = AbortSignal.timeout(file ? 30000 : 8000);
      let response;
      try {
        response = await fetcher(endpoint, {
          method,
          headers,
          body: file ?? (body === undefined ? undefined : JSON.stringify(body)),
          signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
          redirect: "error",
          cache: "no-store",
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        throw new ApiError(0, "API_UNAVAILABLE", "No se pudo conectar con UniShop. Inténtalo de nuevo.");
      }

      if (response.ok && ["blob","download"].includes(responseType)) return response.blob();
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

const baseUrl = import.meta.env?.VITE_API_URL || (import.meta.env?.DEV ? localApiUrl : undefined);
export const apiRequest = createApiClient(baseUrl);
export const apiAssetUrl = (path) => endpointFor(baseUrl, path);
