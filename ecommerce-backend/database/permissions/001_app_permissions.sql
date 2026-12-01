-- Ejecutar con psql -v app_role=... como propietario en una instalación nueva.
\set ON_ERROR_STOP on

DO $guard$
BEGIN
    IF current_database() IN ('unishop', 'unishop_dev') THEN
        RAISE EXCEPTION 'Use una base nueva y aislada para instalar UniShop';
    END IF;
END;
$guard$;

-- El rol de aplicación debe ser un LOGIN dedicado sin membresías ni privilegios elevados.
SELECT pg_catalog.set_config('unishop.install_app_role', :'app_role', false);

DO $role$
DECLARE
    app pg_catalog.pg_roles%ROWTYPE;
BEGIN
    SELECT * INTO app FROM pg_catalog.pg_roles
    WHERE rolname = pg_catalog.current_setting('unishop.install_app_role');

    IF NOT FOUND OR app.rolname = current_user OR NOT app.rolcanlogin
        OR app.rolsuper OR app.rolcreatedb OR app.rolcreaterole
        OR app.rolreplication OR app.rolbypassrls
        OR EXISTS (SELECT FROM pg_catalog.pg_auth_members WHERE member = app.oid)
    THEN
        RAISE EXCEPTION 'Se requiere un rol LOGIN dedicado, sin membresías ni privilegios elevados';
    END IF;
END;
$role$;

REVOKE CREATE, TEMPORARY ON DATABASE :"DBNAME" FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE :"DBNAME" TO :"app_role";

