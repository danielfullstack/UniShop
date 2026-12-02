\set ON_ERROR_STOP on
BEGIN READ ONLY;
DO $check$
DECLARE
    app oid;
    executor oid;
    namespace oid;
BEGIN
    IF current_database() <> 'unishop_dev'
        OR current_setting('server_version_num')::int <> 160015 THEN
        RAISE EXCEPTION 'Destino inesperado para verificar 007';
    END IF;
    SELECT oid INTO STRICT app FROM pg_roles WHERE rolname='unishop_dev_app';
    SELECT oid INTO STRICT executor FROM pg_roles WHERE rolname='unishop_dev_cms_web_exec'
        AND NOT (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls);
    SELECT oid INTO STRICT namespace FROM pg_namespace WHERE nspname='cms';
    IF EXISTS (SELECT FROM pg_auth_members WHERE member IN (app,executor) OR roleid=executor)
        OR NOT has_schema_privilege(app,namespace,'USAGE')
        OR NOT has_schema_privilege(executor,namespace,'USAGE')
        OR has_schema_privilege(app,namespace,'CREATE')
        OR has_schema_privilege(executor,namespace,'CREATE')
        OR has_schema_privilege(app,'public','CREATE')
        OR has_database_privilege(app,current_database(),'CREATE,TEMP')
        OR EXISTS (SELECT FROM pg_class WHERE relnamespace=namespace AND
            ((relkind='r' AND (has_table_privilege(app,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                OR has_any_column_privilege(app,oid,'SELECT,INSERT,UPDATE,REFERENCES')))
             OR (relkind='S' AND has_sequence_privilege(app,oid,'SELECT,USAGE,UPDATE'))))
        OR (SELECT count(*) FROM pg_proc p WHERE p.pronamespace=namespace
             AND p.proname IN ('web_editor','web_recurso') AND p.proowner=executor AND p.prosecdef
             AND p.proconfig=ARRAY['search_path=pg_catalog'] AND has_function_privilege(app,p.oid,'EXECUTE')
             AND NOT EXISTS (SELECT FROM aclexplode(p.proacl) WHERE grantee=0))<>2
        OR (SELECT count(*) FROM pg_proc WHERE pronamespace=namespace AND has_function_privilege(app,oid,'EXECUTE'))<>2
        OR EXISTS (SELECT FROM pg_proc WHERE pronamespace=namespace AND proname='publicar'
                    AND has_function_privilege(executor,oid,'EXECUTE'))
        OR EXISTS (SELECT FROM pg_class WHERE relnamespace=namespace AND
            ((relname='cms_portadas' AND has_column_privilege(executor,oid,'revision_publica_id','UPDATE'))
             OR (relname='cms_eventos' AND has_table_privilege(executor,oid,'UPDATE,DELETE,TRUNCATE'))))
        OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>25
        OR (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>14 THEN
        RAISE EXCEPTION 'Permisos o estructura distintos de los aprobados para 007';
    END IF;
END
$check$;
SELECT '007: dos funciones acotadas, 39 tablas y permisos verificados';
ROLLBACK;
