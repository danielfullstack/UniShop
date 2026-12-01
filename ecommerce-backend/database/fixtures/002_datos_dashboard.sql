-- Escenario Dashboard alternativo. Ejecutar como propietario con psql --single-transaction.
-- Relaciones y cifras de referencia. Identidades y textos ficticios, fechas desplazadas.
\set ON_ERROR_STOP on

DO $target$
BEGIN
    IF current_database() <> 'unishop_v2_verificacion' THEN
        RAISE EXCEPTION 'Los datos ficticios solo se cargan en unishop_v2_verificacion';
    END IF;
END;
$target$;

-- LOCK exige una transacción explícita. El bloqueo asesor serializa ambos escenarios.
LOCK TABLE public.usuarios IN ACCESS SHARE MODE;
SELECT pg_catalog.pg_advisory_xact_lock(20261130, 2);

DO $fixture$
DECLARE
    tabla text;
    ocupada boolean;
BEGIN
    FOR tabla IN
        SELECT unnest(ARRAY[
            'alertas_stock', 'carrito', 'carrito_detalle', 'cupones', 'favoritos',
            'historial_consultas', 'historial_estados_pedido', 'imagenes_producto',
            'movimientos_inventario', 'notificaciones', 'pagos', 'pedido_detalle',
            'pedidos', 'productos', 'productos_relacionados', 'usuarios'
        ])
    LOOP
        EXECUTE format('SELECT EXISTS (SELECT FROM public.%I)', tabla) INTO ocupada;
        IF ocupada THEN
            RAISE EXCEPTION 'Se requiere una base sin datos operativos. La tabla % contiene filas', tabla;
        END IF;
    END LOOP;
END;
$fixture$;

SET LOCAL client_encoding = 'UTF8';
SET LOCAL search_path = pg_catalog;

COPY public.usuarios (id_usuario, nombre_completo, email, telefono, id_rol, estado, fecha_registro, firebase_uid, fecha_actualizacion) FROM stdin;
1	Usuario ficticio 1	dashboard-1@example.invalid	\N	1	f	2027-12-01 18:33:11.260466-05:00	fixture-dashboard-sin-firebase-1	2027-12-01 18:33:11.260466-05:00
2	Usuario ficticio 2	dashboard-2@example.invalid	\N	1	f	2027-12-01 18:33:11.260466-05:00	fixture-dashboard-sin-firebase-2	2027-12-01 18:33:11.260466-05:00
3	Usuario ficticio 3	dashboard-3@example.invalid	\N	1	f	2027-12-01 18:33:11.260466-05:00	fixture-dashboard-sin-firebase-3	2027-12-01 18:33:11.260466-05:00
4	Usuario ficticio 4	dashboard-4@example.invalid	\N	1	f	2027-12-01 18:33:11.260466-05:00	fixture-dashboard-sin-firebase-4	2027-12-01 18:33:11.260466-05:00
5	Usuario ficticio 5	dashboard-5@example.invalid	\N	1	f	2027-12-01 18:33:11.260466-05:00	fixture-dashboard-sin-firebase-5	2027-12-01 18:33:11.260466-05:00
6	Usuario ficticio 6	dashboard-6@example.invalid	\N	2	f	2027-12-01 18:33:11.260466-05:00	fixture-dashboard-sin-firebase-6	2027-12-01 18:33:11.260466-05:00
\.

