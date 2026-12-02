INSERT INTO pg_temp.unishop_huella_temporal VALUES ('despues', pg_temp.huella_public());
DO $check$
DECLARE tabla record;
        poblada boolean;
        app text := 'unishop_dev_app';
        cms_oid oid := 'cms'::regnamespace;
BEGIN
    IF (SELECT count(DISTINCT huella) FROM pg_temp.unishop_huella_temporal)<>1
       OR (SELECT count(*) FROM pg_temp.unishop_huella_temporal)<>2
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>25
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>14
       OR (SELECT count(*) FROM pg_constraint WHERE connamespace=cms_oid AND contype='p')<>14
       OR EXISTS(SELECT FROM pg_constraint WHERE connamespace=cms_oid AND NOT convalidated)
       OR EXISTS(SELECT FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
                 WHERE c.relnamespace=cms_oid AND (NOT i.indisvalid OR NOT i.indisready))
       OR EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
                 WHERE c.relnamespace=cms_oid AND NOT t.tgisinternal AND t.tgenabled<>'O')
       OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='cms.cms_eventos'::regclass AND tgname='proteger_eventos')
       OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='cms.cms_portadas'::regclass AND tgname='proteger_puntero')
       OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='cms.cms_revisiones'::regclass AND tgname='proteger_revision') THEN
        RAISE EXCEPTION 'Falló la comprobación de integridad estructural';
    END IF;
    IF NOT EXISTS (SELECT FROM cms.cms_portadas WHERE id=1 AND version=1 AND revision_publica_id IS NULL)
       OR (SELECT count(*) FROM cms.cms_portadas)<>1 THEN
        RAISE EXCEPTION 'Semilla de portada inesperada';
    END IF;
    FOR tabla IN SELECT oid,relname,relkind,relacl FROM pg_class WHERE relnamespace=cms_oid AND relkind IN ('r','S') LOOP
        IF EXISTS (SELECT FROM aclexplode(tabla.relacl) WHERE grantee=0) THEN
            RAISE EXCEPTION 'Permiso PUBLIC en %',tabla.relname;
        END IF;
        IF tabla.relkind='r' THEN
            IF tabla.relname<>'cms_portadas' THEN
                EXECUTE format('SELECT EXISTS (SELECT FROM cms.%I)',tabla.relname) INTO STRICT poblada;
                IF poblada THEN RAISE EXCEPTION 'Tabla CMS inesperadamente poblada: %',tabla.relname; END IF;
            END IF;
            IF has_table_privilege(app,tabla.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN
                RAISE EXCEPTION 'Permiso de aplicación en %',tabla.relname;
            END IF;
        ELSIF has_sequence_privilege(app,tabla.oid,'USAGE,SELECT,UPDATE') THEN
            RAISE EXCEPTION 'Permiso de aplicación en secuencia %',tabla.relname;
        END IF;
    END LOOP;
    IF has_database_privilege(app,current_database(),'CREATE,TEMP')
       OR has_schema_privilege(app,'public','CREATE')
       OR has_schema_privilege(app,'cms','USAGE,CREATE')
       OR EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'
                 AND has_table_privilege(app,oid,'TRUNCATE'))
       OR EXISTS(SELECT FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a
                  WHERE n.oid=cms_oid AND a.grantee=0)
       OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=cms_oid
                 AND (p.prosecdef OR p.proowner<>(SELECT oid FROM pg_roles WHERE rolname=current_user)
                      OR has_function_privilege(app,p.oid,'EXECUTE')
                      OR EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) WHERE grantee=0))) THEN
        RAISE EXCEPTION 'Permisos efectivos superiores a los autorizados';
    END IF;
END
$check$;
SELECT 'HUELLA_PUBLIC_ANTES_Y_DESPUES', huella FROM pg_temp.unishop_huella_temporal WHERE etapa='antes';
