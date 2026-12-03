const inventory = `FROM public.vw_estado_inventario v
    JOIN public.productos p USING (id_producto)`;

export function createInventoryRepository(db) {
    async function one(sql, params) {
        return (await db.query(sql, params)).rows[0];
    }

    return {
        list({ q, disponibilidad, pagina, limite, producto }) {
            return one(`WITH filtered AS (
                SELECT v.*, p.xmin::text AS version ${inventory}
                WHERE ($1 = '' OR strpos(lower(v.producto), lower($1)) > 0
                    OR strpos(lower(v.sku), lower($1)) > 0 OR strpos(lower(v.categoria), lower($1)) > 0)
                AND ($2::text IS NULL OR v.disponibilidad = $2)
                AND ($5::int IS NULL OR p.id_producto=$5)
            ), page AS (
                SELECT * FROM filtered ORDER BY producto, id_producto LIMIT $3 OFFSET $4
            )
            SELECT (SELECT count(*)::int FROM filtered) AS total,
                COALESCE(jsonb_agg(page ORDER BY producto, id_producto), '[]') AS data FROM page`,
            [q, disponibilidad ?? null, limite, (pagina - 1) * limite, producto ?? null]);
        },
        summary() {
            return one(`SELECT count(*)::int AS productos,
                count(*) FILTER (WHERE disponibilidad = 'AGOTADO')::int AS agotados,
                count(*) FILTER (WHERE disponibilidad = 'STOCK_BAJO')::int AS stock_bajo,
                count(*) FILTER (WHERE disponibilidad = 'DISPONIBLE')::int AS disponibles,
                count(*) FILTER (WHERE tiene_alerta_activa)::int AS alertas_activas,
                COALESCE(sum(stock), 0)::text AS unidades FROM public.vw_estado_inventario`);
        },
        history(id, { pagina, limite }) {
            return one(`SELECT EXISTS (SELECT 1 FROM public.productos WHERE id_producto = $1) AS existe,
                (SELECT count(*)::int FROM public.movimientos_inventario WHERE id_producto = $1) AS total,
                COALESCE(jsonb_agg(page ORDER BY fecha_movimiento DESC, id_movimiento DESC), '[]') AS data
                FROM (SELECT * FROM public.movimientos_inventario WHERE id_producto = $1
                    ORDER BY fecha_movimiento DESC, id_movimiento DESC LIMIT $2 OFFSET $3) page`,
            [id, limite, (pagina - 1) * limite]);
        },
        alerts({ pagina, limite }) {
            return one(`SELECT (SELECT count(*)::int FROM public.alertas_stock WHERE fecha_resolucion IS NULL) AS total,
                COALESCE(jsonb_agg(page ORDER BY fecha_creacion DESC, id_alerta DESC), '[]') AS data
                FROM (SELECT a.*, p.nombre, p.sku FROM public.alertas_stock a JOIN public.productos p USING (id_producto)
                    WHERE fecha_resolucion IS NULL ORDER BY fecha_creacion DESC, id_alerta DESC LIMIT $1 OFFSET $2) page`,
            [limite, (pagina - 1) * limite]);
        },
        lockProduct(id) {
            return one(`SELECT stock, stock_minimo, xmin::text AS version
                FROM public.productos WHERE id_producto = $1 FOR UPDATE`, [id]);
        },
        setStock(id, stock) {
            return one(`UPDATE public.productos SET stock = $2 WHERE id_producto = $1 RETURNING xmin::text AS version`,
                [id, stock]);
        },
        insertMovement(id, userId, type, before, after, reason) {
            return one(`INSERT INTO public.movimientos_inventario
                (id_producto, id_usuario, tipo_movimiento, stock_anterior, stock_nuevo, motivo)
                VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`, [id, userId, type, before, after, reason]);
        },
        // Call within the transaction holding the product row lock or creating the product.
        async reconcileAlert(id, stock, minimum) {
            if (stock > minimum) {
                await db.query(`UPDATE public.alertas_stock SET fecha_resolucion = clock_timestamp()
                    WHERE id_producto = $1 AND fecha_resolucion IS NULL`, [id]);
                return;
            }
            await db.query(`INSERT INTO public.alertas_stock (id_producto, stock_detectado, stock_minimo, mensaje)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (id_producto) WHERE fecha_resolucion IS NULL DO NOTHING`,
            [id, stock, minimum, stock === 0 ? 'Producto agotado' : 'Stock en el mínimo o por debajo']);
        },
    };
}
