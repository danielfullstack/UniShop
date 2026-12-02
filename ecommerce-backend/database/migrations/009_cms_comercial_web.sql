\set ON_ERROR_STOP on
SELECT set_config('cms.commercial_app', :'app_role',true),
       set_config('cms.commercial_editor', :'editor_role',true),
       set_config('cms.commercial_publisher', :'publisher_role',true);
DO $guard$
BEGIN
    IF nullif(current_setting('cms.commercial_app',true),'') IS NULL
       OR current_database() NOT IN ('unishop_dev','unishop_cms_nueva_test')
       OR inet_server_addr() IS NOT NULL
       OR (SELECT count(*) FROM pg_tables WHERE schemaname IN ('cms','public'))<>39
       OR to_regprocedure('cms.web_inicio(bigint)') IS NULL
       OR current_setting('cms.commercial_editor') IS DISTINCT FROM
            (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='cms.web_editor(int,text,jsonb)'::regprocedure)
       OR current_setting('cms.commercial_publisher') IS DISTINCT FROM
            (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='cms.web_inicio(bigint)'::regprocedure)
       OR (current_database()='unishop_dev' AND
           (current_user<>'postgres' OR current_setting('cms.commercial_app')<>'unishop_dev_app'
            OR current_setting('cms.commercial_editor')<>'unishop_dev_cms_web_exec'
            OR current_setting('cms.commercial_publisher')<>'unishop_dev_cms_publicador')) THEN
        RAISE EXCEPTION 'Destino o roles no autorizados para 009';
    END IF;
END
$guard$;

