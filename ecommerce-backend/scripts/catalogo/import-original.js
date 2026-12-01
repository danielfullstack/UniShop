import { withTransaction } from '../../src/db/transaction.js';
import { categoryKey, normalizeInventory, skuKey } from './normalize.js';

export const ORIGINAL_SOURCE = 'unishop-default-products-918b605';
const proposed = new Set(['computadoras', 'celulares', 'monitores', 'muebles', 'almacenamiento']);
const markerKey = '_origen_catalogo';

export async function importOriginal(pool, inventory, {
    apply = false, targetDatabase = 'unishop_original_test', categoriesSql,
} = {}) {
    const originals = inventory.productos;
    if (inventory.origen !== ORIGINAL_SOURCE || inventory.moneda !== 'PEN' ||
        !Array.isArray(originals) || originals.length !== 8 ||
        originals.some((row) => !Number.isInteger(row.idLegado) || row.idLegado < 1 || row.idLegado > 8 ||
            row.sku !== `UNISHOP-ORIG-${String(row.idLegado).padStart(3, '0')}`) ||
        new Set(originals.map(({ idLegado }) => idLegado)).size !== 8) {
        throw new Error('Inventario legado no reconocido.');
    }
    const rows = normalizeInventory(originals.map((row) => ({
        id: String(row.idLegado),
        data: {
            sku: row.sku, nombre: row.nombre, descripcion: row.descripcion, precio: row.precio,
            stock: row.stock, categoria: row.categoriaDestino, etiquetas: row.etiquetas,
            imagenes: row.imagenesAprobadas,
        },
    })));

    return withTransaction(pool, async (db) => {
        if (apply) {
            const { rows: [target] } = await db.query('SELECT current_database() AS db, current_user AS role');
            const expectedRole = { unishop_original_test: 'unishop_original_test_owner', unishop_dev: 'unishop_dev_app' };
            if (!Object.hasOwn(expectedRole, targetDatabase) || target.db !== targetDatabase ||
                target.role !== expectedRole[targetDatabase]) {
                throw new Error('Destino de escritura no autorizado.');
            }
            await db.query('SELECT pg_advisory_xact_lock($1)', [30501]);
            if (categoriesSql) await db.query(categoriesSql);
            await db.query('LOCK TABLE public.productos IN SHARE ROW EXCLUSIVE MODE');
        } else {
            await db.query('SET TRANSACTION READ ONLY');
        }
        const { rows: categories } = await db.query('SELECT id_categoria, nombre FROM public.categorias');
        const { rows: products } = await db.query('SELECT id_producto, sku, especificaciones_tecnicas FROM public.productos');
        const { rows: [draft] } = await db.query(
            'SELECT id_estado_producto FROM public.estados_producto WHERE nombre = $1', ['EN_EDICION'],
        );
        const report = [];
        const pending = [];
        for (const [index, row] of rows.entries()) {
            const original = originals[index];
            const candidate = {
                id_legado: original.idLegado, sku: row.sku,
                categoria_original: original.categoriaOriginal, categoria_destino: original.categoriaDestino,
                precio_pen: row.precio, stock_historico: row.stock, imagenes_aprobadas: row.images.length,
                estado_inicial: 'EN_EDICION', resultado: 'rechazado', motivos: [...row.reasons],
            };
            report.push(candidate);

            const matches = products.filter((product) => skuKey(product.sku) === row.sku);
            const marker = matches[0]?.especificaciones_tecnicas?.[markerKey];
            if (matches.length) {
                if (matches.length === 1 && matches[0].sku === row.sku && marker?.fuente === ORIGINAL_SOURCE &&
                    marker.id_legado === original.idLegado) {
                    candidate.resultado = 'sin_cambios';
                    candidate.id_producto = matches[0].id_producto;
                } else {
                    candidate.motivos.push('SKU_OCUPADO_DESTINO');
                }
                continue;
            }

            const legacyMatch = products.find((product) => {
                const origin = product.especificaciones_tecnicas?.[markerKey];
                return origin?.fuente === ORIGINAL_SOURCE && origin.id_legado === original.idLegado;
            });
            if (legacyMatch) candidate.motivos.push('SKU_LEGADO_CAMBIADO');
            if (!draft) candidate.motivos.push('ESTADO_EN_EDICION_AUSENTE');
            const matchedCategories = categories.filter(({ nombre }) => categoryKey(nombre) === row.categoria);
            if (matchedCategories.length > 1) candidate.motivos.push('CATEGORIA_AMBIGUA');
            if (!matchedCategories.length && !proposed.has(row.categoria)) candidate.motivos.push('CATEGORIA_DESCONOCIDA');
            if (candidate.motivos.length) continue;

            if (!matchedCategories.length) {
                candidate.resultado = 'pendiente_categoria';
                candidate.motivos.push('CATEGORIA_PROPUESTA_AUSENTE');
                continue;
            }
            candidate.resultado = 'candidato';
            pending.push({ row, original, candidate, categoryId: matchedCategories[0].id_categoria });
        }
        if (!apply) return report;
        if (report.some(({ resultado }) => !['sin_cambios', 'candidato'].includes(resultado))) {
            throw new Error('La importación completa contiene conflictos o categorías pendientes.');
        }

        for (const { row, original, candidate, categoryId } of pending) {
            const specs = { ...row.specs, [markerKey]: { fuente: ORIGINAL_SOURCE, id_legado: original.idLegado } };
            const { rows: [product] } = await db.query(`
                INSERT INTO public.productos (id_categoria, id_estado_producto, sku, nombre, descripcion,
                    precio, stock, especificaciones_tecnicas)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb) RETURNING id_producto`,
            [categoryId, draft.id_estado_producto, row.sku, row.nombre,
                row.descripcion, row.precio, row.stock, JSON.stringify(specs)]);
            if (row.images.length) {
                await db.query(`INSERT INTO public.imagenes_producto (id_producto, url, orden)
                    SELECT $1, url, pos::int FROM unnest($2::text[]) WITH ORDINALITY AS images(url, pos)`,
                [product.id_producto, row.images]);
            }
            candidate.resultado = 'importado';
            candidate.id_producto = product.id_producto;
        }
        return report;
    });
}
