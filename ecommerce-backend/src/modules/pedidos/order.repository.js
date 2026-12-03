const orderColumns = `p.id_pedido AS id,p.codigo,p.id_usuario,p.nombre_envio,p.correo_contacto,p.telefono_envio,
    p.direccion_envio,p.referencia_envio,p.subtotal,p.descuento,p.costo_envio,p.total,p.codigo_cupon,
    p.observaciones,p.fecha_pedido,e.nombre AS estado,t.nombre AS entrega`;
const orders = `public.pedidos p JOIN public.estados_pedido e USING(id_estado_pedido)
    JOIN public.tipos_entrega t USING(id_tipo_entrega)`;
const payments = `public.pagos pg JOIN public.estados_pago ep USING(id_estado_pago)
    JOIN public.metodos_pago mp USING(id_metodo_pago)`;
const paymentColumns = `pg.id_pago AS id,pg.id_pedido,ep.nombre AS estado,mp.nombre AS metodo,
    pg.monto,pg.referencia,pg.motivo_rechazo,pg.fecha_pago`;

export function createOrderRepository(db) {
    const rows = async (sql, args) => (await db.query(sql, args)).rows;
    const one = async (sql, args) => (await rows(sql, args))[0];
    return {
        lockCoupon: (code) => one('SELECT codigo FROM public.cupones WHERE codigo=$1 FOR SHARE',[code]),
        amounts: (subtotal, delivery, coupon) => one(`
            WITH base AS (SELECT $1::numeric subtotal, $2::numeric envio),
            datos AS (
                SELECT b.*,c.codigo,
                    CASE c.tipo_descuento
                    WHEN 'PORCENTAJE' THEN round(b.subtotal*c.valor/100,2)
                    WHEN 'MONTO_FIJO' THEN LEAST(b.subtotal,c.valor)
                    ELSE 0 END AS descuento,
                    CASE WHEN c.tipo_descuento='ENVIO_GRATIS' THEN 0 ELSE b.envio END AS costo_envio
                FROM base b LEFT JOIN public.cupones c
                    ON c.codigo=$3 AND c.activo AND c.compra_minima<=b.subtotal
                    AND c.fecha_inicio<=statement_timestamp() AND (c.fecha_fin IS NULL OR statement_timestamp()<c.fecha_fin)
                    AND (c.tipo_descuento<>'ENVIO_GRATIS' OR b.envio>0)
            )
            SELECT subtotal::numeric(12,2),descuento::numeric(12,2),costo_envio::numeric(12,2),codigo,
                (subtotal-descuento+costo_envio)::text AS total FROM datos`, [subtotal, delivery, coupon]),
        byCode: (code) => one(`SELECT ${orderColumns} FROM ${orders} WHERE p.codigo=$1`, [code]),
        find: (id, user, lock = false) => one(`SELECT ${orderColumns} FROM ${orders}
            WHERE p.id_pedido=$1 AND ($2::int IS NULL OR p.id_usuario=$2) ${lock ? 'FOR UPDATE OF p' : ''}`, [id, user]),
        async create(user, code, input, money, metadata) {
            return (await one(`INSERT INTO public.pedidos
                (codigo,id_usuario,id_estado_pedido,id_tipo_entrega,nombre_envio,correo_contacto,telefono_envio,
                 direccion_envio,referencia_envio,subtotal,descuento,costo_envio,codigo_cupon,observaciones)
                VALUES($1,$2,(SELECT id_estado_pedido FROM public.estados_pedido WHERE nombre='PENDIENTE'),
                    (SELECT id_tipo_entrega FROM public.tipos_entrega WHERE nombre=$3),$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
                RETURNING id_pedido`, [code,user,input.entrega,input.nombre,input.correo,input.telefono,
                input.direccion ?? null,input.referencia ?? null,money.subtotal,money.descuento,money.costo_envio,money.codigo,metadata])).id_pedido;
        },
        details: (id) => rows(`SELECT d.id_producto AS id,d.cantidad,d.nombre_producto AS nombre,d.sku_producto AS sku,
            d.precio_unitario AS precio,d.subtotal,
            CASE WHEN e.nombre='ACTIVO' AND i.id_imagen IS NOT NULL
                THEN '/productos/'||d.id_producto||'/imagenes/'||i.id_imagen||'/archivo' END AS imagen
            FROM public.pedido_detalle d
            LEFT JOIN public.productos p ON p.id_producto=d.id_producto
            LEFT JOIN public.estados_producto e USING(id_estado_producto)
            LEFT JOIN LATERAL (SELECT id_imagen FROM public.imagenes_producto
                WHERE id_producto=d.id_producto ORDER BY orden LIMIT 1) i ON TRUE
            WHERE d.id_pedido=$1 ORDER BY d.id_producto`, [id]),
        saveDetails: (id, lines) => db.query(`INSERT INTO public.pedido_detalle
            (id_pedido,id_producto,cantidad,nombre_producto,sku_producto,precio_unitario)
            SELECT $1,x.id,x.cantidad,x.nombre,x.sku,x.precio
            FROM jsonb_to_recordset($2) AS x(id int,cantidad int,nombre text,sku text,precio numeric)`, [id,JSON.stringify(lines)]),
        history: (id) => rows(`SELECT a.nombre AS anterior,b.nombre AS estado,h.observacion,h.fecha_cambio
            FROM public.historial_estados_pedido h
            LEFT JOIN public.estados_pedido a ON a.id_estado_pedido=h.id_estado_anterior
            JOIN public.estados_pedido b ON b.id_estado_pedido=h.id_estado_nuevo
            WHERE h.id_pedido=$1 ORDER BY h.id_historial`, [id]),
        notifications: (id, user) => rows(`SELECT titulo,mensaje,leida,fecha_creacion FROM public.notificaciones
            WHERE id_pedido=$1 AND id_usuario=$2 AND titulo<>'Lectura de alerta administrativa' ORDER BY id_notificacion`, [id,user]),
        customerNotifications: (user, read, page) => rows(`SELECT n.id_notificacion AS id,t.nombre AS tipo,
            n.titulo,n.mensaje,n.leida,n.fecha_creacion,n.id_pedido
            FROM public.notificaciones n
            JOIN public.pedidos p ON p.id_pedido=n.id_pedido AND p.id_usuario=n.id_usuario
            JOIN public.tipos_notificacion t USING(id_tipo_notificacion)
            WHERE n.id_usuario=$1 AND n.id_pedido IS NOT NULL
                AND n.titulo<>'Lectura de alerta administrativa'
                AND ($2::boolean IS NULL OR n.leida=$2)
            ORDER BY n.fecha_creacion DESC,n.id_notificacion DESC LIMIT 21 OFFSET $3`,
        [user,read,(page-1)*20]),
        addHistory: (id, from, to, actor, note) => db.query(`INSERT INTO public.historial_estados_pedido
            (id_pedido,id_estado_anterior,id_estado_nuevo,id_usuario_responsable,observacion)
            VALUES($1,(SELECT id_estado_pedido FROM public.estados_pedido WHERE nombre=$2),
                (SELECT id_estado_pedido FROM public.estados_pedido WHERE nombre=$3),$4,$5)`, [id,from,to,actor,note]),
        setState: (id, state) => db.query(`UPDATE public.pedidos SET
            id_estado_pedido=(SELECT id_estado_pedido FROM public.estados_pedido WHERE nombre=$2)
            WHERE id_pedido=$1`, [id,state]),
        notify: (id,user,type,title,message) => db.query(`INSERT INTO public.notificaciones
            (id_pedido,id_usuario,id_tipo_notificacion,titulo,mensaje)
            VALUES($1,$2,(SELECT id_tipo_notificacion FROM public.tipos_notificacion WHERE nombre=$3),$4,$5)`,
        [id,user,type,title,message]),
        activeMethods: async () => (await rows('SELECT nombre FROM public.metodos_pago WHERE activo')).map(({ nombre }) => nombre),
        payment: (key) => one(`SELECT ${paymentColumns} FROM ${payments} WHERE pg.clave_idempotencia=$1`, [key]),
        orderPayments: (id) => rows(`SELECT ${paymentColumns} FROM ${payments} WHERE pg.id_pedido=$1 ORDER BY pg.id_pago DESC`, [id]),
        savePayment: (id,method,state,total,key) => db.query(`INSERT INTO public.pagos
            (id_pedido,id_metodo_pago,id_estado_pago,monto,clave_idempotencia,referencia,motivo_rechazo)
            VALUES($1,(SELECT id_metodo_pago FROM public.metodos_pago WHERE nombre=$2 AND activo),
                (SELECT id_estado_pago FROM public.estados_pago WHERE nombre=$3),$4,$5,$5,
                CASE WHEN $3='RECHAZADO' THEN 'Rechazo simulado' END)`, [id,method,state,total,key]),
        lockProducts: (ids) => rows(`SELECT p.id_producto AS id,p.stock,p.stock_minimo,e.nombre AS estado
            FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
            WHERE p.id_producto=ANY($1::int[]) ORDER BY p.id_producto FOR UPDATE OF p`, [ids]),
        async sale(product, next, order, actor) {
            await db.query('UPDATE public.productos SET stock=$2 WHERE id_producto=$1', [product.id,next]);
            await db.query(`INSERT INTO public.movimientos_inventario
                (id_producto,id_usuario,id_pedido,tipo_movimiento,stock_anterior,stock_nuevo,motivo)
                VALUES($1,$2,$3,'VENTA',$4,$5,'Pago de pedido simulado aprobado')`, [product.id,actor,order,product.stock,next]);
        },
        list: (user, filter, paymentList) => {
            const source = paymentList
                ? `${payments} JOIN public.pedidos p ON p.id_pedido=pg.id_pedido`
                : orders;
            const query = paymentList
                ? `SELECT ${paymentColumns},p.codigo,p.nombre_envio AS cliente,p.fecha_pedido,
                    (p.observaciones LIKE 'CHECKOUT_SIM_V1:%') AS simulado`
                : `SELECT p.id_pedido AS id,p.id_pedido,p.codigo,e.nombre AS estado,t.nombre AS entrega,
                    p.total,p.fecha_pedido,p.nombre_envio AS cliente,(p.observaciones LIKE 'CHECKOUT_SIM_V1:%') AS simulado,
                    latest.metodo,latest.estado AS estado_pago,preview.producto`;
            const state = paymentList ? 'ep.nombre' : 'e.nombre';
            const date = paymentList ? 'pg.fecha_pago' : 'p.fecha_pedido';
            const method = paymentList ? 'mp.nombre=$6' : `EXISTS (SELECT 1 FROM ${payments} WHERE pg.id_pedido=p.id_pedido AND mp.nombre=$6)`;
            return rows(`${query} FROM ${source}
                ${paymentList ? '' : `LEFT JOIN LATERAL (
                    SELECT mp.nombre AS metodo,ep.nombre AS estado FROM ${payments}
                    WHERE pg.id_pedido=p.id_pedido ORDER BY pg.id_pago DESC LIMIT 1
                ) latest ON TRUE
                LEFT JOIN LATERAL (
                    SELECT jsonb_build_object('id',d.id_producto,'nombre',d.nombre_producto,
                        'imagen',CASE WHEN e.nombre='ACTIVO' AND i.id_imagen IS NOT NULL
                            THEN '/productos/'||d.id_producto||'/imagenes/'||i.id_imagen||'/archivo' END) AS producto
                    FROM public.pedido_detalle d
                    LEFT JOIN public.productos pr ON pr.id_producto=d.id_producto
                    LEFT JOIN public.estados_producto e USING(id_estado_producto)
                    LEFT JOIN LATERAL (SELECT id_imagen FROM public.imagenes_producto
                        WHERE id_producto=d.id_producto ORDER BY orden LIMIT 1) i ON TRUE
                    WHERE d.id_pedido=p.id_pedido ORDER BY d.id_producto LIMIT 1
                ) preview ON TRUE`}
                WHERE ($1::int IS NULL OR p.id_usuario=$1) AND ($2::text IS NULL OR ${state}=$2)
                AND ($3::text IS NULL OR strpos(lower(p.codigo || ' ' || p.nombre_envio || ' compra n.° ' ||
                    lpad(p.id_pedido::text,6,'0')),lower($3))>0)
                AND ($4::date IS NULL OR ${date}>=($4::date::timestamp AT TIME ZONE 'America/Lima'))
                AND ($5::date IS NULL OR ${date}<(($5::date+1)::timestamp AT TIME ZONE 'America/Lima'))
                AND ($6::text IS NULL OR ${method})
                ORDER BY ${date} DESC,${paymentList ? 'pg.id_pago' : 'p.id_pedido'} DESC LIMIT 21 OFFSET $7`,
            [user,filter.estado ?? null,filter.q ?? null,filter.desde ?? null,filter.hasta ?? null,
                filter.metodo ?? null,(filter.pagina-1)*20]);
        },
    };
}
