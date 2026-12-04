import { z } from 'zod';
import { withTransaction } from '../../db/transaction.js';
import { createAdminRepository } from './admin.repository.js';
import { createProductInTransaction } from './admin.service.js';
import { schemas } from './admin.validator.js';

export const productImportRows = z.array(z.record(z.string(), z.unknown())).min(1).max(50);
const maxStock = 2147483647;
const acceptedFields = new Set([
    'fila', 'sku', 'nombre', 'categoria', 'marca', 'precio', 'precioAnterior', 'stock', 'stockMinimo',
    'descripcion', 'caracteristicas', 'especificacionesTecnicas',
]);

const folded = (value) => String(value ?? '').trim().replace(/\s+/gu, ' ').normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '').toLocaleLowerCase('es-PE');

function fieldText(value) {
    return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function decimal(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value.toFixed(2);
    let text = fieldText(value).replace(/^(?:S\/|PEN)\s*/iu, '').replace(/\s/gu, '');
    if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/u.test(text)) text = text.replace(/,/gu, '');
    else if (/^\d+,\d{1,2}$/u.test(text)) text = text.replace(',', '.');
    return text;
}

function count(value, fallback) {
    const text = fieldText(value);
    if (!text) return fallback;
    const normalized = /^\d{1,3}(?:,\d{3})+$/u.test(text) ? text.replace(/,/gu, '') : text;
    if (!/^\d+$/u.test(normalized)) return null;
    const parsed = Number(normalized);
    return Number.isSafeInteger(parsed) && parsed <= maxStock ? parsed : null;
}

function addError(errors, campo, codigo, mensaje) {
    errors.push({ campo, codigo, mensaje });
}

function normalizeRows(rows, categories) {
    const byCategory = new Map(categories.map(({ id_categoria, nombre }) => [folded(nombre), id_categoria]));
    const normalized = rows.map((raw, index) => {
        const fila = Number.isInteger(raw.fila) && raw.fila >= 2 ? raw.fila : index + 2;
        const errores = [];
        const unknown = Object.keys(raw).filter((key) => !acceptedFields.has(key));
        for (const key of unknown) addError(errores, key, 'COLUMNA_DESCONOCIDA', 'Retira la columna o usa la plantilla descargable.');

        const sku = fieldText(raw.sku);
        const nombre = fieldText(raw.nombre);
        const categoria = fieldText(raw.categoria);
        const categoriaId = byCategory.get(folded(categoria));
        if (!categoriaId) addError(errores, 'categoria', 'CATEGORIA_NO_EXISTE', 'La categoría no existe. Elige una del catálogo actual.');

        let especificacionesTecnicas;
        const specsValue = raw.especificacionesTecnicas;
        if (specsValue && typeof specsValue === 'object' && !Array.isArray(specsValue)) {
            especificacionesTecnicas = specsValue;
        } else if (fieldText(specsValue)) {
            try {
                especificacionesTecnicas = JSON.parse(fieldText(specsValue));
                if (!especificacionesTecnicas || typeof especificacionesTecnicas !== 'object' || Array.isArray(especificacionesTecnicas)) {
                    throw new Error('object');
                }
            } catch {
                addError(errores, 'especificacionesTecnicas', 'ESPECIFICACIONES_INVALIDAS', 'Usa un objeto JSON válido o deja el campo vacío.');
            }
        }

        const stock = count(raw.stock, 0);
        const stockMinimo = count(raw.stockMinimo, 5);
        if (stock === null) addError(errores, 'stock', 'STOCK_INVALIDO', 'El stock debe ser un entero entre 0 y 2147483647.');
        if (stockMinimo === null || stockMinimo < 1) addError(errores, 'stockMinimo', 'STOCK_MINIMO_INVALIDO', 'El mínimo debe ser un entero entre 1 y 2147483647.');

        const precio = decimal(raw.precio);
        const previousText = fieldText(raw.precioAnterior);
        const precioAnterior = previousText ? decimal(previousText) : null;
        const candidate = {
            nombre,
            sku,
            marca: fieldText(raw.marca) || null,
            descripcion: fieldText(raw.descripcion) || null,
            caracteristicas: fieldText(raw.caracteristicas) || null,
            precio,
            precioAnterior,
            categoriaId: categoriaId ?? 0,
            stockMinimo: stockMinimo ?? 5,
            ...(especificacionesTecnicas && { especificacionesTecnicas }),
        };
        const parsed = schemas.product.safeParse(candidate);
        if (!parsed.success) {
            for (const issue of parsed.error.issues) {
                const field = String(issue.path[0] ?? 'fila');
                const message = field === 'sku' ? 'Usa un SKU único con letras, números, punto, guion o guion bajo.'
                    : field === 'precio' ? 'Ingresa un precio positivo con hasta dos decimales.'
                        : field === 'nombre' ? 'El nombre es obligatorio y admite hasta 150 caracteres.'
                            : field === 'categoriaId' ? 'Selecciona una categoría existente.'
                                : 'Revisa este campo y su formato.';
                if (!errores.some((error) => error.campo === field)) addError(errores, field, 'CAMPO_INVALIDO', message);
            }
        }
        if (precioAnterior && parsed.success && Number(precioAnterior) <= Number(precio)) {
            addError(errores, 'precioAnterior', 'PRECIO_ANTERIOR_INVALIDO', 'El precio anterior debe ser mayor al precio actual.');
        }
        return { fila, sku, nombre, categoria, precio, stock, errores, producto: parsed.success ? parsed.data : null };
    });

    const skuCounts = new Map();
    for (const row of normalized) {
        if (!row.sku) continue;
        const key = row.sku.toLocaleUpperCase('en-US');
        skuCounts.set(key, (skuCounts.get(key) ?? 0) + 1);
    }
    for (const row of normalized) {
        if (row.sku && skuCounts.get(row.sku.toLocaleUpperCase('en-US')) > 1) {
            addError(row.errores, 'sku', 'SKU_DUPLICADO_ARCHIVO', 'El SKU aparece más de una vez en el archivo.');
        }
    }
    return normalized;
}

