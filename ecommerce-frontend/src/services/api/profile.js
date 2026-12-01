import { ApiError, apiRequest } from "./client.js";

const errorMessages = {
  ACCOUNT_DISABLED: "La cuenta está deshabilitada. Contacta con soporte.",
  EMAIL_CONFLICT: "Ese correo ya está asociado a otro perfil. Contacta con soporte.",
  EMAIL_CHANGE_REQUIRED: "El correo de Firebase cambió. Contacta con soporte para actualizarlo.",
  VERIFIED_EMAIL_REQUIRED: "Verifica tu correo para continuar.",
  NAME_REQUIRED: "Introduce tu nombre para completar el perfil.",
  INVALID_PROFILE: "Comprueba el nombre y el teléfono e inténtalo de nuevo.",
  "auth/user-token-expired": "Tu sesión venció. Cierra sesión e inicia sesión de nuevo.",
  "auth/user-disabled": "La cuenta está deshabilitada. Contacta con soporte.",
  "auth/too-many-requests": "Hay demasiados intentos. Espera un momento.",
  "auth/network-request-failed": "No se pudo contactar con Firebase. Comprueba tu conexión.",
};

export function profileErrorMessage(error) {
  if (errorMessages[error?.code]) return errorMessages[error.code];
  if (error instanceof ApiError) {
    if (error.status === 401) return "La sesión ya no es válida. Cierra sesión e inicia sesión de nuevo.";
    if (error.status === 403) return "Tu cuenta no tiene permiso para completar esta operación.";
    if (error.status === 409) return "El perfil tiene un conflicto que requiere revisión.";
    if (error.status === 503) return "UniShop no puede confirmar tu perfil en este momento. Inténtalo de nuevo.";
    if (error.status === 0) return error.message;
  }
  return "No se pudo completar la operación. Inténtalo de nuevo.";
}

export async function loadProfile(user, { signal, forceRefresh = false, name } = {}, request = apiRequest) {
  try {
    return await request("/auth/me", { user, signal, forceRefresh });
  } catch (error) {
    if (error.status !== 403 || error.code !== "PROFILE_REQUIRED") throw error;
    return request("/auth/sync", {
      user, signal, method: "POST", body: name ? { nombre_completo: name } : {},
    });
  }
}

export function patchProfile(user, body) {
  return apiRequest("/users/me", { user, method: "PATCH", body });
}
