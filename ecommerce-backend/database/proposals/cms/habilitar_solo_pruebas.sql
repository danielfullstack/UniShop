-- Emula el contrato futuro solo en el clúster de pruebas. Nunca instalar en un entorno operativo.
DO $guard$
BEGIN
    IF current_database() NOT IN ('unishop_cms_nueva_test','unishop_cms_actualizacion_test')
       OR inet_server_addr() IS NOT NULL THEN
        RAISE EXCEPTION 'Habilitación CMS exclusiva del verificador aislado';
    END IF;
    IF EXISTS (SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace
               WHERE n.nspname='cms' AND (f.prosecdef OR has_function_privilege('cms_test_app',f.oid,'EXECUTE')))
       OR has_schema_privilege('cms_test_app','cms','USAGE') THEN
        RAISE EXCEPTION 'La instalación oficial no dejó cerrado el CMS';
    END IF;
END
$guard$;

ALTER FUNCTION cms.crear_borrador(int,uuid,bigint) SECURITY DEFINER;
ALTER FUNCTION cms.guardar_seccion(bigint,bigint,int,uuid,text,text,smallint,boolean,smallint) SECURITY DEFINER;
ALTER FUNCTION cms.guardar_banner(bigint,bigint,int,uuid,bigint,bigint,bigint,bigint,bigint,text,text,text,text,text,text,text,smallint,boolean,timestamptz,timestamptz) SECURITY DEFINER;
ALTER FUNCTION cms.desvincular_banner(bigint,bigint,int,uuid,bigint) SECURITY DEFINER;
ALTER FUNCTION cms.publicar(bigint,bigint,bigint,int,uuid) SECURITY DEFINER;
ALTER FUNCTION cms.inicio_publico() SECURITY DEFINER;
ALTER FUNCTION cms.vista_previa(bigint,int,timestamptz) SECURITY DEFINER;

GRANT USAGE ON SCHEMA cms TO cms_test_app;
GRANT EXECUTE ON FUNCTION cms.crear_borrador(int,uuid,bigint),
    cms.guardar_seccion(bigint,bigint,int,uuid,text,text,smallint,boolean,smallint),
    cms.guardar_banner(bigint,bigint,int,uuid,bigint,bigint,bigint,bigint,bigint,text,text,text,text,text,text,text,smallint,boolean,timestamptz,timestamptz),
    cms.desvincular_banner(bigint,bigint,int,uuid,bigint),
    cms.publicar(bigint,bigint,bigint,int,uuid),cms.inicio_publico(),
    cms.vista_previa(bigint,int,timestamptz) TO cms_test_app;
