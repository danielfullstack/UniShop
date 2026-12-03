const commercial = `
bounds AS (
 SELECT $1::date::timestamp AT TIME ZONE 'America/Lima' AS desde,
        ($2::date+1)::timestamp AT TIME ZONE 'America/Lima' AS hasta
), scope AS NOT MATERIALIZED (
 SELECT p.*,e.nombre AS estado
 FROM public.pedidos p JOIN public.estados_pedido e USING(id_estado_pedido)
 WHERE ($4::text IS NULL OR e.nombre=$4)
 AND ($3::int IS NULL OR EXISTS (
   SELECT 1 FROM public.pedido_detalle d JOIN public.productos pr USING(id_producto)
   WHERE d.id_pedido=p.id_pedido AND pr.id_categoria=$3
 ))
), attempts AS (
 SELECT pg.id_pago,pg.id_pedido,pg.monto,pg.fecha_pago,pm.nombre AS metodo,pe.nombre AS resultado,
   (right(pm.nombre,9)='_SIMULADO' OR left(pg.referencia,4)='SIM-') IS TRUE AS simulado
 FROM public.pagos pg JOIN public.estados_pago pe USING(id_estado_pago)
 JOIN public.metodos_pago pm USING(id_metodo_pago)
 CROSS JOIN bounds b
 WHERE pg.fecha_pago>=b.desde AND pg.fecha_pago<b.hasta AND ($5::text IS NULL OR pm.nombre=$5)
), paid AS (
 SELECT a.*,p.codigo,p.id_usuario,p.descuento,p.costo_envio,p.codigo_cupon,
       CASE WHEN left(p.observaciones,16)='CHECKOUT_SIM_V1:'
         THEN (substring(p.observaciones FROM 17)::jsonb->>'ahorro')::numeric ELSE 0 END AS ahorro_productos,
       (a.fecha_pago AT TIME ZONE 'America/Lima')::date AS dia
 FROM attempts a JOIN scope p USING(id_pedido) WHERE a.resultado='APROBADO'
), period_orders AS (
 SELECT p.* FROM scope p CROSS JOIN bounds b
 WHERE p.fecha_pedido>=b.desde AND p.fecha_pedido<b.hasta
 AND ($5::text IS NULL OR EXISTS (
   SELECT 1 FROM public.pagos pg JOIN public.metodos_pago pm USING(id_metodo_pago)
   WHERE pg.id_pedido=p.id_pedido AND pm.nombre=$5
 ))
), items AS (
 SELECT d.id_producto,d.nombre_producto,d.sku_producto,d.cantidad,d.subtotal,
        c.nombre AS categoria,p.id_pedido
 FROM paid p JOIN public.pedido_detalle d USING(id_pedido)
 JOIN public.productos pr USING(id_producto) JOIN public.categorias c USING(id_categoria)
 WHERE $3::int IS NULL OR c.id_categoria=$3
), inventory AS (
 SELECT v.* FROM public.vw_estado_inventario v JOIN public.productos p USING(id_producto)
 WHERE $3::int IS NULL OR p.id_categoria=$3
)`;

