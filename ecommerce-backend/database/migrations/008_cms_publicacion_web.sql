-- Ejecutar como propietario privilegiado, con psql --single-transaction y roles explícitos.
\set ON_ERROR_STOP on
SELECT set_config('cms.release_app', :'app_role', true),
       set_config('cms.release_actor', :'publisher_role', true);
DO $guard$
BEGIN
    IF nullif(current_setting('cms.release_app',true),'') IS NULL
       OR nullif(current_setting('cms.release_actor',true),'') IS NULL
       OR current_database() NOT IN ('unishop_dev','unishop_cms_nueva_test')
       OR to_regprocedure('cms.web_editor(integer,text,jsonb)') IS NULL
       OR (SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','cms'))<>39
       OR EXISTS (SELECT FROM pg_roles WHERE rolname=current_setting('cms.release_actor')) THEN
        RAISE EXCEPTION 'Destino o estado inesperado para 008';
    END IF;
    IF current_database()='unishop_cms_nueva_test' AND
       (current_setting('cms.release_app')<>'unishop_cms_nueva_test_app'
        OR current_setting('cms.release_actor')<>'cms_publication_test'
        OR inet_server_addr() IS NOT NULL) THEN
        RAISE EXCEPTION 'Roles o conexión de prueba inesperados';
    END IF;
    IF current_database()='unishop_dev' AND
       (current_setting('cms.release_app')<>'unishop_dev_app'
        OR current_setting('cms.release_actor')<>'unishop_dev_cms_publicador'
        OR current_user<>'postgres' OR inet_server_addr() IS NOT NULL) THEN
        RAISE EXCEPTION 'Operador o roles de desarrollo inesperados';
    END IF;
END
$guard$;

CREATE ROLE :"publisher_role" NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

CREATE FUNCTION cms.web_publicacion(actor int, accion text, revision bigint, esperada bigint, portada bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
    PERFORM cms.exigir_admin(actor);
    IF accion='estado' THEN
        RETURN (SELECT jsonb_build_object('versionPortada', p.version::text, 'publicada',p.revision_publica_id::text,
            'historial',(SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.id::bigint DESC),'[]')
                FROM (SELECT id::text,sellado_en AS fecha FROM cms.cms_revisiones
                      WHERE estado='SELLADA' AND EXISTS (SELECT FROM cms.cms_eventos e
                          WHERE e.revision_id=cms_revisiones.id AND e.accion='PUBLICAR')
                      ORDER BY cms_revisiones.id DESC LIMIT 30) h))
            FROM cms.cms_portadas p WHERE p.id=1);
    ELSIF accion='publicar' AND revision>0 AND esperada>0 AND portada>0 THEN
        RETURN jsonb_build_object('id',revision::text,
            'version',cms.publicar(revision,esperada,portada,actor,gen_random_uuid())::text);
    END IF;
    RAISE EXCEPTION 'Operación no autorizada' USING ERRCODE='42501';
END
$fn$;

CREATE FUNCTION cms.web_recuperar(actor int, origen bigint) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
    PERFORM cms.exigir_admin(actor);
    IF NOT EXISTS (SELECT FROM cms.cms_eventos WHERE revision_id=origen AND accion='PUBLICAR') THEN
        RAISE EXCEPTION 'No existe una publicación anterior para recuperar' USING ERRCODE='P0002';
    END IF;
    RETURN cms.crear_borrador(actor,gen_random_uuid(),origen)::text;
END
$fn$;