CREATE FUNCTION cms.web_configuracion(actor int, revision bigint, esperada bigint, dato jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE bloque jsonb; seccion bigint; v_tipo text; logo bigint;
BEGIN
    PERFORM cms.exigir_admin(actor);
    IF dato IS NOT NULL THEN
        PERFORM cms.asegurar_borrador(revision,esperada);
        IF jsonb_typeof(dato->'secciones') IS DISTINCT FROM 'array'
           OR jsonb_array_length(dato->'secciones')>8
           OR EXISTS (SELECT FROM jsonb_array_elements(dato->'secciones') s GROUP BY s->>'tipo' HAVING count(*)>1)
           OR NOT EXISTS (SELECT FROM jsonb_array_elements(dato->'secciones') s
                          WHERE s->>'tipo'='CARRUSEL' AND (s->>'visible')::boolean) THEN
            RAISE EXCEPTION 'Secciones no válidas' USING ERRCODE='22023';
        END IF;
        logo := (dato->>'logoId')::bigint;
        IF logo IS NOT NULL AND NOT EXISTS (
            SELECT FROM cms.cms_recursos WHERE id=logo AND proposito='LOGO' AND estado='LISTO') THEN
            RAISE EXCEPTION 'Logo no disponible' USING ERRCODE='23514';
        END IF;
        UPDATE cms.cms_revisiones SET nombre_tienda=dato->>'nombre',logo_id=logo,
            texto_footer=dato->>'footer',email_contacto=dato->>'email',telefono_contacto=dato->>'telefono'
            WHERE id=revision;
        -- Retener las secciones con banners para que ocultarlas no elimine sus recursos.
        UPDATE cms.cms_secciones SET visible=false,orden=(orden+1000)::smallint WHERE revision_id=revision;
        FOR bloque IN SELECT item||jsonb_build_object('orden',pos) FROM
            jsonb_array_elements(dato->'secciones') WITH ORDINALITY x(item,pos)
        LOOP
            v_tipo:=bloque->>'tipo';
            INSERT INTO cms.cms_secciones(revision_id,tipo,titulo,orden,visible,limite)
            VALUES(revision,v_tipo,bloque->>'titulo',(bloque->>'orden')::smallint,
                   (bloque->>'visible')::boolean,(bloque->>'limite')::smallint)
            ON CONFLICT (revision_id,tipo) DO UPDATE SET titulo=excluded.titulo,orden=excluded.orden,
                visible=excluded.visible,limite=excluded.limite RETURNING id INTO seccion;
            IF v_tipo='DESTACADOS' THEN
                DELETE FROM cms.cms_seccion_productos WHERE seccion_id=seccion;
                INSERT INTO cms.cms_seccion_productos
                    SELECT seccion,x::int,pos::smallint FROM jsonb_array_elements_text(bloque->'items')
                    WITH ORDINALITY i(x,pos);
            ELSIF v_tipo='CATEGORIAS' THEN
                DELETE FROM cms.cms_seccion_categorias WHERE seccion_id=seccion;
                INSERT INTO cms.cms_seccion_categorias
                    SELECT seccion,x::int,pos::smallint FROM jsonb_array_elements_text(bloque->'items')
                    WITH ORDINALITY i(x,pos);
            ELSIF v_tipo='MARCAS' THEN
                DELETE FROM cms.cms_seccion_marcas WHERE seccion_id=seccion;
                INSERT INTO cms.cms_seccion_marcas
                    SELECT seccion,lower(btrim(x)),pos::smallint FROM jsonb_array_elements_text(bloque->'items')
                    WITH ORDINALITY i(x,pos);
            END IF;
        END LOOP;
        WITH ordenadas AS (
            SELECT id, row_number() OVER (ORDER BY orden,id)::smallint AS fila
            FROM cms.cms_secciones WHERE revision_id=revision
        )
        UPDATE cms.cms_secciones s SET orden=o.fila FROM ordenadas o WHERE s.id=o.id;
        DELETE FROM cms.cms_enlaces_footer WHERE revision_id=revision;
        INSERT INTO cms.cms_enlaces_footer(revision_id,tipo,etiqueta,descripcion,destino,orden)
        SELECT revision,f->>'tipo',f->>'etiqueta',f->>'descripcion',f->>'destino',i::smallint
        FROM jsonb_array_elements(dato->'enlaces') WITH ORDINALITY x(f,i);
        PERFORM cms.registrar_edicion(revision,esperada,actor,gen_random_uuid());
    END IF;
    RETURN (SELECT jsonb_build_object('version',v.version::text,'nombre',v.nombre_tienda,'logoId',v.logo_id::text,
        'footer',v.texto_footer,'email',v.email_contacto,'telefono',v.telefono_contacto,
        'enlaces',(SELECT coalesce(jsonb_agg(jsonb_build_object('tipo',f.tipo,'etiqueta',f.etiqueta,
            'descripcion',f.descripcion,'destino',f.destino) ORDER BY f.orden),'[]')
            FROM cms.cms_enlaces_footer f WHERE f.revision_id=v.id),
        'secciones',(SELECT coalesce(jsonb_agg(jsonb_build_object('tipo',s.tipo,'titulo',s.titulo,
            'visible',s.visible,'limite',s.limite,'items',CASE s.tipo
                WHEN 'DESTACADOS' THEN (SELECT jsonb_agg(producto_id::text ORDER BY orden) FROM cms.cms_seccion_productos WHERE seccion_id=s.id)
                WHEN 'CATEGORIAS' THEN (SELECT jsonb_agg(categoria_id::text ORDER BY orden) FROM cms.cms_seccion_categorias WHERE seccion_id=s.id)
                WHEN 'MARCAS' THEN (SELECT jsonb_agg(marca_clave ORDER BY orden) FROM cms.cms_seccion_marcas WHERE seccion_id=s.id)
                ELSE '[]'::jsonb END) ORDER BY s.orden),'[]')
            FROM cms.cms_secciones s WHERE s.revision_id=v.id))
        FROM cms.cms_revisiones v WHERE v.id=revision AND v.estado='BORRADOR');
END
$fn$;

CREATE FUNCTION cms.web_comercio(actor int, clase text, clave bigint, esperada bigint, dato jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE nueva bigint; productos int[];
BEGIN
    PERFORM cms.exigir_admin(actor);
    IF dato IS NULL THEN
        RETURN jsonb_build_object(
          'campanas',(SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.id::bigint DESC),'[]') FROM (
              SELECT id::text,version::text,nombre,descripcion,inicio,fin,estado,
                ARRAY(SELECT producto_id FROM cms.cms_campana_productos WHERE campana_id=x.id ORDER BY orden) productos
              FROM cms.cms_campanas x ORDER BY x.id DESC LIMIT 100) c),
          'promociones',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id::bigint DESC),'[]') FROM (
              SELECT id::text,version::text,nombre,campana_id::text AS campana,tipo,porcentaje,precio_fijo,prioridad,inicio,fin,estado,
                ARRAY(SELECT producto_id FROM cms.cms_promocion_productos WHERE promocion_id=x.id ORDER BY producto_id) productos
              FROM cms.cms_promociones x ORDER BY x.id DESC LIMIT 100) p));
    END IF;
    productos := ARRAY(SELECT v::int FROM jsonb_array_elements_text(dato->'productos') x(v));
    IF cardinality(productos) NOT BETWEEN 1 AND 100 OR coalesce(dato->>'estado','') NOT IN ('BORRADOR','HABILITADA','DESACTIVADA')
       OR EXISTS(SELECT FROM unnest(productos) p GROUP BY p HAVING count(*)>1)
       OR (dato->>'estado'='HABILITADA' AND EXISTS (
          SELECT FROM unnest(productos) p(id) WHERE NOT EXISTS (
            SELECT FROM public.productos pr JOIN public.estados_producto e USING(id_estado_producto)
            WHERE pr.id_producto=p.id AND e.nombre='ACTIVO'))) THEN
        RAISE EXCEPTION 'Estado o selección de productos no válidos' USING ERRCODE='22023';
    END IF;
    IF clase='campanas' THEN
        IF clave IS NULL THEN
            INSERT INTO cms.cms_campanas(nombre,descripcion,inicio,fin,estado,creado_por,actualizado_por)
            VALUES(dato->>'nombre',dato->>'descripcion',(dato->>'inicio')::timestamptz,(dato->>'fin')::timestamptz,'BORRADOR',actor,actor) RETURNING id,version INTO clave,nueva;
        ELSE
            UPDATE cms.cms_campanas SET nombre=dato->>'nombre',descripcion=dato->>'descripcion',
                inicio=(dato->>'inicio')::timestamptz,fin=(dato->>'fin')::timestamptz,estado=dato->>'estado',
                actualizado_por=actor,actualizado_en=statement_timestamp(),version=version+1
            WHERE id=clave AND version=esperada AND cms_campanas.estado<>'ARCHIVADA' RETURNING version INTO nueva;
        END IF;
        IF nueva IS NULL THEN RAISE EXCEPTION 'Campaña desactualizada' USING ERRCODE='55000'; END IF;
        DELETE FROM cms.cms_campana_productos WHERE campana_id=clave;
        INSERT INTO cms.cms_campana_productos SELECT clave,p,orden::smallint FROM unnest(productos) WITH ORDINALITY x(p,orden);
        INSERT INTO cms.cms_eventos(actor_id,accion,peticion_id,campana_id,version_previa,version_nueva)
            VALUES(actor,'EDITAR_CAMPANA',gen_random_uuid(),clave,esperada,nueva);
    ELSIF clase='promociones' THEN
        IF clave IS NOT NULL AND dato->>'estado'='HABILITADA' AND (
            (dato->>'tipo'='PRECIO_FIJO' AND EXISTS(SELECT FROM public.productos p
                WHERE p.id_producto=ANY(productos) AND p.precio<=(dato->>'precio_fijo')::numeric))
            OR (dato->>'campana' IS NOT NULL AND
                (NOT EXISTS (SELECT FROM cms.cms_campanas c WHERE c.id=(dato->>'campana')::bigint
                   AND c.inicio<(dato->>'fin')::timestamptz AND c.fin>(dato->>'inicio')::timestamptz)
                 OR EXISTS(SELECT FROM unnest(productos) p(id) WHERE NOT EXISTS(
                    SELECT FROM cms.cms_campana_productos cp
                    WHERE cp.campana_id=(dato->>'campana')::bigint AND cp.producto_id=p.id))))) THEN
            RAISE EXCEPTION 'Precio fijo o campaña incompatible con los productos y fechas' USING ERRCODE='23514';
        END IF;
        IF clave IS NULL THEN
            INSERT INTO cms.cms_promociones(nombre,campana_id,tipo,porcentaje,precio_fijo,prioridad,inicio,fin,estado,creado_por,actualizado_por)
            VALUES(dato->>'nombre',(dato->>'campana')::bigint,dato->>'tipo',(dato->>'porcentaje')::numeric,
                (dato->>'precio_fijo')::numeric,(dato->>'prioridad')::smallint,(dato->>'inicio')::timestamptz,(dato->>'fin')::timestamptz,'BORRADOR',actor,actor)
            RETURNING id,version INTO clave,nueva;
        ELSE
            UPDATE cms.cms_promociones SET nombre=dato->>'nombre',campana_id=(dato->>'campana')::bigint,tipo=dato->>'tipo',
                porcentaje=(dato->>'porcentaje')::numeric,precio_fijo=(dato->>'precio_fijo')::numeric,
                prioridad=(dato->>'prioridad')::smallint,inicio=(dato->>'inicio')::timestamptz,
                fin=(dato->>'fin')::timestamptz,estado=dato->>'estado',
                actualizado_por=actor,actualizado_en=statement_timestamp(),version=version+1
            WHERE id=clave AND version=esperada AND cms_promociones.estado<>'ARCHIVADA' RETURNING version INTO nueva;
        END IF;
        IF nueva IS NULL THEN RAISE EXCEPTION 'Promoción desactualizada' USING ERRCODE='55000'; END IF;
        DELETE FROM cms.cms_promocion_productos WHERE promocion_id=clave;
        INSERT INTO cms.cms_promocion_productos SELECT clave,p FROM unnest(productos) x(p);
        INSERT INTO cms.cms_eventos(actor_id,accion,peticion_id,promocion_id,version_previa,version_nueva)
            VALUES(actor,'EDITAR_PROMOCION',gen_random_uuid(),clave,esperada,nueva);
    ELSE
        RAISE EXCEPTION 'Operación comercial no válida' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('id',clave::text,'version',nueva::text);
