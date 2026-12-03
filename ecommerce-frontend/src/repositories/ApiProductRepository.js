import { apiAssetUrl, apiRequest } from "../services/api/client.js";

export function withAssetUrls(product) {
  const resolve = (url) => /^\/productos\/\d+\/imagenes\/\d+\/archivo$/.test(url) ? apiAssetUrl(url) : url;
  return {
    ...product,
    imagen: resolve(product.imagen),
    imagenes: product.imagenes.map(resolve),
    ...(product.relacionados && { relacionados: product.relacionados.map(withAssetUrls) }),
  };
}

export const apiProductRepository = {
  categories(signal) {
    return apiRequest("/categorias", { signal });
  },
  brands(signal) {
    return apiRequest("/marcas", { signal });
  },
  list({ pagina = 1, limite = 24, filters, categoryId, queryText, brand, discountOnly,
    minPrice, maxPrice, availability, order, ids } = {}, signal) {
    const query = new URLSearchParams({ pagina, limite });
    if (ids?.length) query.set("ids",ids.join(","));
    if (queryText) query.set("q", queryText);
    if (brand) query.set("marca", brand);
    if (discountOnly) query.set("oferta", "true");
    if (categoryId) query.set("categoria", String(categoryId));
    if (minPrice) query.set("precioMin", minPrice);
    if (maxPrice) query.set("precioMax", maxPrice);
    if (availability) query.set("disponibilidad", availability);
    if (order) query.set("orden", order);
    if (filters) {
      query.set("orden", filters.order);
      if (filters.searchTerm.trim()) query.set("q", filters.searchTerm.trim());
      if (filters.minPrice !== "") query.set("precioMin", filters.minPrice);
      if (filters.maxPrice !== "") query.set("precioMax", filters.maxPrice);
      if (filters.onlyAvailable) query.set("disponibilidad", "disponible");
      filters.tags.forEach((tag) => query.append("etiqueta", tag));
    }
    return apiRequest("/productos", { signal, query, includeMeta: true })
      .then(({ data, meta }) => ({ data: data.map(withAssetUrls), meta }));
  },
  get(id, signal) {
    return apiRequest(`/productos/${id}`, { signal }).then(withAssetUrls);
  },
};
