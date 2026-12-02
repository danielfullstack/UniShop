function fieldLabel(key) {
  const text = key.replace(/([a-záéíóúñ])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  return text ? text[0].toLocaleUpperCase("es") + text.slice(1) : "";
}

export function specificationRows(specifications) {
  const rows = [];
  function walk(value, label, path) {
    if (value === null || value === undefined || value === "" ||
        (typeof value === "string" && !value.trim())) return;
    if (Array.isArray(value)) {
      const items = value.filter((item) => item !== null && item !== "");
      if (items.every((item) => typeof item !== "object")) {
        if (items.length) rows.push({ path, label, value: items.map(display).join(", ") });
      } else {
        items.forEach((item, index) => walk(item, `${label} ${index + 1}`, `${path}/${index}`));
      }
      return;
    }
    if (typeof value === "object") {
      Object.entries(value).forEach(([key, item]) => {
        if (key.startsWith("_") || key === "etiquetas") return;
        const field = fieldLabel(key);
        if (field) walk(item, label ? `${label} · ${field}` : field, `${path}/${encodeURIComponent(key)}`);
      });
      return;
    }
    if (label) rows.push({ path, label, value: display(value) });
  }
  walk(specifications, "", "");
  return rows;
}

function display(value) {
  if (typeof value === "boolean") return value ? "Sí" : "No";
  return String(value);
}

export function clampQuantity(quantity, stock) {
  if (!Number.isInteger(stock) || stock < 1) return 0;
  const value = Math.trunc(Number(quantity));
  return Number.isFinite(value) ? Math.min(stock, Math.max(1, value)) : 1;
}
