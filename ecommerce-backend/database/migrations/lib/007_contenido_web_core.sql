-- Núcleo compartido. Ejecutar a través del instalador descartable u operativo en una sola transacción.
DO $context$
BEGIN
    IF nullif(current_setting('cms.web_app',true),'') IS NULL
       OR nullif(current_setting('cms.web_executor',true),'') IS NULL THEN
        RAISE EXCEPTION 'Ejecute 007 mediante un instalador autorizado en una transacción';
    END IF;
END
$context$;
CREATE FUNCTION cms.web_editor(actor int, accion text, dato jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $sql$
DECLARE
    revision bigint;
    version_esperada bigint;
    seccion bigint;
    tipo_bloque text := dato->>'tipo';
    peticion uuid := gen_random_uuid();
    resultado jsonb;
    ids bigint[];
    actuales bigint[];
BEGIN
    PERFORM cms.exigir_admin(actor);
    IF jsonb_typeof(dato) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Se requiere una operación tipada' USING ERRCODE='22023';
    END IF;
    IF accion IN ('ver','guardar','retirar','orden') THEN
        IF coalesce(dato->>'revision','') !~ '^[1-9][0-9]{0,18}$' THEN
            RAISE EXCEPTION 'Revisión inválida' USING ERRCODE='22023';
        END IF;
        revision:=(dato->>'revision')::bigint;
    END IF;
    IF accion IN ('guardar','retirar','orden') THEN
        IF coalesce(dato->>'version','') !~ '^[1-9][0-9]{0,18}$' THEN
            RAISE EXCEPTION 'Versión inválida' USING ERRCODE='22023';
        END IF;
        version_esperada:=(dato->>'version')::bigint;
        IF (accion='retirar' OR (accion='guardar' AND dato->>'banner' IS NOT NULL))
           AND coalesce(dato->>'banner','') !~ '^[1-9][0-9]{0,18}$' THEN
            RAISE EXCEPTION 'Banner inválido' USING ERRCODE='22023';
        END IF;
    END IF;
    CASE accion
    WHEN 'listar' THEN
        SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id::text,'version',r.version::text)
            ORDER BY r.id DESC),'[]') INTO resultado
        FROM (SELECT id,version FROM cms.cms_revisiones WHERE estado='BORRADOR' ORDER BY id DESC LIMIT 30) r;
        RETURN resultado;
    WHEN 'crear' THEN
        revision:=cms.crear_borrador(actor,peticion);
    WHEN 'ver' THEN NULL;
    WHEN 'guardar' THEN
        PERFORM cms.asegurar_borrador(revision,version_esperada);
        IF tipo_bloque IS NULL OR tipo_bloque NOT IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO') THEN
            RAISE EXCEPTION 'Tipo de bloque inválido' USING ERRCODE='22023';
        END IF;
        SELECT id INTO seccion FROM cms.cms_secciones WHERE revision_id=revision AND cms_secciones.tipo=tipo_bloque;
        IF seccion IS NULL THEN
            seccion:=cms.guardar_seccion(revision,version_esperada,actor,peticion,tipo_bloque,NULL,
                  (SELECT coalesce(max(orden),0)+1 FROM cms.cms_secciones WHERE revision_id=revision)::smallint,
                  true,(CASE tipo_bloque WHEN 'CARRUSEL' THEN 5 WHEN 'BANNERS_SECUNDARIOS' THEN 3 ELSE 1 END)::smallint);
            version_esperada:=version_esperada+1;
        END IF;
        IF dato->>'banner' IS NULL AND
            (SELECT count(*) FROM cms.cms_banners WHERE seccion_id=seccion)>=
            (SELECT limite FROM cms.cms_secciones WHERE id=seccion) THEN
            RAISE EXCEPTION 'Límite de banners alcanzado' USING ERRCODE='23514';
        END IF;
        PERFORM cms.guardar_banner(revision,version_esperada,actor,peticion,seccion,
            (dato->>'banner')::bigint,(SELECT campana_id FROM cms.cms_banners WHERE id=(dato->>'banner')::bigint AND seccion_id=seccion),(dato->>'escritorio')::bigint,(dato->>'movil')::bigint,
            dato->>'titulo',dato->>'subtitulo',dato->>'rotulo',dato->>'altEscritorio',dato->>'altMovil',
            dato->>'boton',dato->>'destino',
            CASE WHEN dato->>'banner' IS NULL THEN
                (SELECT coalesce(max(orden),0)+1 FROM cms.cms_banners WHERE seccion_id=seccion)
                ELSE (SELECT orden FROM cms.cms_banners WHERE id=(dato->>'banner')::bigint AND seccion_id=seccion)
            END::smallint,(dato->>'habilitado')::boolean,(dato->>'inicio')::timestamptz,(dato->>'fin')::timestamptz);
    WHEN 'retirar' THEN
        IF NOT EXISTS (SELECT FROM cms.cms_banners b JOIN cms.cms_secciones s ON s.id=b.seccion_id
           WHERE b.id=(dato->>'banner')::bigint AND s.revision_id=revision
           AND s.tipo IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO')) THEN
            RAISE EXCEPTION 'Banner ausente' USING ERRCODE='P0002';
        END IF;
        PERFORM cms.desvincular_banner(revision,version_esperada,actor,peticion,(dato->>'banner')::bigint);
    WHEN 'orden' THEN
        IF jsonb_typeof(dato->'ids') IS DISTINCT FROM 'array'
           OR EXISTS (SELECT FROM jsonb_array_elements_text(dato->'ids') id WHERE id IS NULL OR id !~ '^[1-9][0-9]{0,18}$') THEN
            RAISE EXCEPTION 'Orden inválido' USING ERRCODE='22023';
        END IF;
        PERFORM cms.asegurar_borrador(revision,version_esperada);
        SELECT id INTO seccion FROM cms.cms_secciones WHERE revision_id=revision AND cms_secciones.tipo=tipo_bloque
            AND cms_secciones.tipo IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO');
        SELECT array_agg(value::bigint ORDER BY ordinality) INTO ids
        FROM jsonb_array_elements_text(dato->'ids') WITH ORDINALITY;
        SELECT array_agg(id ORDER BY id) INTO actuales FROM cms.cms_banners WHERE seccion_id=seccion;
        IF ids IS NULL OR actuales IS DISTINCT FROM (SELECT array_agg(x ORDER BY x) FROM unnest(ids) x) THEN
            RAISE EXCEPTION 'El orden debe contener todos los banners una sola vez' USING ERRCODE='22023';
        END IF;
        UPDATE cms.cms_banners b SET orden=u.posicion FROM unnest(ids) WITH ORDINALITY u(id,posicion)
        WHERE b.id=u.id AND b.seccion_id=seccion;
        PERFORM cms.registrar_edicion(revision,version_esperada,actor,peticion);
    ELSE RAISE EXCEPTION 'Operación no autorizada' USING ERRCODE='42501';
    END CASE;

    SELECT jsonb_build_object('id',v.id::text,'version',v.version::text,'banners',coalesce((
        SELECT jsonb_agg(jsonb_build_object('id',b.id::text,'tipo',s.tipo,
            'escritorio',b.recurso_escritorio_id::text,'movil',b.recurso_movil_id::text,
            'titulo',b.titulo,'subtitulo',b.subtitulo,'rotulo',b.rotulo,'altEscritorio',b.alt_escritorio,
            'altMovil',b.alt_movil,'boton',b.texto_boton,'destino',b.destino,'orden',b.orden,
            'habilitado',b.habilitado,'inicio',b.inicio,'fin',b.fin) ORDER BY s.orden,b.orden)
        FROM cms.cms_secciones s JOIN cms.cms_banners b ON b.seccion_id=s.id
        WHERE s.revision_id=v.id AND s.tipo IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO')
    ),'[]')) INTO resultado FROM cms.cms_revisiones v WHERE v.id=revision AND v.estado='BORRADOR';
    IF resultado IS NULL THEN RAISE EXCEPTION 'Borrador no disponible' USING ERRCODE='P0002'; END IF;
    RETURN resultado;
END
$sql$;

CREATE FUNCTION cms.web_recurso(actor int, accion text, dato jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $sql$
DECLARE
    r cms.cms_recursos%ROWTYPE;
    clave uuid := (dato->>'clave')::uuid;
BEGIN
    PERFORM cms.exigir_admin(actor);
    IF accion='listar' THEN
        RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)||jsonb_build_object('id',x.id::text) ORDER BY x.id DESC),'[]') FROM (
            SELECT id,estado,mime,ancho,alto,creado_en FROM cms.cms_recursos
            WHERE proposito='BANNER' AND estado IN ('RESERVADO','LISTO') ORDER BY id DESC LIMIT 100
        ) x);
    END IF;
    IF accion='reservar' THEN
        INSERT INTO cms.cms_recursos(proposito,clave_operacion,bucket,objeto,hash_entrada,creado_por)
        VALUES('BANNER',clave,dato->>'bucket','cms/banners/'||clave::text,dato->>'hash',actor)
        ON CONFLICT (clave_operacion) DO NOTHING;
        SELECT * INTO r FROM cms.cms_recursos WHERE clave_operacion=clave;
        IF r.creado_por<>actor OR r.hash_entrada IS DISTINCT FROM dato->>'hash'
            OR r.bucket IS DISTINCT FROM dato->>'bucket' OR r.proposito<>'BANNER'
            OR r.estado NOT IN ('RESERVADO','LISTO') THEN
            RAISE EXCEPTION 'Clave de carga en conflicto' USING ERRCODE='55000';
        END IF;
    ELSIF accion IN ('ver','confirmar') THEN
        IF coalesce(dato->>'id','') !~ '^[1-9][0-9]{0,18}$'
           OR (accion='confirmar' AND coalesce(dato->>'generacion','') !~ '^[1-9][0-9]{0,19}$') THEN
            RAISE EXCEPTION 'Identidad de recurso inválida' USING ERRCODE='22023';
        END IF;
        SELECT * INTO r FROM cms.cms_recursos WHERE id=(dato->>'id')::bigint AND proposito='BANNER'
            AND estado IN ('RESERVADO','LISTO') FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Recurso no disponible' USING ERRCODE='P0002'; END IF;
        IF accion='confirmar' THEN
            IF r.estado='LISTO' AND (r.generacion IS DISTINCT FROM (dato->>'generacion')::numeric
                OR r.hash_contenido IS DISTINCT FROM dato->>'hash') THEN
                RAISE EXCEPTION 'Generación del recurso en conflicto' USING ERRCODE='55000';
            ELSIF r.estado='RESERVADO' THEN
                UPDATE cms.cms_recursos SET estado='LISTO',generacion=(dato->>'generacion')::numeric,
                    mime=dato->>'mime',bytes=(dato->>'bytes')::int,ancho=(dato->>'ancho')::smallint,
                    alto=(dato->>'alto')::smallint,hash_contenido=dato->>'hash',version_atestacion=1,
                    actualizado_en=statement_timestamp() WHERE id=r.id RETURNING * INTO r;
                INSERT INTO cms.cms_eventos(actor_id,accion,peticion_id,recurso_id)
                VALUES(actor,'GESTIONAR_RECURSO',gen_random_uuid(),r.id);
            END IF;
        END IF;
    ELSE RAISE EXCEPTION 'Operación no autorizada' USING ERRCODE='42501';
    END IF;
    RETURN to_jsonb(r)||jsonb_build_object('id',r.id::text,'generacion',r.generacion::text);
