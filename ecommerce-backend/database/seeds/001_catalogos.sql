-- Catálogos y estado de las secuencias del respaldo. Solo para instalación inicial.
\set ON_ERROR_STOP on

DO $guard$
BEGIN
    IF current_database() IN ('unishop', 'unishop_dev') THEN
        RAISE EXCEPTION 'Use una base nueva y aislada para instalar UniShop';
    END IF;
END;
$guard$;

SET client_encoding = 'UTF8';

COPY public.categorias (id_categoria, nombre, descripcion) FROM stdin;
1	Teclados	\N
2	Mouse	\N
3	Audífonos	\N
4	Webcams	\N
5	Memorias USB	\N
6	Cables	\N
7	Adaptadores	\N
8	Accesorios	\N
\.

COPY public.estados_pago (id_estado_pago, nombre, descripcion) FROM stdin;
1	PENDIENTE	Pago pendiente de procesamiento
2	APROBADO	Pago simulado aprobado
3	RECHAZADO	Pago simulado rechazado
\.

COPY public.estados_pedido (id_estado_pedido, nombre, descripcion) FROM stdin;
1	PENDIENTE	Esperando confirmacion del pago
2	PAGADO	Pago simulado aprobado
3	ENVIADO	Pedido despachado
4	ENTREGADO	Pedido recibido por el cliente
5	PREPARANDO	El pedido se encuentra en preparacion
6	LISTO_PARA_RECOJO	El pedido esta disponible para recojo en tienda
7	CANCELADO	El pedido fue cancelado
\.

COPY public.estados_producto (id_estado_producto, nombre, descripcion) FROM stdin;
1	EN_EDICION	Producto pendiente de publicación
2	ACTIVO	Producto publicado en el catálogo
3	INACTIVO	Producto retirado del catálogo
\.

COPY public.metodos_pago (id_metodo_pago, nombre, descripcion, activo) FROM stdin;
1	STRIPE_SIMULADO	Pago simulado mediante tarjeta	t
2	PAYPAL_SIMULADO	Pago simulado mediante PayPal	t
3	YAPE_SIMULADO	Pago simulado mediante Yape	t
\.

COPY public.roles (id_rol, nombre, descripcion) FROM stdin;
1	CLIENTE	Usuario que realiza compras
2	ADMINISTRADOR	Usuario que administra UniShop
\.

COPY public.tipos_entrega (id_tipo_entrega, nombre, descripcion) FROM stdin;
1	DELIVERY	Entrega a domicilio
2	RECOJO_EN_TIENDA	Recojo en el establecimiento
\.

COPY public.tipos_notificacion (id_tipo_notificacion, nombre, descripcion) FROM stdin;
1	PEDIDO_CONFIRMADO	Confirmacion de un nuevo pedido
2	PAGO_APROBADO	Pago simulado aprobado
3	PAGO_RECHAZADO	Pago simulado rechazado
4	ESTADO_PEDIDO	Actualizacion del estado del pedido
5	STOCK_BAJO	Producto con existencias bajas
6	STOCK_REPUESTO	Producto reabastecido
7	GENERAL	Notificacion general del sistema
\.

COPY public.tipos_relacion_producto (id_tipo_relacion, nombre, descripcion) FROM stdin;
1	COMPATIBLE	Productos tecnicamente compatibles
2	COMPLEMENTARIO	Productos que complementan una compra
3	ALTERNATIVO	Productos similares que pueden sustituirse
\.

-- Preserva last_value e is_called, incluso para tablas sin filas iniciales.
SELECT pg_catalog.setval('public.alertas_stock_id_alerta_seq', 6, true);
SELECT pg_catalog.setval('public.carrito_detalle_id_detalle_seq', 10, true);
SELECT pg_catalog.setval('public.carrito_id_carrito_seq', 5, true);
SELECT pg_catalog.setval('public.categorias_id_categoria_seq', 8, true);
SELECT pg_catalog.setval('public.cupones_id_cupon_seq', 3, true);
SELECT pg_catalog.setval('public.estados_pago_id_estado_pago_seq', 3, true);
SELECT pg_catalog.setval('public.estados_pedido_id_estado_pedido_seq', 7, true);
SELECT pg_catalog.setval('public.estados_producto_id_estado_producto_seq', 3, true);
SELECT pg_catalog.setval('public.favoritos_id_favorito_seq', 10, true);
SELECT pg_catalog.setval('public.historial_consultas_id_consulta_seq', 20, true);
SELECT pg_catalog.setval('public.historial_estados_pedido_id_historial_seq', 29, true);
SELECT pg_catalog.setval('public.imagenes_producto_id_imagen_seq', 1, false);
SELECT pg_catalog.setval('public.metodos_pago_id_metodo_pago_seq', 3, true);
SELECT pg_catalog.setval('public.movimientos_inventario_id_movimiento_seq', 7, true);
SELECT pg_catalog.setval('public.notificaciones_id_notificacion_seq', 24, true);
SELECT pg_catalog.setval('public.pagos_id_pago_seq', 10, true);
SELECT pg_catalog.setval('public.pedido_detalle_id_detalle_seq', 10, true);
SELECT pg_catalog.setval('public.pedidos_id_pedido_seq', 10, true);
SELECT pg_catalog.setval('public.productos_id_producto_seq', 24, true);
SELECT pg_catalog.setval('public.productos_relacionados_id_relacion_seq', 12, true);
SELECT pg_catalog.setval('public.roles_id_rol_seq', 2, true);
SELECT pg_catalog.setval('public.tipos_entrega_id_tipo_entrega_seq', 2, true);
SELECT pg_catalog.setval('public.tipos_notificacion_id_tipo_notificacion_seq', 7, true);
SELECT pg_catalog.setval('public.tipos_relacion_producto_id_tipo_relacion_seq', 3, true);
SELECT pg_catalog.setval('public.usuarios_id_usuario_seq', 9, true);
