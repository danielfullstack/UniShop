import { apiAssetUrl, apiRequest } from "../services/api/client.js";

function withAssetUrls(product) {
  const resolve = (url) => /^\/productos\/\d+\/imagenes\/\d+\/archivo$/.test(url) ? apiAssetUrl(url) : url;
  return { ...product, imagen: resolve(product.imagen), imagenes: product.imagenes.map(resolve) };
}

export const apiProductRepository = {
  categories(signal) {
    return apiRequest("/categorias", { signal });
  },
  list({ pagina = 1, limite = 24, filters, categoryId } = {}, signal) {
    const query = new URLSearchParams({ pagina, limite });
    if (filters) {
      query.set("orden", filters.order);
      if (filters.searchTerm.trim()) query.set("q", filters.searchTerm.trim());
      if (categoryId) query.set("categoria", String(categoryId));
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
