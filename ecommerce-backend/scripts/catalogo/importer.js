import { isDeepStrictEqual } from 'node:util';
import { withTransaction } from '../../src/db/transaction.js';
import { categoryKey, normalizeInventory, skuKey } from './normalize.js';

function matches(row, product, categoryId) {
    return product.id_categoria === categoryId && product.sku === row.sku && product.nombre === row.nombre &&
        product.marca === row.marca && product.precio === row.precio && product.stock === row.stock &&
        product.descripcion === row.descripcion && product.caracteristicas === row.caracteristicas &&
        isDeepStrictEqual(product.especificaciones_tecnicas, row.specs) && isDeepStrictEqual(product.images, row.images);
}

export function inspectInventory(documents) {
    return normalizeInventory(documents).map(({ id, reasons }) => ({
        firestore_id: id, estado: reasons.length ? 'rechazado' : 'pendiente_destino', motivos: reasons,
    }));
}

export function importInventory(pool, inventory, { apply = false } = {}) {
    const candidates = normalizeInventory(inventory.documents);
    return withTransaction(pool, async (db) => {
        if (apply) {
            const { rows: [target] } = await db.query('SELECT current_database() AS name, current_user AS role');
            if (target.name !== 'unishop_catalog_test' || target.role !== 'unishop_catalog_test_owner' ||
                !inventory.projectId.startsWith('demo-')) {
                throw new Error('Escritura reservada a datos sintéticos y base aislada.');
            }
            await db.query('SELECT pg_advisory_xact_lock($1)', [30302]);
        } else {
            await db.query('SET TRANSACTION READ ONLY');
        }
        const { rows: [schema] } = await db.query(`SELECT EXISTS (
            SELECT FROM pg_attribute WHERE attrelid = 'public.productos'::regclass
              AND attname = 'firestore_id' AND NOT attisdropped
        ) AS mapping`);
        if (apply && !schema.mapping) throw new Error('Aplica la migración 003 únicamente en la base aislada.');
        const { rows: categories } = await db.query('SELECT id_categoria, nombre FROM public.categorias');
        const categoryIds = new Map();
        for (const category of categories) {
            const key = categoryKey(category.nombre);
            categoryIds.set(key, categoryIds.has(key) ? null : category.id_categoria);
        }
        const { rows: existing } = await db.query(`
            SELECT p.id_producto, p.id_categoria, p.sku, p.nombre, p.marca, p.precio,
                   p.stock, p.descripcion, p.caracteristicas, p.especificaciones_tecnicas,
                   ${schema.mapping ? 'p.firestore_id' : 'NULL::text AS firestore_id'},
                   ARRAY(SELECT i.url FROM public.imagenes_producto i
                         WHERE i.id_producto=p.id_producto ORDER BY i.orden) AS images
            FROM public.productos p`);
        const byId = new Map(existing.filter((row) => row.firestore_id !== null).map((row) => [row.firestore_id, row]));
        const bySku = new Map();
        for (const product of existing) {
            const key = skuKey(product.sku);
            if (!bySku.has(key)) bySku.set(key, []);
            bySku.get(key).push(product);
        }
        const report = [];
        for (const row of candidates) {
            const reasons = [...row.reasons];
            const item = { firestore_id: row.id, estado: 'rechazado', motivos: reasons };
            const previous = byId.get(row.id);
            if (previous) item.id_producto = previous.id_producto;
            const categoryId = categoryIds.get(row.categoria);
            if (row.categoria && !categoryId) reasons.push('CATEGORIA_DESCONOCIDA_O_AMBIGUA');
            if (bySku.get(row.sku)?.some((product) => product.firestore_id !== row.id)) reasons.push('SKU_OCUPADO_DESTINO');
            if (reasons.length) {
                report.push(item);
                continue;
            }

            if (previous) {
                item.estado = matches(row, previous, categoryId) ? 'sin_cambios' : 'requiere_revision';
                if (item.estado === 'requiere_revision') reasons.push('DATOS_CAMBIARON');
            } else if (!apply) {
                item.estado = 'candidato';
            } else {
                const { rows: [product] } = await db.query(`
                    INSERT INTO public.productos (firestore_id, id_categoria, id_estado_producto, sku,
                        nombre, marca, descripcion, caracteristicas, precio, stock, especificaciones_tecnicas)
                    VALUES ($1, $2, (SELECT id_estado_producto FROM public.estados_producto WHERE nombre = 'EN_EDICION'),
                        $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
                    RETURNING id_producto`,
                [row.id, categoryId, row.sku, row.nombre, row.marca, row.descripcion, row.caracteristicas,
                    row.precio, row.stock, JSON.stringify(row.specs)]);
                await db.query(`INSERT INTO public.imagenes_producto (id_producto, url, orden)
                    SELECT $1, url, pos::int FROM unnest($2::text[]) WITH ORDINALITY AS gallery(url, pos)`,
                [product.id_producto, row.images]);
                item.estado = 'importado';
                item.id_producto = product.id_producto;
            }
            report.push(item);
        }
        return report;
    });
}