COPY public.productos (id_producto, id_categoria, id_estado_producto, sku, nombre, marca, descripcion, caracteristicas, precio, precio_anterior, stock, stock_minimo, fecha_creacion, fecha_actualizacion, especificaciones_tecnicas) FROM stdin;
3	1	2	DEMO-SKU-3	Producto ficticio 3	Marca ficticia	\N	\N	49.90	59.90	25	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
4	2	2	DEMO-SKU-4	Producto ficticio 4	Marca ficticia	\N	\N	189.00	219.00	0	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
6	2	2	DEMO-SKU-6	Producto ficticio 6	Marca ficticia	\N	\N	29.90	\N	30	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
8	3	2	DEMO-SKU-8	Producto ficticio 8	Marca ficticia	\N	\N	45.90	\N	18	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
9	3	2	DEMO-SKU-9	Producto ficticio 9	Marca ficticia	\N	\N	79.90	99.90	20	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
10	4	2	DEMO-SKU-10	Producto ficticio 10	Marca ficticia	\N	\N	299.00	\N	0	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
12	4	2	DEMO-SKU-12	Producto ficticio 12	Marca ficticia	\N	\N	79.90	99.90	14	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
13	5	2	DEMO-SKU-13	Producto ficticio 13	Marca ficticia	\N	\N	89.90	109.90	10	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
15	5	2	DEMO-SKU-15	Producto ficticio 15	Marca ficticia	\N	\N	25.90	\N	40	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
16	6	2	DEMO-SKU-16	Producto ficticio 16	Marca ficticia	\N	\N	49.90	\N	12	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
17	6	2	DEMO-SKU-17	Producto ficticio 17	Marca ficticia	\N	\N	15.90	19.90	30	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
18	6	2	DEMO-SKU-18	Producto ficticio 18	Marca ficticia	\N	\N	25.90	\N	35	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
20	7	2	DEMO-SKU-20	Producto ficticio 20	Marca ficticia	\N	\N	35.90	\N	20	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
21	7	2	DEMO-SKU-21	Producto ficticio 21	Marca ficticia	\N	\N	79.90	99.90	8	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
22	8	2	DEMO-SKU-22	Producto ficticio 22	Marca ficticia	\N	\N	149.00	179.00	15	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
23	8	2	DEMO-SKU-23	Producto ficticio 23	Marca ficticia	\N	\N	79.90	99.90	10	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
24	8	2	DEMO-SKU-24	Producto ficticio 24	Marca ficticia	\N	\N	25.90	\N	25	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:32:05.477733-05:00	{}
2	1	2	DEMO-SKU-2	Producto ficticio 2	Marca ficticia	\N	\N	149.90	179.90	11	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:35:37.954064-05:00	{}
5	2	2	DEMO-SKU-5	Producto ficticio 5	Marca ficticia	\N	\N	89.90	109.90	14	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:35:37.957353-05:00	{}
11	4	2	DEMO-SKU-11	Producto ficticio 11	Marca ficticia	\N	\N	249.90	279.90	4	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:35:37.959379-05:00	{}
19	7	2	DEMO-SKU-19	Producto ficticio 19	Marca ficticia	\N	\N	129.00	149.00	1	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:35:37.960778-05:00	{}
14	5	2	DEMO-SKU-14	Producto ficticio 14	Marca ficticia	\N	\N	45.90	55.90	23	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:35:37.961991-05:00	{}
7	3	2	DEMO-SKU-7	Producto ficticio 7	Marca ficticia	\N	\N	249.00	299.00	3	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:35:37.963362-05:00	{}
1	1	2	DEMO-SKU-1	Producto ficticio 1	Marca ficticia	\N	\N	299.00	349.00	2	5	2027-12-01 18:32:05.477733-05:00	2027-12-01 18:35:37.964645-05:00	{}
\.

COPY public.cupones (id_cupon, codigo, nombre, descripcion, tipo_descuento, valor, compra_minima, fecha_inicio, fecha_fin, activo, fecha_creacion, fecha_actualizacion) FROM stdin;
1	DEMO-CUPON-1	Cupón ficticio 1	Promoción sintética	PORCENTAJE	10.00	0.00	2027-12-01 18:05:47.126134-05:00	\N	t	2027-12-01 18:05:47.126134-05:00	2027-12-01 18:15:15.596776-05:00
2	DEMO-CUPON-2	Cupón ficticio 2	Promoción sintética	MONTO_FIJO	20.00	0.00	2027-12-01 18:05:47.126134-05:00	\N	t	2027-12-01 18:05:47.126134-05:00	2027-12-01 18:15:15.596776-05:00
3	DEMO-CUPON-3	Cupón ficticio 3	Promoción sintética	ENVIO_GRATIS	0.00	0.00	2027-12-01 18:05:47.126134-05:00	\N	t	2027-12-01 18:05:47.126134-05:00	2027-12-01 18:15:15.596776-05:00
\.

