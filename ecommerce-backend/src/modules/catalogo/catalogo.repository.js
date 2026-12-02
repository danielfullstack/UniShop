const orders = Object.freeze({
    recientes: 'p.fecha_creacion DESC, p.id_producto DESC',
    precio_asc: 'p.precio ASC, p.id_producto ASC',
    precio_desc: 'p.precio DESC, p.id_producto ASC',
    nombre: 'p.nombre ASC, p.id_producto ASC',
});

const fields = (category) => `p.id_producto, p.nombre, p.sku, p.marca, p.descripcion, p.caracteristicas,
    p.precio, p.precio_anterior, p.stock, p.fecha_creacion, p.especificaciones_tecnicas, p.id_categoria, ${category},
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id_imagen, 'url', i.url) ORDER BY i.orden)
        FROM public.imagenes_producto AS i WHERE i.id_producto = p.id_producto), '[]'::jsonb) AS imagenes`;
const publicProducts = `FROM public.productos AS p
    JOIN public.estados_producto AS e USING (id_estado_producto)
    JOIN public.categorias AS c USING (id_categoria)
    WHERE e.nombre = 'ACTIVO'`;

export function createCatalogRepository(database) {
    return {
        async list(filters) {
            const values = [];
            const param = (value) => { values.push(value); return `$${values.length}`; };
            const predicates = [];
            if (filters.q) {
                const q = param(filters.q);
                predicates.push(`(strpos(lower(p.nombre), lower(${q})) > 0 OR
                    strpos(lower(p.marca), lower(${q})) > 0 OR strpos(lower(p.sku), lower(${q})) > 0 OR
                    strpos(lower(c.nombre), lower(${q})) > 0)`);
            }
            if (filters.marca) predicates.push(`lower(btrim(p.marca)) = lower(${param(filters.marca)})`);
            if (filters.oferta) predicates.push('p.precio_anterior > p.precio AND p.stock > 0');
            if (filters.categoria) predicates.push(`p.id_categoria = ${param(filters.categoria)}`);
            if (filters.precioMin !== undefined) predicates.push(`p.precio >= ${param(filters.precioMin)}`);
            if (filters.precioMax !== undefined) predicates.push(`p.precio <= ${param(filters.precioMax)}`);
            if (filters.disponibilidad === 'disponible') predicates.push('p.stock > 0');
            if (filters.disponibilidad === 'agotado') predicates.push('p.stock = 0');
            if (filters.etiqueta?.length) {
                predicates.push(`ARRAY(SELECT lower(tag)
                    FROM jsonb_array_elements_text(CASE
                        WHEN jsonb_typeof(p.especificaciones_tecnicas->'etiquetas') = 'array'
                        THEN p.especificaciones_tecnicas->'etiquetas' ELSE '[]'::jsonb END) AS tag)
                    @> ${param(filters.etiqueta.map((tag) => tag.toLowerCase()))}::text[]`);
            }
            const where = predicates.length ? ' AND ' + predicates.join(' AND ') : '';
            const limit = param(filters.limite);
            const offset = param((filters.pagina - 1) * filters.limite);
            const order = Object.hasOwn(orders, filters.orden) ? orders[filters.orden] : orders.recientes;
            const { rows: [record] } = await database.query(`
                WITH filtered AS MATERIALIZED (
                    SELECT p.id_producto, p.nombre, p.precio, p.fecha_creacion ${publicProducts}${where}
                ), page AS (
                    SELECT p.* FROM filtered AS p ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}
                )
                SELECT (SELECT count(*)::int FROM filtered) AS total,
                       COALESCE((SELECT jsonb_agg(data ORDER BY ${order.replaceAll('p.', 'data.')}) FROM (
                           SELECT ${fields('c.nombre AS categoria')}
                           FROM page JOIN public.productos AS p USING (id_producto)
                           JOIN public.categorias AS c ON c.id_categoria = p.id_categoria
                       ) AS data), '[]'::jsonb) AS productos`, values);
            return record;
        },

        async get(id) {
            const { rows } = await database.query(
                `SELECT ${fields('c.nombre AS categoria')}, COALESCE((
                    SELECT jsonb_agg(related ORDER BY related.nombre, related.id_producto)
                    FROM (
                        SELECT ${fields('c.nombre AS categoria')} ${publicProducts}
                            AND EXISTS (
                                SELECT 1 FROM public.productos_relacionados r
                                WHERE r.id_producto = $1 AND r.id_producto_relacionado = p.id_producto AND r.activo
                            )
                        ORDER BY p.nombre, p.id_producto
                        LIMIT 4
                    ) related
                ), '[]'::jsonb) AS relacionados
                ${publicProducts} AND p.id_producto = $1`, [id],
            );
            return rows[0];
        },

        async brands() {
            const { rows } = await database.query(`SELECT min(btrim(p.marca)) AS nombre
                ${publicProducts} AND nullif(btrim(p.marca), '') IS NOT NULL
                GROUP BY lower(btrim(p.marca)) ORDER BY lower(btrim(p.marca))`);
            return rows;
        },

        async categories() {
            const { rows } = await database.query(
                'SELECT id_categoria AS id, nombre FROM public.categorias ORDER BY nombre, id_categoria',
            );
            return rows;
        },
    };
}