END
$fn$;

CREATE FUNCTION cms.web_precios(ids int[])
RETURNS TABLE(producto_id int,precio_base numeric,precio_efectivo numeric,promocion_id bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
    SELECT * FROM cms.resolver_precios(ids,statement_timestamp());
$fn$;

CREATE FUNCTION cms.web_portada(actor int DEFAULT NULL, revision bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
    IF actor IS NULL AND revision IS NULL THEN
        RETURN (SELECT CASE WHEN EXISTS(SELECT FROM cms.cms_secciones s WHERE s.revision_id=p.revision_publica_id
                 AND s.tipo IN ('CATEGORIAS','OFERTAS','DESTACADOS','MARCAS','NUEVOS')) THEN cms.inicio_publico() END FROM cms.cms_portadas p WHERE id=1);
    END IF;
    PERFORM cms.exigir_admin(actor);
    RETURN (SELECT cms.vista_previa(v.id,actor) FROM cms.cms_revisiones v WHERE v.id=revision AND v.estado='BORRADOR');
END
$fn$;

REVOKE ALL ON FUNCTION cms.web_configuracion(int,bigint,bigint,jsonb),cms.web_comercio(int,text,bigint,bigint,jsonb),
    cms.web_precios(int[]),cms.web_portada(int,bigint) FROM PUBLIC;
GRANT CREATE ON SCHEMA cms TO :"editor_role", :"publisher_role";
ALTER FUNCTION cms.web_configuracion(int,bigint,bigint,jsonb) OWNER TO :"editor_role";
ALTER FUNCTION cms.web_comercio(int,text,bigint,bigint,jsonb) OWNER TO :"editor_role";
ALTER FUNCTION cms.web_precios(int[]) OWNER TO :"publisher_role";
ALTER FUNCTION cms.web_portada(int,bigint) OWNER TO :"publisher_role";
REVOKE CREATE ON SCHEMA cms FROM :"editor_role", :"publisher_role";
GRANT UPDATE(nombre_tienda,logo_id,texto_footer,email_contacto,telefono_contacto) ON cms.cms_revisiones TO :"editor_role";
GRANT DELETE ON cms.cms_seccion_productos,cms.cms_seccion_categorias,cms.cms_seccion_marcas,cms.cms_enlaces_footer TO :"editor_role";
GRANT SELECT,INSERT ON cms.cms_campanas,cms.cms_promociones TO :"editor_role";
GRANT UPDATE(nombre,descripcion,inicio,fin,estado,version,actualizado_por,actualizado_en) ON cms.cms_campanas TO :"editor_role";
GRANT UPDATE(nombre,campana_id,tipo,porcentaje,precio_fijo,prioridad,inicio,fin,estado,version,actualizado_por,actualizado_en)
    ON cms.cms_promociones TO :"editor_role";
GRANT SELECT,INSERT,DELETE ON cms.cms_campana_productos,cms.cms_promocion_productos TO :"editor_role";
GRANT SELECT(id_producto,id_estado_producto,precio) ON public.productos TO :"editor_role";
GRANT SELECT(id_estado_producto,nombre) ON public.estados_producto TO :"editor_role";
GRANT USAGE ON SEQUENCE cms.cms_campanas_id_seq,cms.cms_promociones_id_seq TO :"editor_role";
GRANT EXECUTE ON FUNCTION cms.resolver_precios(int[],timestamptz),cms.proyectar(bigint,timestamptz,boolean),
    cms.inicio_publico(),cms.vista_previa(bigint,int,timestamptz) TO :"publisher_role";
GRANT SELECT ON cms.cms_promociones,cms.cms_promocion_productos,cms.cms_campana_productos,
    cms.cms_seccion_productos,cms.cms_seccion_categorias,cms.cms_seccion_marcas,cms.cms_enlaces_footer TO :"publisher_role";
GRANT SELECT(id_producto,id_estado_producto,precio,stock,fecha_creacion,marca) ON public.productos TO :"publisher_role";
GRANT SELECT(id_categoria,nombre) ON public.categorias TO :"publisher_role";
GRANT EXECUTE ON FUNCTION cms.web_configuracion(int,bigint,bigint,jsonb),cms.web_comercio(int,text,bigint,bigint,jsonb),
    cms.web_precios(int[]),cms.web_portada(int,bigint) TO :"app_role";

CREATE OR REPLACE FUNCTION cms.web_recurso(actor int, accion text, dato jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $sql$
DECLARE
    r cms.cms_recursos%ROWTYPE;
    uso text := coalesce(dato->>'proposito','BANNER');
    clave uuid := (dato->>'clave')::uuid;
BEGIN
    PERFORM cms.exigir_admin(actor);
    IF uso NOT IN ('BANNER','LOGO') THEN RAISE EXCEPTION 'Propósito inválido' USING ERRCODE='22023'; END IF;
    IF accion='listar' THEN
        RETURN (SELECT coalesce(jsonb_agg(to_jsonb(x)||jsonb_build_object('id',x.id::text) ORDER BY x.id DESC),'[]') FROM (
            SELECT id,estado,mime,ancho,alto,creado_en FROM cms.cms_recursos
            WHERE proposito=uso AND estado IN ('RESERVADO','LISTO') ORDER BY id DESC LIMIT 100
        ) x);
    END IF;
    IF accion='reservar' THEN
        INSERT INTO cms.cms_recursos(proposito,clave_operacion,bucket,objeto,hash_entrada,creado_por)
        VALUES(uso,clave,dato->>'bucket',(CASE uso WHEN 'LOGO' THEN 'cms/logos/' ELSE 'cms/banners/' END)||clave::text,dato->>'hash',actor)
        ON CONFLICT (clave_operacion) DO NOTHING;
        SELECT * INTO r FROM cms.cms_recursos WHERE clave_operacion=clave;
        IF r.creado_por<>actor OR r.hash_entrada IS DISTINCT FROM dato->>'hash'
            OR r.bucket IS DISTINCT FROM dato->>'bucket' OR r.proposito<>uso
            OR r.estado NOT IN ('RESERVADO','LISTO') THEN
            RAISE EXCEPTION 'Clave de carga en conflicto' USING ERRCODE='55000';
        END IF;
    ELSIF accion IN ('ver','confirmar') THEN
        IF coalesce(dato->>'id','') !~ '^[1-9][0-9]{0,18}$'
           OR (accion='confirmar' AND coalesce(dato->>'generacion','') !~ '^[1-9][0-9]{0,19}$') THEN
            RAISE EXCEPTION 'Identidad de recurso inválida' USING ERRCODE='22023';
        END IF;
        SELECT * INTO r FROM cms.cms_recursos WHERE id=(dato->>'id')::bigint AND proposito=uso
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

CREATE FUNCTION cms.web_logo(recurso bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
    SELECT to_jsonb(r)||jsonb_build_object('generacion',r.generacion::text)
    FROM cms.cms_portadas p JOIN cms.cms_revisiones v ON v.id=p.revision_publica_id AND v.estado='SELLADA'
    JOIN cms.cms_recursos r ON r.id=v.logo_id AND r.id=recurso AND r.estado='LISTO' AND r.proposito='LOGO';
$fn$;
REVOKE ALL ON FUNCTION cms.web_logo(bigint) FROM PUBLIC;
GRANT CREATE ON SCHEMA cms TO :"publisher_role";
ALTER FUNCTION cms.web_logo(bigint) OWNER TO :"publisher_role";
REVOKE CREATE ON SCHEMA cms FROM :"publisher_role";
GRANT EXECUTE ON FUNCTION cms.web_logo(bigint) TO :"app_role";

DO $permissions$
DECLARE app text:=current_setting('cms.commercial_app');
        editor text:=current_setting('cms.commercial_editor');
        publisher text:=current_setting('cms.commercial_publisher');
BEGIN
    IF has_schema_privilege(app,'cms','CREATE') OR has_schema_privilege(editor,'cms','CREATE')
       OR has_schema_privilege(publisher,'cms','CREATE')
       OR pg_has_role(app,editor,'MEMBER') OR pg_has_role(app,publisher,'MEMBER')
       OR has_function_privilege(app,'cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE')
       OR has_function_privilege(app,'cms.resolver_precios(int[],timestamptz)','EXECUTE')
       OR has_column_privilege(editor,'cms.cms_portadas','revision_publica_id','UPDATE')
       OR has_table_privilege(editor,'cms.cms_eventos','UPDATE,DELETE,TRUNCATE')
       OR EXISTS (SELECT FROM pg_class WHERE relnamespace='cms'::regnamespace AND relkind='r'
                  AND (has_table_privilege(app,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
                    OR has_any_column_privilege(app,oid,'SELECT,INSERT,UPDATE')))
       OR EXISTS (SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) x
                  WHERE p.pronamespace='cms'::regnamespace AND p.proname IN
                  ('web_logo','web_precios','web_portada','web_configuracion','web_comercio') AND x.grantee=0)
       OR (SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','cms'))<>39 THEN
        RAISE EXCEPTION 'Privilegios inesperados en 009';
    END IF;
END
$permissions$;