COPY public.carrito (id_carrito, id_usuario, fecha_creacion, fecha_actualizacion) FROM stdin;
1	1	2027-12-01 18:33:58.686118-05:00	2027-12-01 18:33:58.686118-05:00
2	2	2027-12-01 18:33:58.686118-05:00	2027-12-01 18:33:58.694602-05:00
4	4	2027-12-01 18:33:58.686118-05:00	2027-12-01 18:33:58.694743-05:00
3	3	2027-12-01 18:33:58.686118-05:00	2027-12-01 18:33:58.694824-05:00
5	5	2027-12-01 18:33:58.686118-05:00	2027-12-01 18:33:58.694850-05:00
\.

COPY public.carrito_detalle (id_detalle, id_carrito, id_producto, cantidad, fecha_agregado) FROM stdin;
1	2	1	1	2027-12-01 18:33:58.686118-05:00
2	5	2	1	2027-12-01 18:33:58.686118-05:00
3	5	5	1	2027-12-01 18:33:58.686118-05:00
4	2	7	1	2027-12-01 18:33:58.686118-05:00
5	4	8	1	2027-12-01 18:33:58.686118-05:00
6	4	12	1	2027-12-01 18:33:58.686118-05:00
7	3	14	2	2027-12-01 18:33:58.686118-05:00
8	3	17	2	2027-12-01 18:33:58.686118-05:00
9	3	20	1	2027-12-01 18:33:58.686118-05:00
10	5	24	1	2027-12-01 18:33:58.686118-05:00
\.

COPY public.favoritos (id_favorito, id_usuario, id_producto, fecha_agregado) FROM stdin;
1	5	1	2027-12-01 18:33:58.686118-05:00
2	1	3	2027-12-01 18:33:58.686118-05:00
3	5	4	2027-12-01 18:33:58.686118-05:00
4	2	5	2027-12-01 18:33:58.686118-05:00
5	4	9	2027-12-01 18:33:58.686118-05:00
6	1	10	2027-12-01 18:33:58.686118-05:00
7	4	11	2027-12-01 18:33:58.686118-05:00
8	3	13	2027-12-01 18:33:58.686118-05:00
9	3	19	2027-12-01 18:33:58.686118-05:00
10	2	22	2027-12-01 18:33:58.686118-05:00
\.

COPY public.historial_consultas (id_consulta, id_usuario, id_producto, fecha_consulta) FROM stdin;
1	1	3	2027-11-30 18:41:22.643635-05:00
2	1	6	2027-11-29 18:41:22.643635-05:00
3	4	8	2027-11-27 18:41:22.643635-05:00
4	4	9	2027-11-28 18:41:22.643635-05:00
5	1	12	2027-11-28 18:41:22.643635-05:00
6	4	12	2027-11-30 18:41:22.643635-05:00
7	3	13	2027-11-28 18:41:22.643635-05:00
8	3	15	2027-11-30 18:41:22.643635-05:00
9	3	20	2027-11-27 18:41:22.643635-05:00
10	2	22	2027-11-27 18:41:22.643635-05:00
11	1	23	2027-11-27 18:41:22.643635-05:00
12	5	24	2027-11-27 18:41:22.643635-05:00
13	5	2	2027-11-30 18:41:22.643635-05:00
14	2	5	2027-11-28 18:41:22.643635-05:00
15	5	5	2027-11-28 18:41:22.643635-05:00
16	4	11	2027-11-29 18:41:22.643635-05:00
17	3	14	2027-11-29 18:41:22.643635-05:00
18	2	7	2027-11-29 18:41:22.643635-05:00
19	2	1	2027-11-30 18:41:22.643635-05:00
20	5	1	2027-11-29 18:41:22.643635-05:00
\.

