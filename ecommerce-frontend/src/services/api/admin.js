import { apiRequest } from "./client.js";

export function createAdminApi(user, request = apiRequest) {
  const send = (path, options) => request("/admin" + path, { user, ...options });
  const gallery = (id) => `/productos/${id}/imagenes`;
  const movements = (id) => `/inventario/productos/${id}/movimientos`;
  const draft = (id) => `/cms/borradores/${id}`;
  return {
    cmsCommercial: (signal) => send("/cms/comercial/estado", { signal }),
    cmsConfig: (id, signal) => send(`${draft(id)}/configuracion`, { signal }),
    cmsSaveConfig: (id, version, body) => send(`${draft(id)}/configuracion`, { method:"PATCH",body,ifMatch:version }),
    cmsCommercialPreview: (id) => send(`${draft(id)}/vista-comercial`),
    cmsTrade: (signal) => send("/cms/comercial", { signal }),
    cmsQuote: (body, signal) => send("/cms/comercial/cotizar", { method:"POST",body,signal }),
    cmsSaveTrade: (clase, id, version, body) => send(`/cms/comercial/operaciones/${clase}${id ? `/${id}` : ""}`,
      { method:id ? "PATCH" : "POST", body, ifMatch:id ? version : undefined }),
    cmsLogo: (id, signal) => send(`/cms/comercial/logos/${id}`, { signal, responseType:"blob" }),
    cmsLogos: (signal) => send("/cms/comercial/logos", { signal }),
    cmsUploadLogo: (file, key) => send("/cms/comercial/logos", { method:"POST",file,idempotencyKey:key }),
    cmsPublication: (signal) => send("/cms/publicacion", { signal }),
    cmsPublish: (id, version, versionPortada) => send(`${draft(id)}/publicar`, {
      method: "POST", body: { versionPortada }, ifMatch: version,
    }),
    cmsRestore: (id) => send(`/cms/historial/${id}/recuperar`, { method: "POST" }),
    cmsDrafts: (signal) => send("/cms/borradores", { signal }),
    cmsDraft: (id, signal) => send(draft(id), { signal }),
    cmsCreate: () => send("/cms/borradores", { method: "POST" }),
    cmsSave: (id, version, banner, body) => send(`${draft(id)}/banners${banner ? `/${banner}` : ""}`, {
      method: banner ? "PATCH" : "POST", body, ifMatch: version,
    }),
    cmsRemove: (id, version, banner) => send(`${draft(id)}/banners/${banner}`, { method: "DELETE", ifMatch: version }),
    cmsOrder: (id, version, body) => send(`${draft(id)}/orden`, { method: "PATCH", body, ifMatch: version }),
    cmsResources: (signal) => send("/cms/recursos", { signal }),
    cmsUpload: (file, idempotencyKey) => send("/cms/recursos", { method: "POST", file, idempotencyKey }),
    cmsReconcile: (id) => send(`/cms/recursos/${id}/reconciliacion`, { method: "POST" }),
    cmsImage: (id, signal) => send(`/cms/recursos/${id}/archivo`, { responseType: "blob", signal }),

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
    previewProductImport: (filas) => send("/productos/importacion/previsualizar", { method:"POST",body:{filas} }),
    importProducts: (filas) => send("/productos/importacion", { method:"POST",body:{filas} }),
    product: (id, signal) => send(`/productos/${id}`, { signal }),
    saveProduct: (id, body) => send(id ? `/productos/${id}` : "/productos", {
      method: id ? "PATCH" : "POST", body,
    }),
    changeState: (id, estado, version) => send(`/productos/${id}/estado`, {
      method: "PATCH", body: { estado, version },
    }),
    relations: (id,signal) => send(`/productos/${id}/relaciones`,{signal}),
    addRelations: (id,body) => send(`/productos/${id}/relaciones`,{method:"POST",body}),
    deactivateRelation: (id,relation) => send(`/productos/${id}/relaciones/${relation}/desactivar`,{method:"PATCH"}),
    notifications: (query,signal) => send("/notificaciones",{query,signal}),
    notificationCount: (signal) => send("/notificaciones/contador",{signal}),
    markNotifications: (key,query) => send(key ? `/notificaciones/${key.replace(":","-")}/leida` : "/notificaciones/leidas",{method:"PATCH",query}),
    adminRoles: (signal) => send("/roles-permisos",{signal}),
    customers: (query,signal) => send("/clientes",{query,signal}),
    customer: (id,query,signal) => send(`/clientes/${id}`,{query,signal}),
    setCustomerState: (id,body) => send(`/clientes/${id}/estado`,{method:"PATCH",body}),
    exportCustomers: (query,format) => send(`/clientes/exportar/${format}`,{query,responseType:"download"}),
    exportCustomerOrders: (id,format) => send(`/clientes/${id}/pedidos/exportar/${format}`,{responseType:"download"}),
    coupons: (query,signal) => send("/cupones",{query,signal}),
    saveCoupon: (id,body) => send(id ? `/cupones/${id}` : "/cupones",{method:id ? "PATCH" : "POST",body}),
    setCouponState: (id,body) => send(`/cupones/${id}/estado`,{method:"PATCH",body}),
    categories: (signal) => send("/categorias", { signal }),
    saveCategory: (id, body) => send(id ? `/categorias/${id}` : "/categorias", {
      method: id ? "PATCH" : "POST", body,
    }),
  };
}

