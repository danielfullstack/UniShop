const catalogFields = [
  [/laptop|portátil|comput/, [["Procesador","text"],["RAM","number",["GB"]],["Almacenamiento","number",["GB","TB"]],["Pantalla","number",["pulgadas"]]]],
  [/celular|teléfono|tablet/, [["RAM","number",["GB"]],["Almacenamiento","number",["GB","TB"]],["Batería","number",["mAh"]],["Pantalla","number",["pulgadas"]]]],
  [/monitor|pantalla/, [["Resolución","text"],["Frecuencia","number",["Hz"]],["Pantalla","number",["pulgadas"]]]],
  [/almacenamiento|disco|ssd/, [["Capacidad","number",["GB","TB"]],["Interfaz","text"]]],
  [/audio|audífono|parlante/, [["Conectividad","text"],["Cancelación de ruido","boolean"]]],
  [/periféric|mouse|ratón|teclado/, [["Conectividad","text"],["DPI","number",["DPI"]]]],
];
export const specUnits = ["GB","TB","Hz","MHz","GHz","mAh","pulgadas","cm","mm","g","kg","W","V","DPI"];

export function categorySpecs(name = "") {
  return catalogFields.find(([pattern])=>pattern.test(name.toLowerCase()))?.[1] ?? [["Modelo","text"]];
}

export function specRows(specs = {}) {
  return Object.entries(specs).filter(([key])=>!key.startsWith("_")).map(([key, value], id)=>{
    const unitValue=value && typeof value==="object" && !Array.isArray(value) &&
      Object.keys(value).length===2 && typeof value.valor==="number" && typeof value.unidad==="string" &&
      specUnits.includes(value.unidad);
    const type=unitValue ? "number" : typeof value === "string" ? "text" :
      typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "existing";
    return {id,key,type,value:type==="existing" ? value : unitValue ? String(value.valor) : String(value),
      unit:unitValue ? value.unidad : "",originalKey:key,originalValue:value};
  });
}

export function buildSpecs(rows) {
  const entries = new Map();
  for (const row of rows) {
    const key=row.key===row.originalKey ? row.key : row.key.trim();
    if (key !== row.originalKey && (!key || key.length>100 || key.startsWith("_") || ["__proto__","constructor","prototype"].includes(key))) {
      throw new Error("Ingresa un nombre válido para cada especificación.");
    }
    if (entries.has(key)) throw new Error(`La especificación «${key}» está repetida.`);
    if (row.type==="number") {
      if (typeof row.originalValue==="number" && String(row.originalValue)===row.value && !row.unit) {
        entries.set(key,row.originalValue);
        continue;
      }
      const raw=String(row.value).trim();
      const n=Number(raw);
      if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(n) || (row.unit && !specUnits.includes(row.unit))) {
        throw new Error(`Revisa el número o la unidad de «${key}».`);
      }
      entries.set(key,row.unit ? {valor:n,unidad:row.unit} : n);
    } else if (row.type==="boolean") {
      if (row.value!=="true"&&row.value!=="false") throw new Error(`Selecciona Sí o No para «${key}».`);
      entries.set(key,row.value==="true");
    } else if (row.type==="existing") {
      entries.set(key,row.value);
    } else {
      if (typeof row.originalValue==="string" && row.value===row.originalValue) {
        entries.set(key,row.originalValue);
        continue;
      }
      const value=String(row.value).trim();
      if (!value || value.length>1000) throw new Error(`Ingresa un valor válido para «${key}».`);
      entries.set(key,value);
    }
  }
  const data=Object.fromEntries(entries);
  if (JSON.stringify(data).length>12000) throw new Error("Las especificaciones superan el tamaño admitido.");
  return data;
}

export function specDescription(data) {
  if (data === null) return "Sin valor";
  if (Array.isArray(data)) return data.map(specDescription).join(", ");
  if (typeof data === "object") return Object.entries(data).map(([key,value])=>`${key}: ${specDescription(value)}`).join(" · ");
  return typeof data === "boolean" ? (data ? "Sí" : "No") : String(data);
}