-- Comparte exactamente el mismo filtro entre manifiesto y entrega de medios.
CREATE FUNCTION cms.web_banners_vigentes()
RETURNS TABLE(id bigint,tipo text,orden smallint,titulo text,subtitulo text,rotulo text,
    "altEscritorio" text,"altMovil" text,boton text,destino text,escritorio bigint,movil bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
    SELECT b.id,s.tipo,b.orden,b.titulo,b.subtitulo,b.rotulo,b.alt_escritorio,b.alt_movil,b.texto_boton,b.destino,
        b.recurso_escritorio_id,b.recurso_movil_id
    FROM cms.cms_portadas p JOIN cms.cms_revisiones v ON v.id=p.revision_publica_id AND v.estado='SELLADA'
    JOIN cms.cms_secciones s ON s.revision_id=v.id AND s.visible
    JOIN cms.cms_banners b ON b.seccion_id=s.id AND b.habilitado
    JOIN cms.cms_recursos d ON d.id=b.recurso_escritorio_id AND d.estado='LISTO' AND d.proposito='BANNER'
    JOIN cms.cms_recursos m ON m.id=b.recurso_movil_id AND m.estado='LISTO' AND m.proposito='BANNER'
    WHERE p.id=1 AND s.tipo IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO')
      AND b.campana_id IS NULL
      AND (b.inicio IS NULL OR (b.inicio<=statement_timestamp() AND statement_timestamp()<b.fin))
      AND (b.destino IS NULL OR b.destino='/catalogo' OR EXISTS (
        SELECT FROM public.productos pr JOIN public.estados_producto e USING(id_estado_producto)
        WHERE e.nombre='ACTIVO' AND b.destino='/catalogo/'||pr.id_producto));
$fn$;

CREATE FUNCTION cms.web_inicio(recurso bigint DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
    WITH vigentes AS MATERIALIZED (SELECT * FROM cms.web_banners_vigentes())
    SELECT CASE WHEN NOT EXISTS(SELECT FROM vigentes WHERE tipo='CARRUSEL') THEN NULL
        WHEN recurso IS NULL THEN (SELECT jsonb_agg(to_jsonb(b)||jsonb_build_object(
            'id',b.id::text,'escritorio',b.escritorio::text,'movil',b.movil::text) ORDER BY b.orden,b.id) FROM vigentes b)
        ELSE (SELECT to_jsonb(r)||jsonb_build_object('id',r.id::text,'generacion',r.generacion::text)
              FROM cms.cms_recursos r WHERE r.id=recurso AND
                  EXISTS (SELECT FROM vigentes WHERE recurso IN (escritorio,movil))) END;
$fn$;

REVOKE ALL ON FUNCTION cms.web_publicacion(int,text,bigint,bigint,bigint),cms.web_recuperar(int,bigint),
    cms.web_inicio(bigint),cms.web_banners_vigentes() FROM PUBLIC;
GRANT USAGE,CREATE ON SCHEMA cms TO :"publisher_role";
GRANT USAGE ON SCHEMA public TO :"publisher_role";
GRANT SELECT(id_usuario,id_rol,estado) ON public.usuarios TO :"publisher_role";
GRANT SELECT(id_rol,nombre) ON public.roles TO :"publisher_role";
GRANT SELECT(id_producto,id_estado_producto) ON public.productos TO :"publisher_role";
GRANT SELECT(id_estado_producto,nombre) ON public.estados_producto TO :"publisher_role";
GRANT SELECT ON cms.cms_portadas,cms.cms_revisiones,cms.cms_secciones,cms.cms_banners,cms.cms_recursos,cms.cms_campanas TO :"publisher_role";
GRANT UPDATE(revision_publica_id,version,actualizado_en) ON cms.cms_portadas TO :"publisher_role";
GRANT UPDATE(estado,sellado_por,sellado_en,actualizado_en,version) ON cms.cms_revisiones TO :"publisher_role";
-- SELECT FOR SHARE exige UPDATE sobre al menos una columna.
GRANT UPDATE(actualizado_en) ON cms.cms_recursos,cms.cms_campanas TO :"publisher_role";
GRANT SELECT(revision_id,accion),INSERT ON cms.cms_eventos TO :"publisher_role";
GRANT USAGE ON SEQUENCE cms.cms_eventos_id_seq TO :"publisher_role";
GRANT EXECUTE ON FUNCTION cms.exigir_admin(int),cms.asegurar_borrador(bigint,bigint),
    cms.publicar(bigint,bigint,bigint,int,uuid),cms.web_banners_vigentes() TO :"publisher_role";
ALTER FUNCTION cms.web_publicacion(int,text,bigint,bigint,bigint) OWNER TO :"publisher_role";
ALTER FUNCTION cms.web_inicio(bigint) OWNER TO :"publisher_role";
-- La recuperación usa las concesiones de copia ya concedidas al editor bajo 007.
SELECT format('GRANT SELECT(revision_id,accion) ON cms.cms_eventos TO %I', pg_get_userbyid(proowner))
FROM pg_proc WHERE oid='cms.web_editor(integer,text,jsonb)'::regprocedure \gexec
SELECT format('GRANT CREATE ON SCHEMA cms TO %I', pg_get_userbyid(proowner))
FROM pg_proc WHERE oid='cms.web_editor(integer,text,jsonb)'::regprocedure \gexec
SELECT format('ALTER FUNCTION cms.web_recuperar(int,bigint) OWNER TO %I', pg_get_userbyid(proowner))
FROM pg_proc WHERE oid='cms.web_editor(integer,text,jsonb)'::regprocedure \gexec
SELECT format('REVOKE CREATE ON SCHEMA cms FROM %I', pg_get_userbyid(proowner))
FROM pg_proc WHERE oid='cms.web_editor(integer,text,jsonb)'::regprocedure \gexec
REVOKE CREATE ON SCHEMA cms FROM :"publisher_role";
GRANT EXECUTE ON FUNCTION cms.web_publicacion(int,text,bigint,bigint,bigint),cms.web_recuperar(int,bigint),
    cms.web_inicio(bigint) TO :"app_role";

DO $check$
DECLARE app text:=current_setting('cms.release_app'); actor text:=current_setting('cms.release_actor');
BEGIN
    IF pg_has_role(app,actor,'MEMBER') OR has_schema_privilege(app,'cms','CREATE')
       OR has_schema_privilege(actor,'cms','CREATE')
       OR has_function_privilege(app,'cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE')
       OR has_function_privilege(app,'cms.web_banners_vigentes()','EXECUTE')
       OR EXISTS (SELECT FROM pg_class WHERE relnamespace='cms'::regnamespace AND relkind='r'
           AND (has_table_privilege(app,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
                OR has_any_column_privilege(app,oid,'SELECT,INSERT,UPDATE')))
       OR EXISTS (SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) acl
           WHERE p.pronamespace='cms'::regnamespace AND p.proname IN
              ('web_publicacion','web_inicio','web_recuperar','web_banners_vigentes') AND acl.grantee=0)
       OR has_table_privilege(actor,'cms.cms_eventos','UPDATE,DELETE,TRUNCATE') THEN
        RAISE EXCEPTION 'Permisos inesperados para 008';
    END IF;
END
$check$;
