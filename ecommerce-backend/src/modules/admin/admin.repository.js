const orders = {
    recientes: 'fecha_creacion DESC, id_producto DESC',
    nombre: 'nombre ASC, id_producto ASC',
    precio_asc: 'precio ASC, id_producto ASC',
    precio_desc: 'precio DESC, id_producto ASC',
};

const products = `FROM public.productos AS p
    JOIN public.categorias AS c USING (id_categoria)
    JOIN public.estados_producto AS e USING (id_estado_producto)`;
const baseFields = `p.id_producto, p.nombre, p.sku, p.marca, p.precio, p.stock, p.stock_minimo,
    p.id_categoria, c.nombre AS categoria, e.nombre AS estado, p.fecha_creacion, p.xmin::text AS version`;
const detailFields = `${baseFields}, p.descripcion, p.caracteristicas, p.precio_anterior, p.especificaciones_tecnicas,
    p.fecha_actualizacion, (SELECT url FROM public.imagenes_producto i
        WHERE i.id_producto = p.id_producto ORDER BY i.orden LIMIT 1) AS imagen_principal`;
const categoryFields = 'id_categoria, nombre, descripcion, xmin::text AS version';
const productColumns = {
    nombre: 'nombre', sku: 'sku', marca: 'marca', descripcion: 'descripcion', caracteristicas: 'caracteristicas',
    precio: 'precio', precioAnterior: 'precio_anterior', categoriaId: 'id_categoria', stockMinimo: 'stock_minimo',
    especificacionesTecnicas: 'especificaciones_tecnicas',
};
const categoryColumns = { nombre: 'nombre', descripcion: 'descripcion' };

function mutations(changes, columns, update = false) {
    const values = [];
    const keys = Object.keys(columns).filter((key) => Object.hasOwn(changes, key));
    const bindings = keys.map((key) => {
        values.push(changes[key]);
        const binding = `$${values.length}`;
        if (key !== 'especificacionesTecnicas') return binding;
        const json = `${binding}::jsonb`;
        return update ? `(${json} || COALESCE(
            (SELECT jsonb_object_agg(k, v) FROM jsonb_each(especificaciones_tecnicas) AS item(k, v)
             WHERE left(k, 1) = '_'), '{}'::jsonb))` : json;
    });
    return { columns: keys.map((key) => columns[key]), bindings, values };
}

export function createAdminRepository(db) {
    async function one(sql, values) {
        const { rows } = await db.query(sql, values);
        return rows[0];
    }

    return {
        async listProducts(filters) {
            const values = [];
            const param = (value) => { values.push(value); return `$${values.length}`; };
            const predicates = [];
            if (filters.q) {
                const q = param(filters.q);
                predicates.push(`(strpos(lower(p.nombre), lower(${q})) > 0 OR
                    strpos(lower(p.sku), lower(${q})) > 0 OR strpos(lower(p.marca), lower(${q})) > 0)`);
            }
            if (filters.categoria) predicates.push(`p.id_categoria = ${param(filters.categoria)}`);
            if (filters.estado) predicates.push(`e.nombre = ${param(filters.estado)}`);
            if (filters.disponibilidad === 'disponible') predicates.push('p.stock > 0');
            if (filters.disponibilidad === 'agotado') predicates.push('p.stock = 0');
            const where = predicates.length ? 'WHERE ' + predicates.join(' AND ') : '';
            const order = Object.hasOwn(orders, filters.orden) ? orders[filters.orden] : orders.recientes;
            const limit = param(filters.limite);
            const offset = param((filters.pagina - 1) * filters.limite);
            return one(`WITH filtered AS MATERIALIZED (SELECT ${baseFields} ${products} ${where}),
                page AS (SELECT * FROM filtered ORDER BY ${order} LIMIT ${limit} OFFSET ${offset})
                SELECT (SELECT count(*)::int FROM filtered) AS total,
                    COALESCE((SELECT jsonb_agg(page ORDER BY ${order}) FROM (SELECT page.*, image.id_imagen AS imagen_id,image.url AS imagen_url FROM page
                      LEFT JOIN LATERAL (SELECT id_imagen,url FROM public.imagenes_producto i
                        WHERE i.id_producto=page.id_producto ORDER BY i.orden LIMIT 1) image ON true) page), '[]'::jsonb) AS rows`, values);
        },

        getProduct(id, lock = false) {
            return one(`SELECT ${detailFields} ${products} WHERE p.id_producto = $1${lock ? ' FOR UPDATE OF p' : ''}`, [id]);
        },

        async reserveSku(sku, id = null) {
            await db.query('SELECT pg_advisory_xact_lock(41001, hashtext(upper($1)))', [sku]);
            return one(`SELECT 1 FROM public.productos
                WHERE upper(sku) = upper($1) AND ($2::int IS NULL OR id_producto <> $2) LIMIT 1`, [sku, id]);
        },

        async createProduct(input) {
            const data = mutations(input, productColumns);
            return one(`INSERT INTO public.productos (${data.columns.join(', ')}, id_estado_producto)
                SELECT ${data.bindings.join(', ')}, id_estado_producto
                FROM public.estados_producto WHERE nombre = 'EN_EDICION'
                RETURNING id_producto`, data.values);
        },

        async updateProduct(id, input) {
            const data = mutations(input, productColumns, true);
            const sets = data.columns.map((column, index) => `${column} = ${data.bindings[index]}`);
            await db.query(`UPDATE public.productos SET ${sets.join(', ')}
                WHERE id_producto = $${data.values.length + 1}`, [...data.values, id]);
        },

        async setProductState(id, state) {
            return one(`UPDATE public.productos AS p SET id_estado_producto = e.id_estado_producto
                FROM public.estados_producto AS e WHERE p.id_producto = $1 AND e.nombre = $2
                RETURNING p.id_producto`, [id, state]);
        },

        async listCategories() {
            return (await db.query(`SELECT ${categoryFields} FROM public.categorias ORDER BY lower(nombre), id_categoria`)).rows;
        },

        getCategory(id, lock = false) {
            return one(`SELECT ${categoryFields} FROM public.categorias WHERE id_categoria = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
        },

        async reserveCategory(name, id = null) {
            await db.query('SELECT pg_advisory_xact_lock(41002, hashtext(lower($1)))', [name]);
            return one(`SELECT 1 FROM public.categorias
                WHERE lower(btrim(regexp_replace(nombre, '[[:space:]]+', ' ', 'g'))) = lower($1)
                    AND ($2::int IS NULL OR id_categoria <> $2) LIMIT 1`, [name, id]);
        },

        createCategory(input) {
            return one(`INSERT INTO public.categorias (nombre, descripcion) VALUES ($1, $2)
                RETURNING ${categoryFields}`, [input.nombre, input.descripcion ?? null]);
        },

        updateCategory(id, input) {
            const data = mutations(input, categoryColumns);
            const sets = data.columns.map((column, index) => `${column} = ${data.bindings[index]}`);
            return one(`UPDATE public.categorias SET ${sets.join(', ')}
                WHERE id_categoria = $${data.values.length + 1} RETURNING ${categoryFields}`, [...data.values, id]);
        },
    };
}
