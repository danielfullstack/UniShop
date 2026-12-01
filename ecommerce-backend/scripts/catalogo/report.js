import { createHash } from 'node:crypto';
import { normalizeInventory } from './normalize.js';

function sourceStatus(data) {
    const names = {
        activo: 'activo', publicada: 'activo', publicado: 'activo',
        inactivo: 'inactivo', archivado: 'inactivo',
        en_edicion: 'en_edicion', borrador: 'en_edicion',
    };
    if (typeof data.activo === 'boolean') return data.activo ? 'activo' : 'inactivo';
    const state = String(data.estado ?? data.estado_producto ?? '').trim().toLowerCase();
    return Object.hasOwn(names, state) ? names[state] : 'sin_estado_interpretable';
}

function range(values) {
    if (!values.length) return null;
    return values.reduce(({ min, max }, value) => ({ min: Math.min(min, value), max: Math.max(max, value) }),
        { min: values[0], max: values[0] });
}

export function inventoryReport(documents, decisions) {
    const normalized = normalizeInventory(documents);
    const estados = { activo: 0, inactivo: 0, en_edicion: 0, sin_estado_interpretable: 0 };
    const productos = decisions.map((decision, index) => {
        const { data } = documents[index];
        const row = normalized[index];
        const state = sourceStatus(data);
        estados[state]++;
        const normalizaciones = [];
        if (row.sku && row.sku !== data.sku) normalizaciones.push('sku');
        if (row.precio !== null && String(data.precio) !== row.precio) normalizaciones.push('precio');
        if (row.stock !== null && row.stock !== data.stock) normalizaciones.push('stock');
        if (row.categoria && row.categoria !== data.categoria) normalizaciones.push('categoria');
        if (row.marca && row.marca !== data.marca) normalizaciones.push('marca');

        return {
            ...decision, estado_origen: state,
            ...(['candidato', 'importado'].includes(decision.estado) ? { estado_inicial: 'EN_EDICION' } : {}),
            normalizaciones,
            requiere_sku: !row.sku,
            categoria_normalizada: row.categoria || null,
            imagenes: row.images.map((reference, index) => ({
                orden: index + 1,
                huella: createHash('sha256').update(reference.split(/[?#]/, 1)[0]).digest('hex').slice(0, 16),
            })),
        };
    });

    return {
        resumen: {
            total: documents.length,
            estados,
            categorias_normalizadas: [...new Set(normalized.map((row) => row.categoria).filter(Boolean))].sort(),
            marcas: [...new Set(normalized.map((row) => row.marca).filter(Boolean))].sort(),
            sin_sku: productos.filter((row) => row.requiere_sku).length,
            precio_pen: range(normalized.filter((row) => row.precio !== null).map((row) => Number(row.precio))),
            stock: range(normalized.filter((row) => row.stock !== null).map((row) => row.stock)),
            con_descripcion: normalized.filter((row) => row.descripcion).length,
            con_especificaciones: normalized.filter((row) => Object.keys(row.specs).some((key) => key !== 'etiquetas')).length,
            con_etiquetas: normalized.filter((row) => Array.isArray(row.specs.etiquetas) && row.specs.etiquetas.length > 0).length,
            con_imagen: normalized.filter((row) => row.images.length > 0).length,
            con_galeria: normalized.filter((row) => row.images.length > 1).length,
            referencia_imagen_invalida: normalized.filter((row) => row.reasons.includes('IMAGEN_INVALIDA')).length,
            rechazados: productos.filter((row) => row.estado === 'rechazado').length,
        },
        productos,
    };
}
