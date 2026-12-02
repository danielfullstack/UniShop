SELECT set_config('unishop.cms_huella_esperada', :'cms_expected', true);
DO $check$
BEGIN
    IF current_database()<>'unishop_dev' OR current_user<>'postgres' OR inet_server_addr() IS NOT NULL
       OR current_setting('server_version_num')::int<>160015
       OR to_regnamespace('cms') IS NOT NULL
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>25 THEN
        RAISE EXCEPTION 'Destino, versión, propietario o estructura inicial inesperados';
    END IF;
END
$check$;

-- Excluye las escrituras de aplicación mientras se coteja el respaldo y se instala el CMS.
SELECT format('LOCK TABLE public.%I IN SHARE MODE',tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec

INSERT INTO pg_temp.unishop_huella_temporal VALUES ('antes', pg_temp.huella_public());
DO $check$
BEGIN
    IF (SELECT huella FROM pg_temp.unishop_huella_temporal WHERE etapa='antes')
        IS DISTINCT FROM current_setting('unishop.cms_huella_esperada') THEN
        RAISE EXCEPTION 'El destino no coincide con el respaldo restaurado. Se requiere nuevo respaldo';
    END IF;
    IF NOT EXISTS (SELECT FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
          WHERE p.id_producto=25 AND p.sku='UNISHOP-ORIG-001' AND e.nombre='ACTIVO' AND p.stock=5)
       OR (SELECT array_agg(id_imagen ORDER BY orden) FROM public.imagenes_producto WHERE id_producto=25)
          IS DISTINCT FROM ARRAY[2,1,3] THEN
        RAISE EXCEPTION 'Laptop Gamer cambió desde la verificación autorizada';
    END IF;
END
$check$;
