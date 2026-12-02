-- Migración operativa exclusiva de unishop_dev. Requiere el instalador con respaldo verificado.
\set ON_ERROR_STOP on
\set app_role unishop_dev_app
\set cms_executor unishop_dev_cms_web_exec
SELECT pg_catalog.set_config('cms.web_confirm', :'confirmar_007', true),
       pg_catalog.set_config('cms.web_app', :'app_role', true),
       pg_catalog.set_config('cms.web_executor', :'cms_executor', true);

DO $guard$
DECLARE runtime record;
BEGIN
    IF current_database()<>'unishop_dev' OR current_user<>'postgres' OR inet_server_addr() IS NOT NULL
       OR current_setting('server_version_num')::int<>160015
       OR current_setting('cms.web_confirm')<>'unishop_dev'
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>25
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>14
       OR NOT EXISTS (SELECT FROM cms.cms_portadas WHERE id=1 AND revision_publica_id IS NULL)
       OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='cms'::regnamespace AND proname IN ('web_editor','web_recurso'))
       OR EXISTS (SELECT FROM pg_roles WHERE rolname='unishop_dev_cms_web_exec') THEN
        RAISE EXCEPTION 'Destino, estado del CMS o rol dedicado inesperado';
    END IF;
    SELECT * INTO STRICT runtime FROM pg_roles WHERE rolname='unishop_dev_app';
    IF NOT runtime.rolcanlogin OR runtime.rolsuper OR runtime.rolcreaterole OR runtime.rolcreatedb
       OR runtime.rolbypassrls OR runtime.rolreplication
       OR EXISTS (SELECT FROM pg_auth_members WHERE member=runtime.oid)
       OR has_schema_privilege(runtime.rolname,'cms','USAGE,CREATE')
       OR has_database_privilege(runtime.rolname,current_database(),'CREATE,TEMP') THEN
        RAISE EXCEPTION 'El rol de aplicación no está cerrado o tiene privilegios incompatibles';
    END IF;
END
$guard$;

CREATE ROLE unishop_dev_cms_web_exec NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
\ir lib/007_contenido_web_core.sql
