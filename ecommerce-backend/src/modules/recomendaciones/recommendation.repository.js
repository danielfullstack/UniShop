const published = `JOIN public.estados_producto e ON e.id_estado_producto=p.id_estado_producto WHERE e.nombre='ACTIVO'`;
const available = published + ' AND p.stock>0';
const paid = `JOIN public.pagos pg USING(id_pedido) JOIN public.estados_pago ep USING(id_estado_pago)
    JOIN public.metodos_pago mp USING(id_metodo_pago)`;
const genuine = `ep.nombre='APROBADO' AND right(mp.nombre,9)<>'_SIMULADO'
    AND COALESCE(left(pg.referencia,4),'')<>'SIM-'`;
const size = 8;

export function createRecommendationRepository(db) {
    const rows = async (sql,params=[]) => (await db.query(sql,params)).rows;
    const ids = async (sql,params) => (await rows(sql,params)).map((row)=>row.id_producto);
    return {
        featured: () => ids(`SELECT p.id_producto FROM public.productos p ${available}
            ORDER BY p.fecha_creacion DESC,p.id_producto DESC LIMIT ${size}`),
        popular: () => ids(`SELECT p.id_producto FROM public.productos p ${available}
            AND EXISTS (SELECT 1 FROM public.historial_consultas h WHERE h.id_producto=p.id_producto
              AND h.fecha_consulta>=CURRENT_TIMESTAMP-interval '30 days')
            ORDER BY (SELECT count(DISTINCT h.id_usuario) FROM public.historial_consultas h WHERE h.id_producto=p.id_producto
              AND h.fecha_consulta>=CURRENT_TIMESTAMP-interval '30 days') DESC,p.id_producto LIMIT ${size}`),
        bestSellers: () => ids(`SELECT p.id_producto FROM public.productos p
            JOIN public.pedido_detalle d USING(id_producto) ${paid} ${available}
            AND ${genuine} GROUP BY p.id_producto ORDER BY sum(d.cantidad) DESC,p.id_producto LIMIT ${size}`),
        similar: (id) => ids(`WITH origin AS (
                SELECT p.* FROM public.productos p ${published} AND p.id_producto=$1
            ), match AS (
                SELECT p.id_producto, p.id_categoria=o.id_categoria AS category,
                    COALESCE(nullif(lower(btrim(p.marca)),'')=nullif(lower(btrim(o.marca)),''),false) AS brand,
                    COALESCE(p.precio BETWEEN o.precio*0.65 AND o.precio*1.35,false) AS nearby,
                    (SELECT count(*) FROM jsonb_each(o.especificaciones_tecnicas) s
                        WHERE p.especificaciones_tecnicas->s.key=s.value
                          AND jsonb_typeof(s.value) IN ('number','string','boolean')) AS specs,
                    (SELECT count(*) FROM (
                        SELECT unnest(regexp_split_to_array(lower(left(o.caracteristicas,800)),'[^[:alnum:]]+')) token
                        INTERSECT
                        SELECT unnest(regexp_split_to_array(lower(left(p.caracteristicas,800)),'[^[:alnum:]]+'))
                    ) tokens WHERE length(token)>=4) AS features,
                    EXISTS (SELECT 1 FROM public.productos_relacionados r JOIN public.tipos_relacion_producto t USING(id_tipo_relacion)
                        WHERE r.id_producto=o.id_producto AND r.id_producto_relacionado=p.id_producto
                        AND t.nombre='ALTERNATIVO' AND r.activo) AS editorial,
                    abs(p.precio-o.precio) AS difference
                FROM origin o CROSS JOIN public.productos p ${available} AND p.id_producto<>o.id_producto
            ) SELECT id_producto FROM match WHERE editorial OR category OR (brand AND nearby) OR specs>0 OR features>1
            ORDER BY editorial DESC,(category::int*8+brand::int*4+nearby::int*2+least(specs,4)+least(features,4)) DESC,
                difference,id_producto LIMIT ${size}`,[id]),
        complementary: (sources) => ids(`SELECT p.id_producto
            FROM public.productos p JOIN public.productos_relacionados r ON r.id_producto_relacionado=p.id_producto
            JOIN public.tipos_relacion_producto t USING(id_tipo_relacion)
            JOIN public.productos source ON source.id_producto=r.id_producto
            JOIN public.estados_producto origin ON origin.id_estado_producto=source.id_estado_producto
            JOIN public.estados_producto e ON e.id_estado_producto=p.id_estado_producto
            WHERE e.nombre='ACTIVO' AND p.stock>0 AND r.activo AND origin.nombre='ACTIVO'
                AND t.nombre IN ('COMPLEMENTARIO','COMPATIBLE') AND r.id_producto=ANY($1::int[])
                AND NOT p.id_producto=ANY($1::int[])
            GROUP BY p.id_producto ORDER BY count(DISTINCT r.id_producto) DESC,p.id_producto LIMIT ${size}`,[sources]),
        together: (id) => ids(`SELECT p.id_producto FROM public.productos p
            JOIN public.pedido_detalle d USING(id_producto) ${paid}
            JOIN public.pedido_detalle seed ON seed.id_pedido=d.id_pedido AND seed.id_producto=$1
            ${available} AND ${genuine} AND p.id_producto<>$1
            GROUP BY p.id_producto HAVING count(DISTINCT d.id_pedido)>=2
            ORDER BY count(DISTINCT d.id_pedido) DESC,p.id_producto LIMIT ${size}`,[id]),
        recent: (user) => ids(`SELECT p.id_producto FROM public.productos p ${published}
            AND p.id_producto IN (SELECT id_producto FROM public.historial_consultas
                WHERE id_usuario=$1 ORDER BY fecha_consulta DESC,id_consulta DESC LIMIT 80)
            ORDER BY (SELECT max(fecha_consulta) FROM public.historial_consultas
              WHERE id_usuario=$1 AND id_producto=p.id_producto) DESC,p.id_producto LIMIT ${size}`,[user]),
        personal: (user) => ids(`WITH views AS (
            SELECT id_producto FROM public.historial_consultas WHERE id_usuario=$1
            ORDER BY fecha_consulta DESC,id_consulta DESC LIMIT 80
        ), owned AS (
            SELECT DISTINCT d.id_producto FROM public.pedidos o JOIN public.pedido_detalle d USING(id_pedido) ${paid}
             WHERE o.id_usuario=$1 AND ${genuine}
        ), signals AS (
            SELECT id_producto,1 w FROM (SELECT DISTINCT id_producto FROM views) v
            UNION ALL SELECT id_producto,3 FROM public.favoritos WHERE id_usuario=$1
            UNION ALL SELECT id_producto,4 FROM owned
        ), affinity AS (
            SELECT a.id_categoria,lower(nullif(btrim(a.marca),'')) marca,sum(s.w) w
            FROM signals s JOIN public.productos a USING(id_producto) GROUP BY 1,2
        )
        SELECT p.id_producto FROM public.productos p JOIN affinity a ON a.id_categoria=p.id_categoria
            ${available} AND NOT EXISTS(SELECT 1 FROM signals s WHERE s.id_producto=p.id_producto)
            GROUP BY p.id_producto ORDER BY sum(a.w*(CASE WHEN a.marca=lower(btrim(p.marca)) THEN 2 ELSE 1 END)) DESC,
                p.fecha_creacion DESC,p.id_producto LIMIT ${size}`,[user]),
        activeProduct: async (id) => (await rows(`SELECT p.id_producto FROM public.productos p ${published} AND p.id_producto=$1`,[id])).length>0,
        async recordView(user,product) {
            await db.query('SELECT pg_advisory_xact_lock(76391,$1)',[user]);
            await db.query(`INSERT INTO public.historial_consultas(id_usuario,id_producto)
                SELECT $1,$2 WHERE NOT EXISTS (
                    SELECT 1 FROM public.historial_consultas WHERE id_usuario=$1 AND id_producto=$2
                      AND fecha_consulta>=CURRENT_TIMESTAMP-interval '30 minutes'
                ) AND (SELECT count(*) FROM public.historial_consultas
                    WHERE id_usuario=$1 AND fecha_consulta>=CURRENT_TIMESTAMP-interval '1 hour')<30`,[user,product]);
        },
    };
}
