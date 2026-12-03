const people = `public.usuarios u JOIN public.roles r USING(id_rol)`;
const customer = `u.id_usuario AS id,u.nombre_completo AS nombre,u.email,u.telefono,u.estado AS activo,
    u.fecha_registro,u.xmin::text AS version`;
const bounds = `SELECT $3::date::timestamp AT TIME ZONE 'America/Lima' AS inicio,
    ($4::date+1)::timestamp AT TIME ZONE 'America/Lima' AS fin`;
const approved = `JOIN public.pagos pg USING(id_pedido) JOIN public.estados_pago ep USING(id_estado_pago)
    JOIN public.metodos_pago mp USING(id_metodo_pago)`;
const simulated = `(right(mp.nombre,9)='_SIMULADO' OR left(pg.referencia,4)='SIM-') IS TRUE`;

export function createCustomerRepository(db) {
    const rows=async (sql,params)=>(await db.query(sql,params)).rows;
    return {
        async summary(desde,hasta) {
            return (await rows(`SELECT count(*)::int AS total,count(*) FILTER(WHERE estado)::int AS activos,
                count(*) FILTER(WHERE NOT estado)::int AS inactivos,
                count(*) FILTER(WHERE fecha_registro >= $1::date::timestamp AT TIME ZONE 'America/Lima'
                  AND fecha_registro < ($2::date+1)::timestamp AT TIME ZONE 'America/Lima')::int AS nuevos
                FROM ${people} WHERE r.nombre='CLIENTE'`,[desde,hasta]))[0];
        },
        list(filter,limit,offset=0) {
            return rows(`WITH bounds AS (${bounds})
              SELECT ${customer} FROM ${people} CROSS JOIN bounds b
              WHERE r.nombre='CLIENTE' AND ($2::boolean IS NULL OR u.estado=$2)
                AND (b.inicio IS NULL OR u.fecha_registro>=b.inicio) AND (b.fin IS NULL OR u.fecha_registro<b.fin)
                AND ($1='' OR strpos(lower(u.nombre_completo),lower($1))>0 OR strpos(lower(u.email),lower($1))>0
                    OR strpos(u.telefono,$1)>0 OR (length(regexp_replace($1,'[^0-9]','','g'))>=3 AND $1 ~ '^[0-9+ ()-]+$'
                    AND strpos(regexp_replace(u.telefono,'[^0-9]','','g'),regexp_replace($1,'[^0-9]','','g'))>0))
              ORDER BY u.fecha_registro DESC,u.id_usuario DESC LIMIT $5 OFFSET $6`,
            [filter.q,filter.estado===undefined ? null : filter.estado==='ACTIVO',
                filter.desde ?? null,filter.hasta ?? null,limit,offset]);
        },
        async find(id) {
            return (await rows(`SELECT ${customer} FROM ${people} WHERE u.id_usuario=$1 AND r.nombre='CLIENTE'`,[id]))[0];
        },
        async metrics(id) {
            return (await rows(`SELECT count(*)::int AS compras,COALESCE(sum(pg.monto),0.00)::text AS acumulado,
                COALESCE(round(avg(pg.monto),2),0.00)::text AS ticket,
                count(*) FILTER(WHERE ${simulated})::int AS compras_simuladas,
                COALESCE(sum(pg.monto) FILTER(WHERE ${simulated}),0.00)::text AS importe_simulado
                FROM public.pedidos p ${approved} WHERE p.id_usuario=$1 AND ep.nombre='APROBADO'`,[id]))[0];
        },
        orders(id,limit,offset=0) {
            return rows(`SELECT p.id_pedido AS id,p.codigo,p.fecha_pedido,e.nombre AS estado,p.total::text,
                a.monto::text AS aprobado,a.simulado
                FROM public.pedidos p JOIN public.estados_pedido e USING(id_estado_pedido)
                LEFT JOIN LATERAL (SELECT pg.monto,${simulated} AS simulado FROM public.pagos pg
                    JOIN public.estados_pago ep USING(id_estado_pago) JOIN public.metodos_pago mp USING(id_metodo_pago)
                    WHERE pg.id_pedido=p.id_pedido AND ep.nombre='APROBADO') a ON true
                WHERE p.id_usuario=$1 ORDER BY p.fecha_pedido DESC,p.id_pedido DESC LIMIT $2 OFFSET $3`,[id,limit,offset]);
        },
        async setActive(id,actor,version,active) {
            return (await rows(`UPDATE public.usuarios u SET estado=$4 FROM public.roles r
                WHERE u.id_usuario=$1 AND u.id_usuario<>$2 AND u.xmin::text=$3 AND r.id_rol=u.id_rol AND r.nombre='CLIENTE'
                RETURNING ${customer}`,[id,actor,version,active]))[0];
        },
    };
}
