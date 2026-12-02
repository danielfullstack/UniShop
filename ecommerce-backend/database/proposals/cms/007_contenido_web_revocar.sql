-- Cierre SQL posterior a CMS_WEB_ENABLED=false. Ejecutar en una sola transacción autorizada.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
    IF current_database()<>'unishop_dev' OR current_user<>'postgres' OR inet_server_addr() IS NOT NULL
       OR to_regprocedure('cms.web_editor(integer,text,jsonb)') IS NULL
       OR to_regprocedure('cms.web_recurso(integer,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'Destino o estado inesperado para el cierre CMS';
    END IF;
END
$guard$;
REVOKE EXECUTE ON FUNCTION cms.web_editor(int,text,jsonb),cms.web_recurso(int,text,jsonb) FROM unishop_dev_app;
REVOKE USAGE ON SCHEMA cms FROM unishop_dev_app;
DO $post$
BEGIN
    IF has_schema_privilege('unishop_dev_app','cms','USAGE,CREATE')
       OR has_function_privilege('unishop_dev_app','cms.web_editor(integer,text,jsonb)','EXECUTE')
       OR has_function_privilege('unishop_dev_app','cms.web_recurso(integer,text,jsonb)','EXECUTE') THEN
        RAISE EXCEPTION 'El CMS conserva acceso heredado. Revisar ACL antes de confirmar';
    END IF;
END
$post$;
