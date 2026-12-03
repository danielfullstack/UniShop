import { HttpError } from '../../shared/httpError.js';

const columns = 'id_cupon AS id,codigo,nombre,descripcion,tipo_descuento,valor,compra_minima,fecha_inicio,fecha_fin,activo,xmin::text AS version';
const state = `CASE WHEN NOT activo THEN 'INACTIVO'
   WHEN fecha_fin<=CURRENT_TIMESTAMP THEN 'VENCIDO'
   WHEN fecha_inicio>CURRENT_TIMESTAMP THEN 'PROGRAMADO'
   ELSE 'ACTIVO' END`;
const values = (body) => [body.codigo,body.nombre,body.descripcion,body.tipo_descuento,body.valor,
    body.compra_minima,body.fecha_inicio,body.fecha_fin,body.activo];

export function createCouponRepository(db) {
    return {
        async list({ q,estado,tipo,pagina }) {
            const { rows }=await db.query(`WITH page AS (
                SELECT ${columns},${state} AS estado FROM public.cupones
                WHERE ($1='' OR strpos(lower(codigo),lower($1))>0 OR strpos(lower(nombre),lower($1))>0)
                AND ($2::text IS NULL OR tipo_descuento=$2)
                AND ($3::text IS NULL OR ${state}=$3)
                ORDER BY codigo,id_cupon LIMIT 21 OFFSET $4
            )
            SELECT c.*,u.pedidos,u.usos,u.descuentos,u.aprobado,u.simulado
            FROM page c CROSS JOIN LATERAL (
                SELECT count(*)::int AS pedidos,count(a.monto)::int AS usos,
                       COALESCE(sum(p.descuento) FILTER (WHERE a.monto IS NOT NULL),0.00)::text AS descuentos,
                       COALESCE(sum(a.monto),0.00)::text AS aprobado,
                       COALESCE(sum(a.monto) FILTER (WHERE a.simulado),0.00)::text AS simulado
                FROM public.pedidos p LEFT JOIN LATERAL (
                    SELECT pg.monto,(right(m.nombre,9)='_SIMULADO' OR left(pg.referencia,4)='SIM-') IS TRUE AS simulado
                    FROM public.pagos pg JOIN public.estados_pago e USING(id_estado_pago)
                    JOIN public.metodos_pago m USING(id_metodo_pago)
                    WHERE pg.id_pedido=p.id_pedido AND e.nombre='APROBADO'
                ) a ON true WHERE p.codigo_cupon=c.codigo
            ) u ORDER BY c.codigo,c.id`,[q,tipo ?? null,estado ?? null,(pagina-1)*20]);
            return { items:rows.slice(0,20),pagina,siguiente:rows.length>20 };
        },
        async create(body) {
            const { rows }=await db.query(`INSERT INTO public.cupones
                (codigo,nombre,descripcion,tipo_descuento,valor,compra_minima,fecha_inicio,fecha_fin,activo)
                VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${columns}`,values(body));
            return rows[0];
        },
        async update(id,version,body) {
            const editing=Object.hasOwn(body,'codigo');
            const fields=editing ? `codigo=$3,nombre=$4,descripcion=$5,tipo_descuento=$6,valor=$7,
                compra_minima=$8,fecha_inicio=$9,fecha_fin=$10,activo=$11` : 'activo=$3';
            const { rows }=await db.query(`UPDATE public.cupones SET ${fields}
                WHERE id_cupon=$1 AND xmin::text=$2 RETURNING ${columns}`,
            [id,version,...(editing ? values(body) : [body.activo])]);
            if (rows.length) return rows[0];
            const current=await db.query('SELECT 1 FROM public.cupones WHERE id_cupon=$1',[id]);
            if (!current.rowCount) throw new HttpError(404,'COUPON_NOT_FOUND','El cupón no existe.');
            throw new HttpError(409,'STALE_VERSION','El cupón cambió. Recarga los datos antes de editar.');
        },
    };
}
