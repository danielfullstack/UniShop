-- PROPUESTA 4D.4B. Solo bases descartables por socket. Requiere un propietario de ejecución NOLOGIN dedicado.
SELECT pg_catalog.set_config('cms.web_app', :'app_role', true),
       pg_catalog.set_config('cms.web_executor', :'cms_executor', true);
DO $guard$
DECLARE executor record;
BEGIN
    IF current_database() NOT IN ('unishop_cms_nueva_test','unishop_cms_actualizacion_test')
        OR inet_server_addr() IS NOT NULL THEN
        RAISE EXCEPTION 'Propuesta CMS exclusiva de instancias descartables';
    END IF;
    SELECT * INTO STRICT executor FROM pg_roles WHERE rolname=current_setting('cms.web_executor');
    IF executor.rolcanlogin OR executor.rolsuper OR executor.rolcreaterole OR executor.rolcreatedb
       OR executor.rolbypassrls OR executor.rolreplication
       OR EXISTS (SELECT FROM pg_auth_members WHERE member=executor.oid) THEN
        RAISE EXCEPTION 'Ejecutor CMS con privilegios excesivos';
    END IF;
    IF pg_has_role(current_setting('cms.web_app'),executor.rolname,'MEMBER') THEN
        RAISE EXCEPTION 'El runtime no puede asumir el rol de ejecución';
    END IF;
END
$guard$;

\ir ../../migrations/lib/007_contenido_web_core.sql
