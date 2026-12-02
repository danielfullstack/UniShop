export const orderLabels = {
  recientes: "Más recientes",
  precio_asc: "Menor precio primero",
  precio_desc: "Mayor precio primero",
  nombre: "Nombre de A a Z",
};

export const availabilityLabels = { disponible: "Disponibles", agotado: "Agotados" };
const pricePattern = /^\d{1,8}(?:\.\d{1,2})?$/;
const stockLimit = 2147483647;

export function readCatalogFilters(params) {
  const get = (key) => (params.get(key) ?? "").trim();
  const minimum = get("precioMin");
  const maximum = get("precioMax");
  const categoria = get("categoria");
  const orden = get("orden");
  const disponibilidad = get("disponibilidad");
  const pagina = get("pagina");
  return {
    q: get("q").slice(0, 150),
    categoria: /^[1-9]\d{0,9}$/.test(categoria) && Number(categoria) <= stockLimit ? categoria : "",
    marca: get("marca").slice(0, 100),
    precioMin: pricePattern.test(minimum) ? minimum : "",
    precioMax: pricePattern.test(maximum) ? maximum : "",
    disponibilidad: Object.hasOwn(availabilityLabels, disponibilidad) ? disponibilidad : "",
    oferta: get("oferta") === "true" ? "true" : "",
    orden: Object.hasOwn(orderLabels, orden) ? orden : "recientes",
    pagina: /^[1-9]\d{0,4}$/.test(pagina) && Number(pagina) <= 10000 ? Number(pagina) : 1,
  };
}

export function priceRangeIssue(minimum, maximum) {
  if ([minimum, maximum].some((value) => value !== "" && !pricePattern.test(value))) {
    return "Usa importes entre S/ 0 y S/ 99,999,999.99, con hasta dos decimales.";
  }
  if (minimum !== "" && maximum !== "" && Number(minimum) > Number(maximum)) {
    return "El precio mínimo debe ser menor o igual al máximo.";
  }
  return "";
}

export function catalogParams(current, updates) {
  const values = { ...current, pagina: 1, ...updates };
  return new URLSearchParams(Object.entries(values).filter(([key, value]) =>
    value && !(key === "pagina" && Number(value) === 1) && !(key === "orden" && value === "recientes")));
}