function summarize(rows) {
    const validas = rows.filter((row) => row.errores.length === 0).length;
    return {
        total: rows.length,
        validas,
        rechazadas: rows.length - validas,
        filas: rows.map(({ fila, sku, nombre, categoria, precio, stock, errores }) => ({
            fila, sku, nombre, categoria, precio, stock, errores,
        })),
    };
}

async function categories(database) {
    return (await database.query('SELECT id_categoria,nombre FROM public.categorias ORDER BY id_categoria')).rows;
}

export function createProductImportService(database) {
    return {
        async preview(rows) {
            const result = normalizeRows(rows, await categories(database));
            const skus = [...new Set(result.filter((row) => row.producto).map((row) => row.sku.toUpperCase()))];
            if (skus.length) {
                const existing = new Set((await database.query(
                    'SELECT upper(sku) AS sku FROM public.productos WHERE upper(sku)=ANY($1::text[])', [skus],
                )).rows.map(({ sku }) => sku));
                for (const row of result) {
                    if (existing.has(row.sku.toUpperCase())) {
                        addError(row.errores, 'sku', 'SKU_YA_EXISTE', 'Ya existe un producto con este SKU. No se sobrescribirá.');
                    }
                }
            }
            return summarize(result);
        },
        import(rows, actorId) {
            return withTransaction(database, async (client) => {
                const repository = createAdminRepository(client);
                const result = normalizeRows(rows, await categories(client));
                const bySku = new Map(result.filter((row) => row.producto && !row.errores.length)
                    .map((row) => [row.sku.toUpperCase(), row]));
                for (const sku of [...bySku.keys()].sort((a, b) => (a < b ? -1 : Number(a > b)))) {
                    const row = bySku.get(sku);
                    if (await repository.reserveSku(row.sku)) {
                        addError(row.errores, 'sku', 'SKU_YA_EXISTE', 'Ya existe un producto con este SKU. No se sobrescribirá.');
                    }
                }
                const imported = [];
                for (const row of result.filter((entry) => entry.producto && !entry.errores.length)) {
                    const product = await createProductInTransaction(repository, client, row.producto, {
                        initialStock: row.stock,
                        actorId,
                        reason: `Stock inicial de importación masiva, fila ${row.fila}`,
                    });
                    imported.push({ fila: row.fila, id: product.id_producto, sku: product.sku, nombre: product.nombre,
                        estado: 'EN_EDICION', stock: product.stock });
                }
                return { ...summarize(result), importados: imported.length, productos: imported };
            });
        },
    };
}
