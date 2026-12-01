-- Escenario básico alternativo. Ejecutar con psql --single-transaction.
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

SET LOCAL search_path = pg_catalog;

WITH cliente AS (
    INSERT INTO public.usuarios (nombre_completo, email, firebase_uid)
    VALUES ('Cliente de prueba UniShop', 'cliente.unishop@example.invalid', 'unishop-fixture-cliente-001')
    RETURNING id_usuario, nombre_completo, email
),
producto AS (
    INSERT INTO public.productos (id_categoria, id_estado_producto, sku, nombre, precio, stock)
    VALUES (1, 2, 'FIXTURE-UNISHOP-001', 'Teclado ficticio', 49.90, 10)
    RETURNING id_producto, nombre, sku, precio
),
pedido AS (
    INSERT INTO public.pedidos (
        codigo, id_usuario, id_estado_pedido, id_tipo_entrega,
        nombre_envio, correo_contacto, telefono_envio, subtotal
    )
    SELECT 'FIXTURE-PEDIDO-001', cliente.id_usuario, 1, 2,
           cliente.nombre_completo, cliente.email, '000000000', producto.precio
    FROM cliente CROSS JOIN producto
    RETURNING id_pedido
)
INSERT INTO public.pedido_detalle (
    id_pedido, id_producto, cantidad, precio_unitario, nombre_producto, sku_producto
)
SELECT pedido.id_pedido, producto.id_producto, 1, producto.precio, producto.nombre, producto.sku
FROM pedido CROSS JOIN producto;
