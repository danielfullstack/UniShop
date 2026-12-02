export function editorialState(request, imageFailed) {
  if (request.loading) return "loading";
  if (!request.error && !imageFailed && Array.isArray(request.data) &&
      request.data.some((item) => item.tipo === "CARRUSEL")) return "published";
  return "fallback";
}
