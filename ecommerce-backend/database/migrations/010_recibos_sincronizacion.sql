-- Instalación transaccional tras 009. En desarrollo, usar el instalador con respaldo verificado.
DO $guard$
BEGIN
    IF current_database() NOT IN ('unishop_dev','unishop_cms_nueva_test')
       OR inet_server_addr() IS NOT NULL
       OR (current_database()='unishop_dev' AND (current_user<>'postgres' OR current_setting('server_version_num')::int<>160015))
       OR to_regprocedure('cms.web_comercio(integer,text,bigint,bigint,jsonb)') IS NULL
       OR (SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','cms'))<>39 THEN
        RAISE EXCEPTION 'Destino inesperado para la propuesta de sincronización';
    END IF;
END
$guard$;

ALTER TABLE public.carrito
    ADD COLUMN sincronizaciones jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD CONSTRAINT carrito_sincronizaciones_objeto CHECK (jsonb_typeof(sincronizaciones)='object');