COPY public.pedidos (id_pedido, codigo, id_usuario, id_estado_pedido, id_tipo_entrega, nombre_envio, correo_contacto, telefono_envio, direccion_envio, referencia_envio, subtotal, descuento, costo_envio, codigo_cupon, observaciones, fecha_pedido, fecha_actualizacion) FROM stdin;
1	DEMO-PEDIDO-1	5	1	1	Usuario ficticio 5	dashboard-5@example.invalid	000000000	Domicilio ficticio 5	\N	49.90	0.00	10.00	\N	Pedido sintético 1	2027-11-29 19:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
2	DEMO-PEDIDO-2	4	1	1	Usuario ficticio 4	dashboard-4@example.invalid	000000000	Domicilio ficticio 4	\N	79.90	0.00	10.00	\N	Pedido sintético 2	2027-11-29 20:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
3	DEMO-PEDIDO-3	3	7	1	Usuario ficticio 3	dashboard-3@example.invalid	000000000	Domicilio ficticio 3	\N	25.90	0.00	10.00	\N	Pedido sintético 3	2027-11-29 21:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
4	DEMO-PEDIDO-4	2	2	1	Usuario ficticio 2	dashboard-2@example.invalid	000000000	Domicilio ficticio 2	\N	149.90	14.99	10.00	DEMO-CUPON-1	Pedido sintético 4	2027-11-29 22:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
5	DEMO-PEDIDO-5	1	5	1	Usuario ficticio 1	dashboard-1@example.invalid	000000000	Domicilio ficticio 1	\N	89.90	20.00	10.00	DEMO-CUPON-2	Pedido sintético 5	2027-11-29 23:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
6	DEMO-PEDIDO-6	5	3	1	Usuario ficticio 5	dashboard-5@example.invalid	000000000	Domicilio ficticio 5	\N	249.90	0.00	0.00	DEMO-CUPON-3	Pedido sintético 6	2027-11-30 00:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
7	DEMO-PEDIDO-7	4	6	2	Usuario ficticio 4	dashboard-4@example.invalid	000000000	\N	\N	129.00	0.00	0.00	\N	Pedido sintético 7	2027-11-30 01:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
8	DEMO-PEDIDO-8	3	4	1	Usuario ficticio 3	dashboard-3@example.invalid	000000000	Domicilio ficticio 3	\N	91.80	0.00	10.00	\N	Pedido sintético 8	2027-11-30 02:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
9	DEMO-PEDIDO-9	2	4	2	Usuario ficticio 2	dashboard-2@example.invalid	000000000	\N	\N	249.00	0.00	0.00	\N	Pedido sintético 9	2027-11-30 03:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
10	DEMO-PEDIDO-10	1	2	1	Usuario ficticio 1	dashboard-1@example.invalid	000000000	Domicilio ficticio 1	\N	299.00	0.00	10.00	\N	Pedido sintético 10	2027-11-30 04:35:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
\.

COPY public.pedido_detalle (id_detalle, id_pedido, id_producto, cantidad, precio_unitario, nombre_producto, sku_producto) FROM stdin;
1	1	3	1	49.90	Producto ficticio 3	DEMO-SKU-3
2	2	12	1	79.90	Producto ficticio 12	DEMO-SKU-12
3	3	18	1	25.90	Producto ficticio 18	DEMO-SKU-18
4	4	2	1	149.90	Producto ficticio 2	DEMO-SKU-2
5	5	5	1	89.90	Producto ficticio 5	DEMO-SKU-5
6	6	11	1	249.90	Producto ficticio 11	DEMO-SKU-11
7	7	19	1	129.00	Producto ficticio 19	DEMO-SKU-19
8	8	14	2	45.90	Producto ficticio 14	DEMO-SKU-14
9	9	7	1	249.00	Producto ficticio 7	DEMO-SKU-7
10	10	1	1	299.00	Producto ficticio 1	DEMO-SKU-1
\.