END
$sql$;

REVOKE ALL ON FUNCTION cms.web_editor(int,text,jsonb),cms.web_recurso(int,text,jsonb) FROM PUBLIC;
GRANT USAGE,CREATE ON SCHEMA cms TO :"cms_executor";
GRANT USAGE ON SCHEMA public TO :"cms_executor";
GRANT SELECT (id_usuario,id_rol,estado) ON public.usuarios TO :"cms_executor";
GRANT SELECT (id_rol,nombre) ON public.roles TO :"cms_executor";
GRANT SELECT,INSERT ON cms.cms_revisiones,cms.cms_recursos,cms.cms_secciones TO :"cms_executor";
GRANT UPDATE(version,actualizado_en) ON cms.cms_revisiones TO :"cms_executor";
GRANT UPDATE(estado,generacion,mime,bytes,ancho,alto,hash_contenido,version_atestacion,actualizado_en)
    ON cms.cms_recursos TO :"cms_executor";
GRANT UPDATE(titulo,orden,visible,limite) ON cms.cms_secciones TO :"cms_executor";
GRANT SELECT,INSERT,UPDATE,DELETE ON cms.cms_banners TO :"cms_executor";
GRANT SELECT,INSERT ON cms.cms_seccion_productos,cms.cms_seccion_categorias,cms.cms_seccion_marcas,
    cms.cms_enlaces_footer TO :"cms_executor";
