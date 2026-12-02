import { apiRequest } from "./client.js";

export function createAdminApi(user, request = apiRequest) {
  const send = (path, options) => request("/admin" + path, { user, ...options });
  const gallery = (id) => `/productos/${id}/imagenes`;
  const movements = (id) => `/inventario/productos/${id}/movimientos`;
  return {
    inventory: (query, signal) => send("/inventario", { query, signal, includeMeta: true }),
    inventorySummary: (signal) => send("/inventario/indicadores", { signal }),
    stockAlerts: (query, signal) => send("/inventario/alertas", { query, signal, includeMeta: true }),
    movements: (id, query, signal) => send(movements(id), { query, signal, includeMeta: true }),
    recordMovement: (id, body) => send(movements(id), { method: "POST", body }),
    gallery: (id, signal) => send(gallery(id), { signal }),
    uploadImage: (id, file, idempotencyKey) => send(gallery(id), { method: "POST", file, idempotencyKey }),
    uploadStatus: (id, uploadId) => send(`${gallery(id)}/cargas/${uploadId}`),
    imagePreview: (path, signal) => request(path, { user, signal, responseType: "blob" }),
    reorderImages: (id, revision, ids) => send(`${gallery(id)}/orden`, { method: "PATCH", body: { revision, ids } }),
    mainImage: (id, imageId, revision) => send(`${gallery(id)}/${imageId}/principal`, { method: "PATCH", body: { revision } }),
    removeImage: (id, imageId, revision) => send(`${gallery(id)}/${imageId}`, { method: "DELETE", body: { revision } }),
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
  STALE_INVENTORY: "El inventario cambió. Consulta el historial antes de repetir el movimiento.",
  INVENTORY_RANGE: "El stock resultante está fuera del rango permitido.",
  INVENTORY_UNCHANGED: "El conteo coincide con el stock actual.",
  ACTIVE_IMAGE_REQUIRED: "Un producto activo debe conservar una imagen principal aprobada.",
  GALLERY_STALE: "La galería cambió. Recárgala y vuelve a intentar.",
  GALLERY_LIMIT: "La galería alcanzó su límite de imágenes.",
  IMAGE_STORAGE_DISABLED: "El almacenamiento de imágenes aún no está habilitado.",
  IMAGE_STORAGE_UNAVAILABLE: "El almacenamiento está temporalmente fuera de servicio.",
  IMAGE_TOO_LARGE: "La imagen supera el límite de 5 MiB.",
  IMAGE_DIMENSIONS: "La imagen debe medir hasta 4096 × 4096 píxeles.",
  IMAGE_INVALID: "Usa una imagen JPEG, PNG o WebP estática y sin daños. Si es animada, exporta un solo cuadro.",
  IMAGE_TYPE: "El contenido debe coincidir con un archivo JPEG, PNG o WebP.",
  IMAGE_DUPLICATE: "La misma imagen ya está en esta galería.",
  IMAGE_UPLOAD_RETIRED: "Esta carga se retiró. Selecciona el archivo de nuevo para cargarlo.",
  IMAGE_BUCKET_MISMATCH: "La referencia corresponde a otra configuración de almacenamiento.",
  IMAGE_UPLOAD_CONFLICT: "La clave de carga ya corresponde a otro archivo.",
  IMAGE_BUSY: "Hay otras imágenes procesándose. Reintenta en unos segundos.",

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