COPY public.pagos (id_pago, id_pedido, id_metodo_pago, id_estado_pago, monto, referencia, clave_idempotencia, motivo_rechazo, fecha_pago, fecha_actualizacion) FROM stdin;
1	1	1	1	59.90	DEMO-REFERENCIA-1	demo-idempotencia-1	\N	2027-11-29 19:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
2	2	2	3	89.90	DEMO-REFERENCIA-2	demo-idempotencia-2	Rechazo simulado	2027-11-29 20:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
3	4	1	2	144.91	DEMO-REFERENCIA-3	demo-idempotencia-3	\N	2027-11-29 22:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
4	5	3	2	79.90	DEMO-REFERENCIA-4	demo-idempotencia-4	\N	2027-11-29 23:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
5	6	2	2	249.90	DEMO-REFERENCIA-5	demo-idempotencia-5	\N	2027-11-30 00:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
6	7	3	2	129.00	DEMO-REFERENCIA-6	demo-idempotencia-6	\N	2027-11-30 01:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
7	8	1	2	101.80	DEMO-REFERENCIA-7	demo-idempotencia-7	\N	2027-11-30 02:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
8	9	2	2	249.00	DEMO-REFERENCIA-8	demo-idempotencia-8	\N	2027-11-30 03:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
9	10	3	2	309.00	DEMO-REFERENCIA-9	demo-idempotencia-9	\N	2027-11-30 04:36:37.943315-05:00	2027-12-01 18:35:37.943315-05:00
\.

COPY public.historial_estados_pedido (id_historial, id_pedido, id_estado_anterior, id_estado_nuevo, id_usuario_responsable, observacion, fecha_cambio) FROM stdin;
1	1	\N	1	5	Cambio de estado simulado 1	2027-11-29 19:35:37.943315-05:00
2	2	\N	1	4	Cambio de estado simulado 2	2027-11-29 20:35:37.943315-05:00
3	3	\N	1	3	Cambio de estado simulado 3	2027-11-29 21:35:37.943315-05:00
4	3	1	7	3	Cambio de estado simulado 4	2027-11-29 21:36:37.943315-05:00
5	4	\N	1	2	Cambio de estado simulado 5	2027-11-29 22:35:37.943315-05:00
6	4	1	2	\N	Cambio de estado simulado 6	2027-11-29 22:36:37.943315-05:00
7	5	\N	1	1	Cambio de estado simulado 7	2027-11-29 23:35:37.943315-05:00
8	5	1	2	\N	Cambio de estado simulado 8	2027-11-29 23:36:37.943315-05:00
9	5	2	5	6	Cambio de estado simulado 9	2027-11-29 23:37:37.943315-05:00
10	6	\N	1	5	Cambio de estado simulado 10	2027-11-30 00:35:37.943315-05:00
11	6	1	2	\N	Cambio de estado simulado 11	2027-11-30 00:36:37.943315-05:00
12	6	2	5	6	Cambio de estado simulado 12	2027-11-30 00:37:37.943315-05:00
13	6	5	3	6	Cambio de estado simulado 13	2027-11-30 00:38:37.943315-05:00
14	7	\N	1	4	Cambio de estado simulado 14	2027-11-30 01:35:37.943315-05:00
15	7	1	2	\N	Cambio de estado simulado 15	2027-11-30 01:36:37.943315-05:00
16	7	2	5	6	Cambio de estado simulado 16	2027-11-30 01:37:37.943315-05:00
17	7	5	6	6	Cambio de estado simulado 17	2027-11-30 01:38:37.943315-05:00
18	8	\N	1	3	Cambio de estado simulado 18	2027-11-30 02:35:37.943315-05:00
19	8	1	2	\N	Cambio de estado simulado 19	2027-11-30 02:36:37.943315-05:00
20	8	2	5	6	Cambio de estado simulado 20	2027-11-30 02:37:37.943315-05:00
21	8	5	3	6	Cambio de estado simulado 21	2027-11-30 02:38:37.943315-05:00
22	8	3	4	6	Cambio de estado simulado 22	2027-11-30 02:39:37.943315-05:00
23	9	\N	1	2	Cambio de estado simulado 23	2027-11-30 03:35:37.943315-05:00
24	9	1	2	\N	Cambio de estado simulado 24	2027-11-30 03:36:37.943315-05:00
25	9	2	5	6	Cambio de estado simulado 25	2027-11-30 03:37:37.943315-05:00
26	9	5	6	6	Cambio de estado simulado 26	2027-11-30 03:38:37.943315-05:00
27	9	6	4	6	Cambio de estado simulado 27	2027-11-30 03:39:37.943315-05:00
28	10	\N	1	1	Cambio de estado simulado 28	2027-11-30 04:35:37.943315-05:00
29	10	1	2	\N	Cambio de estado simulado 29	2027-11-30 04:36:37.943315-05:00
\.