GRANT USAGE ON SCHEMA public TO :"app_role";
GRANT SELECT,INSERT,UPDATE ON TABLE public.alertas_stock TO :"app_role";
GRANT USAGE ON SEQUENCE public.alertas_stock_id_alerta_seq TO :"app_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.carrito TO :"app_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.carrito_detalle TO :"app_role";
GRANT USAGE ON SEQUENCE public.carrito_detalle_id_detalle_seq TO :"app_role";
GRANT USAGE ON SEQUENCE public.carrito_id_carrito_seq TO :"app_role";
GRANT SELECT,INSERT,UPDATE ON TABLE public.categorias TO :"app_role";
GRANT USAGE ON SEQUENCE public.categorias_id_categoria_seq TO :"app_role";
GRANT SELECT,INSERT,UPDATE ON TABLE public.cupones TO :"app_role";
GRANT USAGE ON SEQUENCE public.cupones_id_cupon_seq TO :"app_role";
GRANT SELECT ON TABLE public.estados_pago TO :"app_role";
GRANT SELECT ON TABLE public.estados_pedido TO :"app_role";
GRANT SELECT ON TABLE public.estados_producto TO :"app_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.favoritos TO :"app_role";
GRANT USAGE ON SEQUENCE public.favoritos_id_favorito_seq TO :"app_role";
GRANT SELECT,INSERT ON TABLE public.historial_consultas TO :"app_role";
GRANT USAGE ON SEQUENCE public.historial_consultas_id_consulta_seq TO :"app_role";
GRANT SELECT,INSERT ON TABLE public.historial_estados_pedido TO :"app_role";
GRANT USAGE ON SEQUENCE public.historial_estados_pedido_id_historial_seq TO :"app_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.imagenes_producto TO :"app_role";
GRANT USAGE ON SEQUENCE public.imagenes_producto_id_imagen_seq TO :"app_role";
GRANT SELECT ON TABLE public.metodos_pago TO :"app_role";
GRANT SELECT,INSERT ON TABLE public.movimientos_inventario TO :"app_role";
GRANT USAGE ON SEQUENCE public.movimientos_inventario_id_movimiento_seq TO :"app_role";
GRANT SELECT,INSERT ON TABLE public.notificaciones TO :"app_role";
GRANT UPDATE(leida) ON TABLE public.notificaciones TO :"app_role";
GRANT UPDATE(fecha_lectura) ON TABLE public.notificaciones TO :"app_role";
GRANT USAGE ON SEQUENCE public.notificaciones_id_notificacion_seq TO :"app_role";
GRANT SELECT,INSERT,UPDATE ON TABLE public.pagos TO :"app_role";
GRANT USAGE ON SEQUENCE public.pagos_id_pago_seq TO :"app_role";
GRANT SELECT,INSERT ON TABLE public.pedido_detalle TO :"app_role";
GRANT USAGE ON SEQUENCE public.pedido_detalle_id_detalle_seq TO :"app_role";
GRANT SELECT,INSERT,UPDATE ON TABLE public.pedidos TO :"app_role";
GRANT USAGE ON SEQUENCE public.pedidos_id_pedido_seq TO :"app_role";
GRANT SELECT,INSERT,UPDATE ON TABLE public.productos TO :"app_role";
GRANT USAGE ON SEQUENCE public.productos_id_producto_seq TO :"app_role";
GRANT SELECT,INSERT,UPDATE ON TABLE public.productos_relacionados TO :"app_role";
GRANT USAGE ON SEQUENCE public.productos_relacionados_id_relacion_seq TO :"app_role";
GRANT SELECT ON TABLE public.roles TO :"app_role";
GRANT SELECT ON TABLE public.tipos_entrega TO :"app_role";
GRANT SELECT ON TABLE public.tipos_notificacion TO :"app_role";
GRANT SELECT ON TABLE public.tipos_relacion_producto TO :"app_role";
GRANT SELECT ON TABLE public.usuarios TO :"app_role";
GRANT INSERT(nombre_completo),UPDATE(nombre_completo) ON TABLE public.usuarios TO :"app_role";
GRANT INSERT(email),UPDATE(email) ON TABLE public.usuarios TO :"app_role";
GRANT INSERT(telefono),UPDATE(telefono) ON TABLE public.usuarios TO :"app_role";
GRANT UPDATE(estado) ON TABLE public.usuarios TO :"app_role";
GRANT INSERT(firebase_uid) ON TABLE public.usuarios TO :"app_role";
GRANT USAGE ON SEQUENCE public.usuarios_id_usuario_seq TO :"app_role";
GRANT SELECT ON TABLE public.vw_clientes_frecuentes TO :"app_role";
GRANT SELECT ON TABLE public.vw_estado_inventario TO :"app_role";
GRANT SELECT ON TABLE public.vw_pedidos_por_estado TO :"app_role";
GRANT SELECT ON TABLE public.vw_productos_mas_vendidos TO :"app_role";
GRANT SELECT ON TABLE public.vw_rendimiento_cupones TO :"app_role";
GRANT SELECT ON TABLE public.vw_resumen_dashboard TO :"app_role";
GRANT SELECT ON TABLE public.vw_ventas_diarias TO :"app_role";
GRANT SELECT ON TABLE public.vw_ventas_mensuales TO :"app_role";
GRANT SELECT ON TABLE public.vw_ventas_por_categoria TO :"app_role";
GRANT SELECT ON TABLE public.vw_ventas_por_metodo_pago TO :"app_role";

-- Verificar privilegios efectivos, incluidos los que pueda conceder PUBLIC.
DO $privileges$
DECLARE
    app text := pg_catalog.current_setting('unishop.install_app_role');
BEGIN
    IF pg_catalog.has_database_privilege(app, current_database(), 'CREATE,TEMPORARY')
        OR EXISTS (
            SELECT FROM pg_catalog.pg_namespace AS n
            WHERE pg_catalog.has_schema_privilege(app, n.oid, 'CREATE')
        )
        OR pg_catalog.has_table_privilege(app, 'public.pedidos', 'DELETE,TRUNCATE')
        OR pg_catalog.has_column_privilege(app, 'public.usuarios', 'id_rol', 'INSERT,UPDATE')
        OR pg_catalog.has_table_privilege(app, 'public.roles', 'INSERT,UPDATE,DELETE,TRUNCATE')
    THEN
        RAISE EXCEPTION 'El rol conserva permisos incompatibles con UniShop';
    END IF;
END;
$privileges$;
