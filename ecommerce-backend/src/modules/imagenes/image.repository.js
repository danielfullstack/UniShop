import { sha256 } from '../../shared/hash.js';

const columns = 'id_imagen, id_producto, url, orden';

export function createImageRepository(db) {
    async function one(sql, values) {
        return (await db.query(sql, values)).rows[0];
    }
    return {
        getProduct(id, lock = false) {
            return one(`SELECT p.id_producto, e.nombre AS estado
                FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
                WHERE p.id_producto=$1${lock ? ' FOR UPDATE OF p' : ''}`, [id]);
        },
        async list(id) {
            return (await db.query(`SELECT ${columns} FROM public.imagenes_producto
                WHERE id_producto=$1 ORDER BY orden`, [id])).rows;
        },
        forPublic(productId, imageId) {
            return one(`SELECT i.url, i.id_producto FROM public.imagenes_producto i
                JOIN public.productos p USING(id_producto)
                JOIN public.estados_producto e USING(id_estado_producto)
                WHERE i.id_producto=$1 AND i.id_imagen=$2 AND e.nombre='ACTIVO'`, [productId, imageId]);
        },
        insert(id, url, order) {
            return one(`INSERT INTO public.imagenes_producto (id_producto,url,orden)
                VALUES ($1,$2,$3) RETURNING ${columns}`, [id, url, order]);
        },
        async detach(productId, imageId) {
            await db.query('DELETE FROM public.imagenes_producto WHERE id_producto=$1 AND id_imagen=$2', [productId, imageId]);
        },
        async lockReferences() {
            await db.query("SET LOCAL lock_timeout = '2s'");
            await db.query('LOCK TABLE public.imagenes_producto IN SHARE MODE');
        },
        async references() {
            const { rows } = await db.query('SELECT url FROM public.imagenes_producto');
            return rows.map(({ url }) => url);
        },
        async reorder(productId, current, ids) {
            const taken = new Set(current.map((row) => row.orden));
            let candidate = 2147483647;
            const temporary = ids.map(() => {
                while (taken.has(candidate)) candidate -= 1;
                return candidate--;
            });
            const sql = `UPDATE public.imagenes_producto i SET orden = u.orden
                FROM unnest($2::int[], $3::int[]) AS u(id,orden)
                WHERE i.id_producto=$1 AND i.id_imagen=u.id`;
            await db.query(sql, [productId, ids, temporary]);
            await db.query(sql, [productId, ids, ids.map((_, index) => index + 1)]);
        },
    };
}

export const galleryRevision = (rows) => sha256(JSON.stringify(rows.map(({ id_imagen, url, orden }) => [id_imagen, orden, url])));