COPY public.movimientos_inventario (id_movimiento, id_producto, id_usuario, id_pedido, tipo_movimiento, stock_anterior, stock_nuevo, motivo, fecha_movimiento) FROM stdin;
1	2	2	4	VENTA	12	11	Movimiento sintético 1	2027-11-29 22:36:37.943315-05:00
2	5	1	5	VENTA	15	14	Movimiento sintético 2	2027-11-29 23:36:37.943315-05:00
3	11	5	6	VENTA	5	4	Movimiento sintético 3	2027-11-30 00:36:37.943315-05:00
4	19	4	7	VENTA	2	1	Movimiento sintético 4	2027-11-30 01:36:37.943315-05:00
5	14	3	8	VENTA	25	23	Movimiento sintético 5	2027-11-30 02:36:37.943315-05:00
6	7	2	9	VENTA	4	3	Movimiento sintético 6	2027-11-30 03:36:37.943315-05:00
7	1	1	10	VENTA	3	2	Movimiento sintético 7	2027-11-30 04:36:37.943315-05:00
\.

COPY public.alertas_stock (id_alerta, id_producto, stock_detectado, stock_minimo, mensaje, fecha_creacion, fecha_resolucion) FROM stdin;
1	4	0	5	Alerta sintética 1	2027-12-01 18:40:04.009955-05:00	\N
2	10	0	5	Alerta sintética 2	2027-12-01 18:40:04.009955-05:00	\N
3	11	4	5	Alerta sintética 3	2027-12-01 18:40:04.009955-05:00	\N
4	19	1	5	Alerta sintética 4	2027-12-01 18:40:04.009955-05:00	\N
5	7	3	5	Alerta sintética 5	2027-12-01 18:40:04.009955-05:00	\N
6	1	2	5	Alerta sintética 6	2027-12-01 18:40:04.009955-05:00	\N
\.

COPY public.notificaciones (id_notificacion, id_usuario, id_tipo_notificacion, id_pedido, id_alerta, titulo, mensaje, leida, fecha_creacion, fecha_lectura) FROM stdin;
1	6	5	\N	1	Notificación ficticia 1	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
2	6	5	\N	2	Notificación ficticia 2	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
3	6	5	\N	3	Notificación ficticia 3	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
4	6	5	\N	4	Notificación ficticia 4	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
5	6	5	\N	5	Notificación ficticia 5	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
6	6	5	\N	6	Notificación ficticia 6	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
7	5	4	1	\N	Notificación ficticia 7	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
8	4	4	2	\N	Notificación ficticia 8	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
9	3	4	3	\N	Notificación ficticia 9	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
10	2	4	4	\N	Notificación ficticia 10	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
11	1	4	5	\N	Notificación ficticia 11	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
12	5	4	6	\N	Notificación ficticia 12	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
13	4	4	7	\N	Notificación ficticia 13	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
14	3	4	8	\N	Notificación ficticia 14	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
15	2	4	9	\N	Notificación ficticia 15	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
16	1	4	10	\N	Notificación ficticia 16	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
17	4	3	2	\N	Notificación ficticia 17	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
18	2	2	4	\N	Notificación ficticia 18	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
19	1	2	5	\N	Notificación ficticia 19	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
20	5	2	6	\N	Notificación ficticia 20	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
21	4	2	7	\N	Notificación ficticia 21	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
22	3	2	8	\N	Notificación ficticia 22	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
23	2	2	9	\N	Notificación ficticia 23	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
24	1	2	10	\N	Notificación ficticia 24	Evento sintético del Dashboard	f	2027-12-01 18:40:04.009955-05:00	\N
\.

COPY public.productos_relacionados (id_relacion, id_producto, id_producto_relacionado, id_tipo_relacion, descripcion, activo, fecha_creacion) FROM stdin;
1	19	5	1	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
2	19	15	1	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
3	20	6	1	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
4	20	3	1	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
5	2	5	2	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
6	5	24	2	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
7	23	22	2	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
8	12	8	2	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
9	15	14	3	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
10	12	11	3	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
11	6	5	3	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
12	3	2	3	Relación entre productos ficticios	t	2027-12-01 18:41:22.643635-05:00
\.