const series = {
 dias: `SELECT dia::text AS periodo,sum(monto)::text AS aprobado FROM paid GROUP BY dia ORDER BY dia DESC`,
 ventas: `SELECT dia::text AS periodo,count(*) AS pagados,sum(monto)::text AS aprobado,
   COALESCE(sum(monto) FILTER(WHERE simulado),0.00)::text AS simulado,
   COALESCE(sum(monto) FILTER(WHERE NOT simulado),0.00)::text AS real,
   sum(descuento)::text AS cupones,sum(costo_envio)::text AS envio FROM paid GROUP BY dia ORDER BY dia`,
 meses: `SELECT to_char(dia,'YYYY-MM') AS periodo,count(*) AS pagados,sum(monto)::text AS aprobado,
   COALESCE(sum(monto) FILTER(WHERE simulado),0.00)::text AS simulado,
   COALESCE(sum(monto) FILTER(WHERE NOT simulado),0.00)::text AS real FROM paid GROUP BY 1 ORDER BY 1`,
 pedidos: `SELECT codigo,estado,(fecha_pedido AT TIME ZONE 'America/Lima')::text AS fecha,total::text
   FROM period_orders ORDER BY fecha_pedido DESC,id_pedido DESC`,
 estados: `SELECT estado,count(*) AS pedidos FROM period_orders GROUP BY estado ORDER BY pedidos DESC,estado`,
 productos: `SELECT max(nombre_producto) AS producto,sku_producto AS sku,sum(cantidad) AS unidades,
   sum(subtotal)::text AS importe FROM items GROUP BY id_producto,sku_producto ORDER BY unidades DESC,id_producto,sku_producto`,
 categorias: `SELECT categoria,sum(cantidad) AS unidades,sum(subtotal)::text AS importe
   FROM items GROUP BY categoria ORDER BY sum(subtotal) DESC,categoria`,
 metodos: `SELECT metodo,count(*) AS pagos,sum(monto)::text AS aprobado,
   COALESCE(sum(monto) FILTER(WHERE simulado),0.00)::text AS simulado,
   COALESCE(sum(monto) FILTER(WHERE NOT simulado),0.00)::text AS real FROM paid GROUP BY metodo ORDER BY sum(monto) DESC,metodo`,
 inventario: `SELECT sku,producto,categoria,estado_producto,stock,stock_minimo,disponibilidad,
    CASE WHEN tiene_alerta_activa THEN 'Sí' ELSE 'No' END AS alerta FROM inventory ORDER BY producto,id_producto`,
 movimientos: `SELECT p.sku,p.nombre AS producto,m.tipo_movimiento AS tipo,m.stock_anterior,m.stock_nuevo,
   m.cantidad_movimiento AS unidades,(m.fecha_movimiento AT TIME ZONE 'America/Lima')::text AS fecha
   FROM public.movimientos_inventario m JOIN public.productos p USING(id_producto) CROSS JOIN bounds b
   WHERE m.fecha_movimiento>=b.desde AND m.fecha_movimiento<b.hasta AND ($3::int IS NULL OR p.id_categoria=$3)
   AND (($4::text IS NULL AND $5::text IS NULL) OR (EXISTS (SELECT 1 FROM scope s WHERE s.id_pedido=m.id_pedido)
   AND ($5::text IS NULL OR EXISTS (SELECT 1 FROM paid a WHERE a.id_pedido=m.id_pedido)
     OR EXISTS (SELECT 1 FROM public.pagos g JOIN public.metodos_pago pm USING(id_metodo_pago)
       JOIN public.estados_pago ep USING(id_estado_pago) WHERE g.id_pedido=m.id_pedido AND pm.nombre=$5 AND ep.nombre='APROBADO'))))
   ORDER BY m.fecha_movimiento DESC,m.id_movimiento DESC`,
 clientes: `SELECT 'Cliente #'||p.id_usuario AS cliente,count(*) AS compras,
   sum(p.monto)::text AS importe FROM paid p JOIN public.usuarios u USING(id_usuario)
   JOIN public.roles r USING(id_rol) WHERE r.nombre='CLIENTE'
   GROUP BY p.id_usuario ORDER BY compras DESC,p.id_usuario`,
 pagos: `SELECT p.codigo,a.metodo,a.resultado,a.monto::text,
   CASE WHEN a.simulado THEN 'Simulado' ELSE 'Sin marca de simulación' END AS origen,
   (a.fecha_pago AT TIME ZONE 'America/Lima')::text AS fecha
   FROM attempts a JOIN scope p USING(id_pedido) ORDER BY a.fecha_pago DESC,a.id_pago DESC`,
 cupones: `SELECT codigo_cupon AS codigo,count(*) AS usos,sum(descuento)::text AS descuento,
   sum(monto)::text AS aprobado FROM paid WHERE codigo_cupon IS NOT NULL
   GROUP BY codigo_cupon ORDER BY usos DESC,codigo_cupon`,
};

const metrics = `SELECT
 (SELECT sum(monto)::text FROM paid) AS aprobado,
 (SELECT sum(monto)::text FROM paid WHERE simulado) AS simulado,
 (SELECT sum(monto)::text FROM paid WHERE NOT simulado) AS real,
 (SELECT round(avg(monto),2)::text FROM paid) AS ticket,
 (SELECT sum(descuento)::text FROM paid) AS descuentos,
 (SELECT sum(ahorro_productos)::text FROM paid) AS ahorro_productos,
 (SELECT count(*) FROM paid) AS pagados,
 (SELECT count(*) FROM period_orders) AS pedidos,
 (SELECT count(*) FROM period_orders WHERE estado='PENDIENTE') AS pendientes,
 (SELECT count(*) FROM period_orders WHERE estado='CANCELADO') AS cancelados,
 (SELECT count(*) FROM inventory) AS productos,
 (SELECT count(*) FROM inventory WHERE estado_producto='ACTIVO') AS activos,
 (SELECT count(*) FROM public.usuarios u JOIN public.roles r USING(id_rol) WHERE r.nombre='CLIENTE') AS clientes,
 (SELECT count(*) FROM inventory WHERE disponibilidad='AGOTADO') AS agotados,
 (SELECT count(*) FROM inventory WHERE disponibilidad='STOCK_BAJO') AS bajo,
 (SELECT sum(stock) FROM inventory) AS unidades,
 (SELECT count(*) FROM inventory WHERE tiene_alerta_activa) AS alertas`;

function params(f) {
    return [f.desde,f.hasta,f.categoria ?? null,f.estado ?? null,f.metodo ?? null];
}

export function createReportRepository(db) {
    const query = async (sql,values) => (await db.query(sql,values)).rows;
    return {
        metrics: async (filter) => (await query(`WITH ${commercial} ${metrics}`,params(filter)))[0],
        listing: (filter,type,limit,offset=0) => query(
            `WITH ${commercial} ${series[type]} LIMIT $6 OFFSET $7`,[...params(filter),limit,offset]),
        total: async (filter,type,field) => (await query(
            `WITH ${commercial} SELECT COALESCE(sum(t.${field}::numeric),0)::text AS total
             FROM (${series[type]}) t`,params(filter)))[0].total,
        categories: () => query('SELECT id_categoria AS id,nombre FROM public.categorias ORDER BY nombre'),
    };
}
