import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';

const feed = `
WITH bounds AS (
    SELECT $2::date::timestamp AT TIME ZONE 'America/Lima' AS start,
        ($3::date+1)::timestamp AT TIME ZONE 'America/Lima' AS finish
), events AS (
    SELECT 'pedido:'||p.id_pedido AS key,'PEDIDO_CONFIRMADO' AS tipo,p.fecha_pedido AS fecha,
        p.id_pedido,NULL::int AS id_alerta,NULL::int AS id_producto,p.codigo AS referencia,
        NULL::text AS estado,false AS simulado,NULL::numeric AS monto
    FROM public.pedidos p CROSS JOIN bounds b WHERE p.fecha_pedido>=b.start AND p.fecha_pedido<b.finish
    UNION ALL
    SELECT 'pago:'||pg.id_pago,'PAGO_'||s.nombre,pg.fecha_pago,p.id_pedido,NULL,NULL,p.codigo,NULL,
        (right(m.nombre,9)='_SIMULADO' OR left(pg.referencia,4)='SIM-') IS TRUE,pg.monto
    FROM public.pagos pg JOIN public.pedidos p USING(id_pedido)
    JOIN public.estados_pago s USING(id_estado_pago) JOIN public.metodos_pago m USING(id_metodo_pago)
        CROSS JOIN bounds b
    WHERE s.nombre IN ('APROBADO','RECHAZADO') AND pg.fecha_pago>=b.start AND pg.fecha_pago<b.finish
    UNION ALL
    SELECT 'estado:'||h.id_historial,'ESTADO_PEDIDO',h.fecha_cambio,p.id_pedido,NULL,NULL,p.codigo,s.nombre,false,NULL
    FROM public.historial_estados_pedido h JOIN public.pedidos p USING(id_pedido)
    JOIN public.estados_pedido s ON s.id_estado_pedido=h.id_estado_nuevo CROSS JOIN bounds b
    WHERE h.id_estado_anterior IS NOT NULL AND h.fecha_cambio>=b.start AND h.fecha_cambio<b.finish
      AND (s.nombre<>'PAGADO' OR NOT EXISTS (
          SELECT 1 FROM public.pagos pg JOIN public.estados_pago ep USING(id_estado_pago)
          WHERE pg.id_pedido=p.id_pedido AND ep.nombre='APROBADO'))
    UNION ALL
    SELECT 'stock:'||a.id_alerta,CASE WHEN a.stock_detectado=0 OR (a.fecha_resolucion IS NULL AND p.stock=0)
        THEN 'AGOTADO' ELSE 'STOCK_BAJO' END,a.fecha_creacion,NULL,a.id_alerta,p.id_producto,p.sku,NULL,false,NULL
    FROM public.alertas_stock a JOIN public.productos p USING(id_producto) CROSS JOIN bounds b
    WHERE a.fecha_creacion>=b.start AND a.fecha_creacion<b.finish
), visible AS (
    SELECT e.*,EXISTS (SELECT 1 FROM public.notificaciones n WHERE n.id_usuario=$1 AND n.leida
        AND n.titulo='Lectura de alerta administrativa' AND n.mensaje='ADMIN_FEED_V1:'||e.key) AS leida
    FROM events e WHERE ($4::text IS NULL OR e.tipo=$4)
)`;
const values=(user,f)=>[user,f.desde,f.hasta,f.tipo ?? null];
const size=20;

export function createAdminNotificationRepository(pool) {
    return {
        async count(user,f) {
            const {rows:[row]}=await pool.query(`${feed} SELECT count(*)::int AS pendientes FROM visible WHERE NOT leida`,values(user,f));
            return row;
        },
        async list(user,f,page) {
            const {rows}=await pool.query(`${feed} SELECT * FROM visible
                WHERE ($5::boolean IS NULL OR leida=$5)
                ORDER BY fecha DESC,key DESC LIMIT $6 OFFSET $7`,
            [...values(user,f),f.leida ?? null,size+1,(page-1)*size]);
            return {items:rows.slice(0,size),pagina:page,siguiente:rows.length>size};
        },
        mark(user,f,key=null) {
            return withTransaction(pool,async (db)=>{
                const {rowCount}=await db.query('SELECT 1 FROM public.usuarios WHERE id_usuario=$1 AND estado AND id_rol=2 FOR SHARE',[user]);
                if (!rowCount) throw new HttpError(403,'FORBIDDEN','Tu cuenta no tiene acceso administrativo.');
                // All administrative read receipts for an account use this lock.
                await db.query('SELECT pg_advisory_xact_lock(76393,$1)',[user]);
                const {rows:[row]}=await db.query(`${feed},
                    selected AS (SELECT * FROM visible WHERE NOT leida AND ($5::text IS NULL OR key=$5)),
                    recorded AS (
                        INSERT INTO public.notificaciones(id_usuario,id_tipo_notificacion,id_pedido,id_alerta,titulo,mensaje,leida,fecha_lectura)
                        SELECT $1,t.id_tipo_notificacion,s.id_pedido,s.id_alerta,'Lectura de alerta administrativa',
                            'ADMIN_FEED_V1:'||s.key,true,clock_timestamp()
                        FROM selected s JOIN public.tipos_notificacion t ON t.nombre=CASE WHEN s.tipo='AGOTADO' THEN 'STOCK_BAJO' ELSE s.tipo END
                        RETURNING id_notificacion
                    )
                    SELECT (SELECT count(*)::int FROM recorded) AS marcadas,
                        ($5 IS NULL OR EXISTS (SELECT 1 FROM visible WHERE key=$5)) AS existe`,
                [...values(user,f),key]);
                return row;
            });
        },
    };
}