GRANT INSERT ON cms.cms_eventos TO :"cms_executor";
-- FOR UPDATE en crear_borrador necesita privilegio de actualización. Se limita a una columna de mantenimiento.
GRANT SELECT,UPDATE(actualizado_en) ON cms.cms_portadas TO :"cms_executor";
GRANT USAGE ON SEQUENCE cms.cms_revisiones_id_seq,cms.cms_recursos_id_seq,cms.cms_secciones_id_seq,
    cms.cms_banners_id_seq,cms.cms_enlaces_footer_id_seq,cms.cms_eventos_id_seq TO :"cms_executor";
GRANT EXECUTE ON FUNCTION cms.exigir_admin(int),cms.asegurar_borrador(bigint,bigint),
    cms.registrar_edicion(bigint,bigint,int,uuid),cms.crear_borrador(int,uuid,bigint),
    cms.guardar_seccion(bigint,bigint,int,uuid,text,text,smallint,boolean,smallint),
    cms.guardar_banner(bigint,bigint,int,uuid,bigint,bigint,bigint,bigint,bigint,text,text,text,text,text,text,text,smallint,boolean,timestamptz,timestamptz),
    cms.desvincular_banner(bigint,bigint,int,uuid,bigint) TO :"cms_executor";
ALTER FUNCTION cms.web_editor(int,text,jsonb) OWNER TO :"cms_executor";
ALTER FUNCTION cms.web_recurso(int,text,jsonb) OWNER TO :"cms_executor";
REVOKE CREATE ON SCHEMA cms FROM :"cms_executor";
GRANT USAGE ON SCHEMA cms TO :"app_role";
GRANT EXECUTE ON FUNCTION cms.web_editor(int,text,jsonb),cms.web_recurso(int,text,jsonb) TO :"app_role";

