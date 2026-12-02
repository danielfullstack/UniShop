-- Requiere una transacción común y -v cms_target con el nombre literal de la base.
SELECT pg_catalog.set_config('unishop.cms_install_target', :'cms_target', true);
DO $guard$
BEGIN
    IF current_database() = 'unishop' OR current_database() IS DISTINCT FROM
          current_setting('unishop.cms_install_target',true)
       OR current_setting('server_version_num')::int NOT BETWEEN 160000 AND 169999 THEN
        RAISE EXCEPTION 'Destino o versión PostgreSQL no autorizados para CMS';
    END IF;
    IF (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>14 THEN
        RAISE EXCEPTION 'Ejecute primero 004 y 005 en esta transacción';
    END IF;
END
$guard$;

-- Defensa adicional al límite de permisos. Los agregados sellados conservan sus filas.
CREATE FUNCTION cms.proteger_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE prev jsonb; sig jsonb; padres bigint[]; estado_revision text;
BEGIN
    IF TG_TABLE_NAME='cms_revisiones' THEN
        IF TG_OP<>'INSERT' AND OLD.estado='SELLADA' THEN
            RAISE EXCEPTION 'Revisión sellada inmutable' USING ERRCODE='55000';
        END IF;
    ELSIF TG_TABLE_NAME='cms_portadas' THEN
        IF NEW.revision_publica_id IS NOT NULL AND NOT EXISTS (
            SELECT FROM cms.cms_revisiones WHERE id=NEW.revision_publica_id AND estado='SELLADA'
        ) THEN
            RAISE EXCEPTION 'El puntero exige una revisión sellada' USING ERRCODE='23514';
        END IF;
    ELSE
        IF TG_OP<>'INSERT' THEN prev:=to_jsonb(OLD); END IF;
        IF TG_OP<>'DELETE' THEN sig:=to_jsonb(NEW); END IF;
        IF TG_TABLE_NAME IN ('cms_secciones','cms_enlaces_footer') THEN
            padres:=ARRAY[(prev->>'revision_id')::bigint,(sig->>'revision_id')::bigint];
        ELSE
            SELECT array_agg(revision_id) INTO padres FROM cms.cms_secciones
            WHERE id IN ((prev->>'seccion_id')::bigint,(sig->>'seccion_id')::bigint);
        END IF;
        FOR estado_revision IN
            SELECT estado FROM cms.cms_revisiones WHERE id=ANY(padres) ORDER BY id FOR SHARE
        LOOP
            IF estado_revision='SELLADA' THEN
                RAISE EXCEPTION 'Contenido de revisión sellada inmutable' USING ERRCODE='55000';
            END IF;
        END LOOP;
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END
$fn$;

CREATE TRIGGER proteger_revision BEFORE UPDATE OR DELETE ON cms.cms_revisiones
FOR EACH ROW EXECUTE FUNCTION cms.proteger_revision();
CREATE TRIGGER proteger_puntero BEFORE INSERT OR UPDATE OF revision_publica_id ON cms.cms_portadas
FOR EACH ROW EXECUTE FUNCTION cms.proteger_revision();

DO $triggers$
DECLARE tabla text;
BEGIN
    FOREACH tabla IN ARRAY ARRAY['cms_secciones','cms_banners','cms_seccion_productos','cms_seccion_categorias',
                                'cms_seccion_marcas','cms_enlaces_footer'] LOOP
        EXECUTE format('CREATE TRIGGER proteger_revision BEFORE INSERT OR UPDATE OR DELETE ON cms.%I '
            'FOR EACH ROW EXECUTE FUNCTION cms.proteger_revision()',tabla);
    END LOOP;
END
$triggers$;

CREATE FUNCTION cms.exigir_admin(actor int) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
    IF NOT EXISTS (SELECT FROM public.usuarios u JOIN public.roles r USING(id_rol)
                   WHERE u.id_usuario=actor AND u.estado AND r.nombre='ADMINISTRADOR') THEN
        RAISE EXCEPTION 'Administrador activo requerido' USING ERRCODE='42501';
    END IF;
END
$fn$;

CREATE FUNCTION cms.asegurar_borrador(revision bigint, esperada bigint) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
    PERFORM FROM cms.cms_revisiones
    WHERE id=revision AND estado='BORRADOR' AND version=esperada FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Borrador ausente, sellado o desactualizado' USING ERRCODE='55000';
    END IF;
END
$fn$;

CREATE FUNCTION cms.registrar_edicion(revision bigint, esperada bigint, actor int, peticion uuid) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE nueva bigint;
BEGIN
    UPDATE cms.cms_revisiones SET version=version+1, actualizado_en=statement_timestamp()
    WHERE id=revision RETURNING version INTO nueva;
    INSERT INTO cms.cms_eventos(actor_id,accion,peticion_id,revision_id,version_previa,version_nueva)
    VALUES(actor,'GUARDAR_BORRADOR',peticion,revision,esperada,nueva);
    RETURN nueva;
END
$fn$;

CREATE FUNCTION cms.crear_borrador(actor int, peticion uuid, origen bigint DEFAULT NULL) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE
    base bigint;
    borrador bigint;
    nueva_seccion bigint;
    anterior cms.cms_revisiones%ROWTYPE;
    seccion cms.cms_secciones%ROWTYPE;
BEGIN
    PERFORM cms.exigir_admin(actor);
    SELECT revision_publica_id,coalesce(origen,revision_publica_id) INTO base,origen
    FROM cms.cms_portadas WHERE id=1 FOR UPDATE;
    IF origen IS NOT NULL THEN
        SELECT * INTO STRICT anterior FROM cms.cms_revisiones WHERE id=origen AND estado='SELLADA';
    END IF;
    INSERT INTO cms.cms_revisiones(base_publica_id,origen_id,nombre_tienda,logo_id,texto_footer,email_contacto,telefono_contacto,creado_por)
    VALUES(base,origen,coalesce(anterior.nombre_tienda,'UniShop'),anterior.logo_id,anterior.texto_footer,
           anterior.email_contacto,anterior.telefono_contacto,actor)
    RETURNING id INTO borrador;

    FOR seccion IN SELECT * FROM cms.cms_secciones WHERE revision_id=origen ORDER BY orden LOOP
        INSERT INTO cms.cms_secciones(revision_id,tipo,titulo,orden,visible,limite)
        VALUES(borrador,seccion.tipo,seccion.titulo,seccion.orden,seccion.visible,seccion.limite)
        RETURNING id INTO nueva_seccion;
        INSERT INTO cms.cms_banners(seccion_id,campana_id,recurso_escritorio_id,recurso_movil_id,titulo,subtitulo,
                rotulo,alt_escritorio,alt_movil,texto_boton,destino,orden,habilitado,inicio,fin)
        SELECT nueva_seccion,campana_id,recurso_escritorio_id,recurso_movil_id,titulo,subtitulo,rotulo,
               alt_escritorio,alt_movil,texto_boton,destino,orden,habilitado,inicio,fin
        FROM cms.cms_banners WHERE seccion_id=seccion.id;
        INSERT INTO cms.cms_seccion_productos SELECT nueva_seccion,producto_id,orden FROM cms.cms_seccion_productos WHERE seccion_id=seccion.id;
        INSERT INTO cms.cms_seccion_categorias SELECT nueva_seccion,categoria_id,orden FROM cms.cms_seccion_categorias WHERE seccion_id=seccion.id;
        INSERT INTO cms.cms_seccion_marcas SELECT nueva_seccion,marca_clave,orden FROM cms.cms_seccion_marcas WHERE seccion_id=seccion.id;
    END LOOP;
    INSERT INTO cms.cms_enlaces_footer(revision_id,tipo,etiqueta,descripcion,destino,orden)
    SELECT borrador,tipo,etiqueta,descripcion,destino,orden FROM cms.cms_enlaces_footer WHERE revision_id=origen;
    INSERT INTO cms.cms_eventos(actor_id,accion,peticion_id,revision_id,version_nueva)
    VALUES(actor,CASE WHEN origen IS NULL THEN 'CREAR_BORRADOR' ELSE 'COPIAR_REVISION' END,peticion,borrador,1);
    RETURN borrador;
END
$fn$;

-- Operaciones acotadas para demostrar edición y publicación. La API futura completará los demás comandos.
CREATE FUNCTION cms.guardar_seccion(revision bigint, esperada bigint, actor int, peticion uuid,
    tipo_seccion text, titulo_seccion text, posicion smallint, mostrar boolean, maximo smallint)
RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE seccion bigint;
BEGIN
    PERFORM cms.exigir_admin(actor);
    PERFORM cms.asegurar_borrador(revision,esperada);
    INSERT INTO cms.cms_secciones(revision_id,tipo,titulo,orden,visible,limite)
    VALUES(revision,tipo_seccion,titulo_seccion,posicion,mostrar,maximo)
    ON CONFLICT (revision_id,tipo) DO UPDATE SET titulo=excluded.titulo,orden=excluded.orden,
        visible=excluded.visible,limite=excluded.limite RETURNING id INTO seccion;
    PERFORM cms.registrar_edicion(revision,esperada,actor,peticion);
    RETURN seccion;
END
$fn$;

CREATE FUNCTION cms.guardar_banner(revision bigint, esperada bigint, actor int, peticion uuid,
    seccion bigint, banner bigint, campana bigint, escritorio bigint, movil bigint, titulo_banner text,
    subtitulo_banner text, rotulo_banner text, alt_desktop text, alt_mobile text, boton text, enlace text,
    posicion smallint, mostrar boolean, vigente_desde timestamptz, vigente_hasta timestamptz)
RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE recurso cms.cms_recursos%ROWTYPE;
        encontrados integer := 0;
BEGIN
    PERFORM cms.exigir_admin(actor);
    PERFORM cms.asegurar_borrador(revision,esperada);
    IF NOT EXISTS (SELECT FROM cms.cms_secciones WHERE id=seccion AND revision_id=revision
                   AND tipo IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO')) THEN
        RAISE EXCEPTION 'Sección incompatible' USING ERRCODE='23514';
    END IF;
    FOR recurso IN SELECT * FROM cms.cms_recursos WHERE id IN (escritorio,movil) ORDER BY id FOR SHARE LOOP
        IF recurso.estado<>'LISTO' OR recurso.proposito NOT IN ('BANNER','CAMPANA') THEN
            RAISE EXCEPTION 'Recurso editorial no disponible' USING ERRCODE='23514';
        END IF;
        encontrados := encontrados+1;
    END LOOP;
    IF escritorio IS NULL OR movil IS NULL OR encontrados<>(CASE WHEN escritorio=movil THEN 1 ELSE 2 END) THEN
        RAISE EXCEPTION 'Se requieren las dos variantes de recurso' USING ERRCODE='23514';
    END IF;
    IF banner IS NULL THEN
        INSERT INTO cms.cms_banners(seccion_id,campana_id,recurso_escritorio_id,recurso_movil_id,titulo,subtitulo,
            rotulo,alt_escritorio,alt_movil,texto_boton,destino,orden,habilitado,inicio,fin)
        VALUES(seccion,campana,escritorio,movil,titulo_banner,subtitulo_banner,rotulo_banner,alt_desktop,alt_mobile,
            boton,enlace,posicion,mostrar,vigente_desde,vigente_hasta)
        RETURNING id INTO banner;
    ELSE
        UPDATE cms.cms_banners SET campana_id=campana,recurso_escritorio_id=escritorio,recurso_movil_id=movil,
            titulo=titulo_banner,subtitulo=subtitulo_banner,rotulo=rotulo_banner,alt_escritorio=alt_desktop,
            alt_movil=alt_mobile,texto_boton=boton,destino=enlace,orden=posicion,habilitado=mostrar,
            inicio=vigente_desde,fin=vigente_hasta WHERE id=banner AND seccion_id=seccion;
        IF NOT FOUND THEN RAISE EXCEPTION 'Banner ajeno o inexistente' USING ERRCODE='22023'; END IF;
    END IF;
    PERFORM cms.registrar_edicion(revision,esperada,actor,peticion);
    RETURN banner;
END
$fn$;

CREATE FUNCTION cms.desvincular_banner(revision bigint, esperada bigint, actor int, peticion uuid, banner bigint)
RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
    PERFORM cms.exigir_admin(actor);
    PERFORM cms.asegurar_borrador(revision,esperada);
    DELETE FROM cms.cms_banners b USING cms.cms_secciones s
    WHERE b.id=banner AND b.seccion_id=s.id AND s.revision_id=revision;
    IF NOT FOUND THEN RAISE EXCEPTION 'Banner ajeno o inexistente' USING ERRCODE='22023'; END IF;
    RETURN cms.registrar_edicion(revision,esperada,actor,peticion);
END
$fn$;

CREATE FUNCTION cms.publicar(revision bigint, esperada bigint, version_portada bigint, actor int, peticion uuid)
RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE vigente cms.cms_portadas%ROWTYPE;
DECLARE nueva bigint;
BEGIN
    PERFORM cms.exigir_admin(actor);
    SELECT * INTO STRICT vigente FROM cms.cms_portadas WHERE id=1 FOR UPDATE;
    PERFORM cms.asegurar_borrador(revision,esperada);
    IF vigente.version IS DISTINCT FROM version_portada OR vigente.revision_publica_id IS DISTINCT FROM
        (SELECT base_publica_id FROM cms.cms_revisiones WHERE id=revision) THEN
        RAISE EXCEPTION 'Base pública desactualizada' USING ERRCODE='40001';
    END IF;

    -- Orden común de bloqueo: portada → revisión → campañas → recursos.
    PERFORM c.id FROM cms.cms_campanas c WHERE c.id IN (
        SELECT b.campana_id FROM cms.cms_banners b JOIN cms.cms_secciones s ON s.id=b.seccion_id
        WHERE s.revision_id=revision
    ) ORDER BY c.id FOR SHARE;
    PERFORM r.id FROM cms.cms_recursos r WHERE r.id IN (
        SELECT logo_id FROM cms.cms_revisiones WHERE id=revision
        UNION ALL
        SELECT recurso_escritorio_id FROM cms.cms_banners b JOIN cms.cms_secciones s ON s.id=b.seccion_id WHERE s.revision_id=revision
        UNION ALL
        SELECT recurso_movil_id FROM cms.cms_banners b JOIN cms.cms_secciones s ON s.id=b.seccion_id WHERE s.revision_id=revision
    ) ORDER BY r.id FOR SHARE;

    IF EXISTS (SELECT FROM cms.cms_revisiones v JOIN cms.cms_recursos r ON r.id=v.logo_id
               WHERE v.id=revision AND (r.estado<>'LISTO' OR r.proposito<>'LOGO'))
       OR EXISTS (
        SELECT FROM cms.cms_secciones s JOIN cms.cms_banners b ON b.seccion_id=s.id
        JOIN cms.cms_recursos d ON d.id=b.recurso_escritorio_id JOIN cms.cms_recursos m ON m.id=b.recurso_movil_id
        WHERE s.revision_id=revision AND (d.estado<>'LISTO' OR m.estado<>'LISTO'
           OR d.proposito NOT IN ('BANNER','CAMPANA') OR m.proposito NOT IN ('BANNER','CAMPANA')
           OR s.tipo NOT IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO'))
       ) OR EXISTS (
        SELECT FROM cms.cms_secciones s JOIN cms.cms_banners b ON b.seccion_id=s.id
        WHERE s.revision_id=revision GROUP BY s.id,s.limite HAVING count(*)>s.limite
       ) OR EXISTS (
        SELECT FROM cms.cms_secciones s JOIN cms.cms_banners b ON b.seccion_id=s.id
        WHERE s.revision_id=revision AND b.habilitado AND b.destino IS NOT NULL AND b.destino<>'/catalogo'
          AND NOT EXISTS (SELECT FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
                          WHERE e.nombre='ACTIVO' AND p.id_producto::text=split_part(b.destino,'/',3))
       ) OR NOT EXISTS (
        SELECT FROM cms.cms_secciones s JOIN cms.cms_banners b ON b.seccion_id=s.id
        WHERE s.revision_id=revision AND s.tipo='CARRUSEL' AND s.visible AND b.habilitado
            AND b.inicio IS NULL AND b.campana_id IS NULL AND (b.destino IS NULL OR b.destino='/catalogo')
       ) THEN
        RAISE EXCEPTION 'Portada incompleta o recursos no disponibles' USING ERRCODE='23514';
    END IF;
    UPDATE cms.cms_revisiones SET estado='SELLADA',sellado_por=actor,sellado_en=statement_timestamp(),
        actualizado_en=statement_timestamp(),version=version+1 WHERE id=revision RETURNING version INTO nueva;
    UPDATE cms.cms_portadas SET revision_publica_id=revision,version=version+1,actualizado_en=statement_timestamp()
    WHERE id=1;
    INSERT INTO cms.cms_eventos(actor_id,accion,peticion_id,revision_id,version_previa,version_nueva)
    VALUES(actor,'PUBLICAR',peticion,revision,esperada,nueva);
    RETURN nueva;
END
$fn$;

CREATE FUNCTION cms.proyectar(p_revision bigint, p_instante timestamptz, p_previa boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
    WITH secciones AS MATERIALIZED (
        SELECT * FROM cms.cms_secciones WHERE revision_id=p_revision AND (visible OR p_previa)
    ), precios AS MATERIALIZED (
        SELECT * FROM cms.resolver_precios(NULL,p_instante)
        WHERE EXISTS (SELECT FROM secciones WHERE tipo='OFERTAS')
    ), elementos AS MATERIALIZED (
        SELECT s.id AS seccion_id,b.orden::bigint AS orden,
            jsonb_build_object('id',b.id::text,'titulo',b.titulo,'subtitulo',b.subtitulo,'rotulo',b.rotulo,
                'altEscritorio',b.alt_escritorio,'altMovil',b.alt_movil,'textoBoton',b.texto_boton,'destino',b.destino,
                'escritorioId',b.recurso_escritorio_id::text,'movilId',b.recurso_movil_id::text) AS item
        FROM secciones s JOIN cms.cms_banners b ON b.seccion_id=s.id
        LEFT JOIN cms.cms_campanas c ON c.id=b.campana_id
        JOIN cms.cms_recursos d ON d.id=b.recurso_escritorio_id AND d.estado='LISTO'
        JOIN cms.cms_recursos m ON m.id=b.recurso_movil_id AND m.estado='LISTO'
        WHERE b.habilitado AND (b.inicio IS NULL OR (b.inicio<=p_instante AND p_instante<b.fin))
          AND (b.campana_id IS NULL OR (c.estado='HABILITADA' AND c.inicio<=p_instante AND p_instante<c.fin))
          AND (b.destino IS NULL OR b.destino='/catalogo' OR EXISTS (
              SELECT FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
              WHERE e.nombre='ACTIVO' AND p.id_producto::text=split_part(b.destino,'/',3)))
        UNION ALL
        SELECT s.id,cp.orden,jsonb_build_object('productoId',p.id_producto)
        FROM secciones s JOIN cms.cms_seccion_productos cp ON cp.seccion_id=s.id
        JOIN public.productos p ON p.id_producto=cp.producto_id JOIN public.estados_producto e USING(id_estado_producto)
        WHERE s.tipo='DESTACADOS' AND e.nombre='ACTIVO'
        UNION ALL
        SELECT s.id,cc.orden,jsonb_build_object('categoriaId',c.id_categoria,'nombre',c.nombre)
        FROM secciones s JOIN cms.cms_seccion_categorias cc ON cc.seccion_id=s.id
        JOIN public.categorias c ON c.id_categoria=cc.categoria_id WHERE s.tipo='CATEGORIAS'
        UNION ALL
        SELECT s.id,sm.orden,jsonb_build_object('marca',sm.marca_clave)
        FROM secciones s JOIN cms.cms_seccion_marcas sm ON sm.seccion_id=s.id
        WHERE s.tipo='MARCAS' AND EXISTS (
            SELECT FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
            WHERE e.nombre='ACTIVO' AND lower(btrim(p.marca))=sm.marca_clave)
        UNION ALL
        SELECT s.id,row_number() OVER (PARTITION BY s.id ORDER BY p.fecha_creacion DESC,p.id_producto DESC),
            jsonb_build_object('productoId',p.id_producto)
        FROM secciones s CROSS JOIN public.productos p JOIN public.estados_producto e USING(id_estado_producto)
        WHERE s.tipo='NUEVOS' AND e.nombre='ACTIVO'
        UNION ALL
        SELECT s.id,row_number() OVER (PARTITION BY s.id ORDER BY pr.precio_efectivo,p.id_producto),
            jsonb_build_object('productoId',p.id_producto,'precioBase',pr.precio_base::text,'precioEfectivo',pr.precio_efectivo::text)
        FROM secciones s CROSS JOIN precios pr JOIN public.productos p ON p.id_producto=pr.producto_id
        WHERE s.tipo='OFERTAS' AND pr.promocion_id IS NOT NULL AND p.stock>0
    ), bloques AS (
        SELECT s.id,s.orden,s.tipo,s.titulo,s.visible,
            coalesce(jsonb_agg(l.item ORDER BY l.orden) FILTER (WHERE l.item IS NOT NULL),'[]') AS items
        FROM secciones s LEFT JOIN LATERAL (
            SELECT e.orden,e.item FROM elementos e WHERE e.seccion_id=s.id ORDER BY e.orden LIMIT s.limite
        ) l ON true GROUP BY s.id,s.orden,s.tipo,s.titulo,s.visible
    )
    SELECT jsonb_build_object('revision',v.id::text,
        'identidad',jsonb_build_object('nombre',v.nombre_tienda,'logoId',v.logo_id::text,'footer',v.texto_footer,
            'email',v.email_contacto,'telefono',v.telefono_contacto,'enlaces',coalesce((
                SELECT jsonb_agg(jsonb_build_object('tipo',f.tipo,'etiqueta',f.etiqueta,
                      'descripcion',f.descripcion,'destino',f.destino) ORDER BY f.tipo,f.orden)
                FROM cms.cms_enlaces_footer f WHERE f.revision_id=v.id),'[]')),
        'secciones',coalesce((SELECT jsonb_agg(to_jsonb(b)-'id' ORDER BY b.orden) FROM bloques b
            WHERE p_previa OR jsonb_array_length(b.items)>0),'[]'))
    FROM cms.cms_revisiones v WHERE v.id=p_revision;
$fn$;

CREATE FUNCTION cms.inicio_publico() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $fn$
    SELECT cms.proyectar(revision_publica_id,statement_timestamp(),false) FROM cms.cms_portadas WHERE id=1;
$fn$;

CREATE FUNCTION cms.vista_previa(revision bigint, actor int, instante timestamptz DEFAULT statement_timestamp()) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $fn$
BEGIN
    PERFORM cms.exigir_admin(actor);
    RETURN cms.proyectar(revision,instante,true);
END
$fn$;

SELECT set_config('cms.install_app_role', :'app_role', true);

DO $role$
DECLARE app record;
BEGIN
    SELECT * INTO app FROM pg_catalog.pg_roles
    WHERE rolname=current_setting('cms.install_app_role');
    IF NOT FOUND OR app.rolname=current_user OR NOT app.rolcanlogin OR app.rolsuper
        OR app.rolcreatedb OR app.rolcreaterole OR app.rolbypassrls OR app.rolreplication
        OR EXISTS (SELECT FROM pg_catalog.pg_auth_members WHERE member=app.oid) THEN
        RAISE EXCEPTION 'Se requiere un rol de aplicación dedicado sin privilegios elevados';
    END IF;
END
$role$;

-- El runtime no obtiene SELECT/DML sobre tablas privadas, DDL ni USAGE de identidades.
REVOKE ALL ON ALL TABLES IN SCHEMA cms FROM PUBLIC, :"app_role";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA cms FROM PUBLIC, :"app_role";
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA cms FROM PUBLIC, :"app_role";
REVOKE ALL ON SCHEMA cms FROM PUBLIC, :"app_role";
-- Esta entrega instala el CMS cerrado. El acceso se habilitará con el servicio de medios.
REVOKE TEMPORARY ON DATABASE :"DBNAME" FROM PUBLIC, :"app_role";

CREATE FUNCTION cms.proteger_eventos() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
    RAISE EXCEPTION 'El historial de eventos es de solo anexado' USING ERRCODE='55000';
END
$fn$;
CREATE TRIGGER proteger_eventos BEFORE UPDATE OR DELETE OR TRUNCATE ON cms.cms_eventos
FOR EACH STATEMENT EXECUTE FUNCTION cms.proteger_eventos();
REVOKE ALL ON FUNCTION cms.proteger_eventos() FROM PUBLIC, :"app_role";
