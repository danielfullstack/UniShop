import { apiRequest } from "./client.js";

export function createAdminApi(user, request = apiRequest) {
  const send = (path, options) => request("/admin" + path, { user, ...options });
  return {
    products: (query, signal) => send("/productos", { query, signal, includeMeta: true }),
    product: (id, signal) => send(`/productos/${id}`, { signal }),
    saveProduct: (id, body) => send(id ? `/productos/${id}` : "/productos", {
      method: id ? "PATCH" : "POST", body,
    }),
    changeState: (id, estado, version) => send(`/productos/${id}/estado`, {
      method: "PATCH", body: { estado, version },
    }),
    categories: (signal) => send("/categorias", { signal }),
    saveCategory: (id, body) => send(id ? `/categorias/${id}` : "/categorias", {
      method: id ? "PATCH" : "POST", body,
    }),
  };
}

const messages = {
  ACTIVE_PRODUCT_FIELDS: "Desactiva el producto antes de cambiar su SKU o de vaciar su descripción.",
  SKU_CONFLICT: "Ya existe un producto con ese SKU.",
  CATEGORY_CONFLICT: "Ya existe una categoría con ese nombre.",
  CATEGORY_NOT_FOUND: "La categoría seleccionada ya no está disponible.",
  STALE_VERSION: "Otra edición se guardó primero. Recarga el registro antes de volver a guardar.",
  INVALID_PRODUCT_TRANSITION: "Ese cambio de estado no está permitido.",
  PUBLICATION_REQUIREMENTS: "El producto aún tiene requisitos de publicación pendientes.",
};

export function adminErrorMessage(error) {
  if (Object.hasOwn(messages, error?.code)) return messages[error.code];
  switch (error?.status) {
    case 400: return "Revisa los campos del formulario o los filtros.";
    case 401: return "La sesión expiró. Confirma tu identidad para continuar.";
    case 403: return "La cuenta ya no tiene acceso administrativo.";
    case 404: return "El registro solicitado ya no está disponible.";
    case 409: return "El cambio entra en conflicto con los datos actuales.";
    case 503: return "La administración está temporalmente fuera de servicio.";
    default: return "No se pudo completar la operación. Inténtalo de nuevo.";
  }
}