DO $post$
DECLARE runtime text := current_setting('cms.web_app');
    exec_role text := current_setting('cms.web_executor');
BEGIN
    IF (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>14
       OR has_schema_privilege(runtime,'cms','CREATE')
       OR has_schema_privilege(exec_role,'cms','CREATE')
       OR pg_has_role(runtime,exec_role,'MEMBER')
       OR has_column_privilege(exec_role,'cms.cms_portadas','revision_publica_id','UPDATE')
       OR has_column_privilege(exec_role,'cms.cms_revisiones','estado','UPDATE')
       OR has_table_privilege(exec_role,'cms.cms_eventos','UPDATE,DELETE,TRUNCATE')
       OR has_function_privilege(runtime,'cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE')
       OR has_function_privilege(exec_role,'cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE')
       OR EXISTS (SELECT FROM pg_class WHERE relnamespace='cms'::regnamespace AND
          ((relkind='r' AND (has_table_privilege(runtime,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                OR has_any_column_privilege(runtime,oid,'SELECT,INSERT,UPDATE,REFERENCES')))
           OR (relkind='S' AND has_sequence_privilege(runtime,oid,'SELECT,USAGE,UPDATE'))))
       OR (SELECT count(*) FROM pg_proc p WHERE p.pronamespace='cms'::regnamespace
            AND p.proname IN ('web_editor','web_recurso') AND p.prosecdef
            AND pg_get_userbyid(p.proowner)=exec_role AND p.proconfig=ARRAY['search_path=pg_catalog']
            AND has_function_privilege(runtime,p.oid,'EXECUTE')
            AND NOT EXISTS(SELECT FROM aclexplode(p.proacl) WHERE grantee=0))<>2 THEN
        RAISE EXCEPTION 'Falló la verificación final de permisos CMS';
    END IF;
END
$post$;