const messages = {
  CMS_DISABLED: "Contenido web no está habilitado en este entorno.",
  CMS_CONFLICT: "El borrador cambió o la clave de carga está en conflicto. Recarga antes de continuar.",
  CMS_INVALID: "Revisa los campos, las imágenes y el límite de la sección.",
  CMS_STORAGE_UNAVAILABLE: "No se pudo confirmar la imagen. Reintenta el mismo archivo o reconcilia la carga.",
  CMS_MEDIA_CONFLICT: "La imagen no supera la verificación de seguridad.",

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
  NOTICE_NOT_FOUND: "La notificación ya no está en el periodo seleccionado.",
  CUSTOMER_SELF: "Tu cuenta administrativa no se puede desactivar desde Clientes.",
  CUSTOMER_NOT_FOUND: "No se encontró el cliente.",
  RELATION_TARGET: "Elige productos distintos y un tipo de relación válido.",
  RELATION_LIMIT: "Se alcanzó el límite de 24 relaciones activas por tipo.",
  RELATION_NOT_FOUND: "Esa relación ya no está disponible.",
  COUPON_INVALID: "Revisa el código, la compra mínima y los datos del cupón.",
  COUPON_VALUE: "El porcentaje debe ser mayor que cero y hasta 100. El monto fijo debe ser positivo.",
  COUPON_DATES: "El fin de vigencia debe ser posterior al inicio.",
  COUPON_CODE_CONFLICT: "Ya existe un cupón con ese código.",
  COUPON_CODE_IN_USE: "El código pertenece a pedidos existentes y debe conservarse.",
  SKU_CONFLICT: "Ya existe un producto con ese SKU.",
  PRODUCT_IMPORT_INVALID: "El archivo debe incluir entre 1 y 50 filas válidas de productos.",
  CATEGORY_CONFLICT: "Ya existe una categoría con ese nombre.",
  CATEGORY_NOT_FOUND: "La categoría seleccionada ya no está disponible.",
  STALE_VERSION: "Otra edición se guardó primero. Recarga el registro antes de volver a guardar.",
  INVALID_PRODUCT_TRANSITION: "Ese cambio de estado no está permitido.",
  PUBLICATION_REQUIREMENTS: "El producto aún tiene requisitos de publicación pendientes.",
};

export function adminErrorMessage(error) {
  if (["CMS_PUBLICATION_INVALID", "CMS_PUBLICATION_DISABLED"].includes(error?.code)) return error.message;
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
