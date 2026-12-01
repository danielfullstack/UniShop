import { z } from 'zod';

const object = z.record(z.string(), z.json());
const count = (input) => {
    if (typeof input !== 'string' && typeof input !== 'number') return null;
    const value = String(input).trim();
    return /^\d+$/.test(value) && Number(value) <= 2147483647 ? Number(value) : null;
};
const money = (input) => {
    if (typeof input !== 'string' && typeof input !== 'number') return null;
    const value = String(input).trim().replace(/^S\/\s*/i, '').replace(',', '.');
    return /^\d{1,8}(\.\d{1,2})?$/.test(value) && Number(value) > 0 ? Number(value).toFixed(2) : null;
};
const clean = (value) => typeof value === 'string' ? value.normalize('NFC').trim() : '';
export const categoryKey = (value) => clean(value).normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ').toLowerCase();
export const skuKey = (value) => clean(value).toUpperCase();

function isImage(value) {
    try {
        const url = new URL(value);
        return !url.username && !url.password &&
            (url.protocol === 'https:' || (url.protocol === 'gs:' && url.pathname.length > 1));
    } catch {
        return false;
    }
}

export function normalizeInventory(documents) {
    const rows = documents.map(({ id, data = {} }) => {
        const reasons = [];
        const sku = skuKey(data.sku);
        const nombre = clean(data.nombre);
        const categoria = categoryKey(data.categoria);
        const marca = clean(data.marca).replace(/\s+/g, ' ') || null;
        const precio = money(data.precio);
        const stock = count(data.stock);
        const rawSpecs = data.especificacionesTecnicas ?? data.especificaciones_tecnicas ?? data.especificaciones ?? {};
        const parsed = object.safeParse(rawSpecs);
        if (!id || id.includes('/') || Buffer.byteLength(id) > 1500 || id.includes('\0')) reasons.push('FIRESTORE_ID_INVALIDO');
        if (!sku || sku.length > 50 || sku.includes('\0')) reasons.push('SKU_OBLIGATORIO_O_INVALIDO');
        if (!nombre || nombre.length > 150 || nombre.includes('\0')) reasons.push('NOMBRE_OBLIGATORIO_O_INVALIDO');
        if (!categoria) reasons.push('CATEGORIA_OBLIGATORIA');
        if ((data.marca != null && typeof data.marca !== 'string') || marca?.length > 100 || marca?.includes('\0')) reasons.push('MARCA_INVALIDA');
        if (precio === null) reasons.push('PRECIO_OBLIGATORIO_O_INVALIDO');
        if (stock === null) reasons.push('STOCK_OBLIGATORIO_O_INVALIDO');
        if (!parsed.success) reasons.push('ESPECIFICACIONES_INVALIDAS');

        const legacyTags = typeof data.etiquetas === 'string' ? data.etiquetas.split(',') : data.etiquetas;
        const specs = parsed.success ? parsed.data : {};
        if (Array.isArray(legacyTags) && !Object.hasOwn(specs, 'etiquetas')) {
            specs.etiquetas = [...new Set(legacyTags.map(clean).filter(Boolean))];
        }
        if ((data.imagenes != null && !Array.isArray(data.imagenes)) ||
            (Array.isArray(data.imagenes) && data.imagenes.some((image) => typeof image !== 'string')) ||
            [data.imagen, data.imagenUrl].some((image) => image != null && typeof image !== 'string')) {
            reasons.push('IMAGEN_INVALIDA');
        }
        const images = [...new Set([data.imagenUrl || data.imagen,
            ...(Array.isArray(data.imagenes) ? data.imagenes : [])].map(clean).filter(Boolean))];
        if (images.some((value) => !isImage(value))) reasons.push('IMAGEN_INVALIDA');
        const descripcion = clean(data.descripcion) || null;
        const caracteristicas = clean(data.caracteristicas) || null;
        if ([data.descripcion, data.caracteristicas].some((value) => value != null && typeof value !== 'string') ||
            [descripcion, caracteristicas].some((value) => value?.includes('\0')) ||
            JSON.stringify(specs).includes('\\u0000')) reasons.push('TEXTO_INVALIDO');

        return {
            id, sku, nombre, categoria, marca, precio, stock, descripcion, caracteristicas,
            specs, images, reasons: [...new Set(reasons)],
        };
    });
    const skus = new Map();
    const ids = new Map();
    for (const { id, sku } of rows) {
        if (sku) skus.set(sku, (skus.get(sku) ?? 0) + 1);
        ids.set(id, (ids.get(id) ?? 0) + 1);
    }
    for (const row of rows) {
        if (skus.get(row.sku) > 1) row.reasons.push('SKU_DUPLICADO_ORIGEN');
        if (ids.get(row.id) > 1) row.reasons.push('FIRESTORE_ID_DUPLICADO_ORIGEN');
    }
    return rows;
}
