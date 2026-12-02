export const blocks = {
  CARRUSEL: "Carrusel principal",
  BANNERS_SECUNDARIOS: "Banners promocionales",
  BANNER_INTERMEDIO: "Banner intermedio",
};

const lima = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
export const limaInput = (value) => value ? lima.format(new Date(value)).replace(" ", "T") : "";

export function bannerForm(form, tipo) {
  const fields = new FormData(form);
  const read = (name) => String(fields.get(name) ?? "").trim();
  const optional = (name) => read(name) || null;
  const time = (name) => read(name) ? `${read(name)}:00-05:00` : null;
  return { tipo, titulo: read("titulo"), subtitulo: optional("subtitulo"), rotulo: optional("rotulo"),
    escritorio: read("escritorio"), movil: read("movil"), altEscritorio: read("altEscritorio"),
    altMovil: read("altMovil"), boton: optional("boton"), destino: optional("destino"),
    habilitado: fields.has("habilitado"), inicio: time("inicio"), fin: time("fin") };
}

export function bannerStatus(item, now = Date.now()) {
  if (!item.habilitado) return "Desactivado";
  if (item.inicio && Date.parse(item.inicio) > now) return "Programado";
  if (item.fin && Date.parse(item.fin) <= now) return "Vencido";
  return "Activo en borrador";
}

export function moveBanner(items, index, step) {
  const order = items.map(({ id }) => id);
  const target = index + step;
  if (target < 0 || target >= order.length) return order;
  [order[index], order[target]] = [order[target], order[index]];
  return order;
}
