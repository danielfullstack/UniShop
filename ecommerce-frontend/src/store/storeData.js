export function catalogLink(filters = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  return query.size ? `/catalogo?${query}` : "/catalogo";
}

export function bannerTarget(target) {
  if (typeof target !== "string" || !/^\/catalogo(?:\/[1-9]\d*)?(?:\?[^#\\\s]*)?$/.test(target)) return null;
  return target;
}

export function priceDisplay(price, previous) {
  if (!Number.isFinite(price) || price <= 0) return null;
  const validPrevious = Number.isFinite(previous) && previous > price ? previous : null;
  return {
    price,
    previous: validPrevious,
    percent: validPrevious ? Math.floor(100 * (validPrevious - price) / validPrevious + 1e-9) : 0,
  };
}

export function catalogBrands(products) {
  const names = new Map();
  for (const { marca } of products) {
    const name = marca?.trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].slice(0, 6);
}

export function categoryIcon(name) {
  const value = name.toLowerCase();
  if (/laptop|portátil/.test(value)) return "laptop";
  if (/celular|teléfono|smartphone/.test(value)) return "phone";
  if (/audio|audífono|parlante/.test(value)) return "audio";
  if (/mouse|ratón/.test(value)) return "mouse";
  if (/teclado/.test(value)) return "keyboard";
  if (/monitor|pantalla/.test(value)) return "monitor";
  if (/almacenamiento|disco/.test(value)) return "disk";
  if (/gaming|accesorio/.test(value)) return "game";
  return "box";
}


export function featuredCategories(categories = []) {
  const order = ["laptop", "phone", "audio", "mouse", "keyboard", "monitor", "disk", "game"];
  const rank = (name) => {
    const position = order.indexOf(categoryIcon(name));
    return position === -1 ? order.length : position;
  };
  return [...categories].sort((a, b) => rank(a.nombre) - rank(b.nombre)).slice(0, 8);
}
