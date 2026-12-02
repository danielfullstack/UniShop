DO $guard$
BEGIN
    IF current_database() NOT IN ('unishop_cms_nueva_test', 'unishop_cms_actualizacion_test')
       OR inet_server_addr() IS NOT NULL THEN
        RAISE EXCEPTION 'Candidato CMS: se requiere una base de verificación por socket local';
    END IF;
END
$guard$;

SET ROLE cms_test_owner;

DO $test$
BEGIN
    ASSERT current_setting('server_version_num')::int BETWEEN 160000 AND 169999;
    ASSERT (SELECT count(*) FROM pg_tables WHERE schemaname='public')=25;
    ASSERT (SELECT count(*) FROM pg_tables WHERE schemaname='cms')=14;
    ASSERT (SELECT count(*) FROM cms.cms_portadas)=1;
    ASSERT (SELECT revision_publica_id IS NULL FROM cms.cms_portadas);
    ASSERT NOT EXISTS (SELECT FROM cms.cms_promociones);
    ASSERT NOT EXISTS (SELECT FROM cms.cms_campanas);
    ASSERT NOT EXISTS (SELECT FROM cms.cms_recursos);
    ASSERT NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user);
END
$test$;

INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol,estado)
SELECT 'Administrador sintético','cms-admin@example.invalid','demo-cms-admin',id_rol,true
FROM public.roles WHERE nombre='ADMINISTRADOR'
UNION ALL
SELECT 'Cliente sintético','cms-cliente@example.invalid','demo-cms-cliente',id_rol,true
FROM public.roles WHERE nombre='CLIENTE'
UNION ALL
SELECT 'Administrador inactivo','cms-inactivo@example.invalid','demo-cms-inactivo',id_rol,false
FROM public.roles WHERE nombre='ADMINISTRADOR';

-- Metadatos simulados. Esta prueba no usa un Adaptador ni un servicio de almacenamiento.
INSERT INTO cms.cms_recursos(proposito,estado,clave_operacion,bucket,objeto,generacion,mime,bytes,ancho,alto,
    hash_entrada,hash_contenido,version_atestacion,creado_por)
SELECT 'BANNER','LISTO','175bfe90-5f89-498f-95e1-99aab56edd08','demo-cms.invalid',
    'cms/banners/175bfe90-5f89-498f-95e1-99aab56edd08',1,'image/webp',512,1000,450,
    repeat('a',64),repeat('b',64),1,id_usuario
FROM public.usuarios WHERE firebase_uid='demo-cms-admin';

DO $test$
DECLARE actor int; recurso bigint; producto int; cam_a bigint; cam_b bigint;
    primero bigint; segundo bigint; tercero bigint; fijo bigint; elegido bigint; actual numeric; cant int;
    desde timestamptz := '2026-12-01 10:00:00-05';
    hasta timestamptz := '2026-12-01 12:00:00-05';
BEGIN
    SELECT id_usuario INTO STRICT actor FROM public.usuarios WHERE firebase_uid='demo-cms-admin';
    SELECT id INTO STRICT recurso FROM cms.cms_recursos;
    BEGIN
        INSERT INTO cms.cms_recursos(proposito,clave_operacion,bucket,objeto,hash_entrada,creado_por)
        SELECT proposito,clave_operacion,bucket,objeto,hash_entrada,creado_por FROM cms.cms_recursos WHERE id=recurso;
        RAISE EXCEPTION 'Se aceptó una clave duplicada';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO cms.cms_seccion_productos VALUES(9999999,9999999,1);
        RAISE EXCEPTION 'Se aceptó referencia inexistente';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock)
    SELECT 1,id_estado_producto,'CMS-PRUEBA','Prueba sintética CMS',10.05,3
    FROM public.estados_producto WHERE nombre='ACTIVO' RETURNING id_producto INTO producto;
    INSERT INTO cms.cms_campanas(nombre,inicio,fin,estado,creado_por,actualizado_por)
    VALUES('A',desde,hasta,'HABILITADA',actor,actor) RETURNING id INTO cam_a;
    INSERT INTO cms.cms_campanas(nombre,inicio,fin,estado,creado_por,actualizado_por)
    VALUES('B',desde,hasta,'HABILITADA',actor,actor) RETURNING id INTO cam_b;
    INSERT INTO cms.cms_campana_productos VALUES(cam_a,producto,1),(cam_b,producto,1);
    INSERT INTO cms.cms_promociones(campana_id,nombre,tipo,porcentaje,prioridad,inicio,fin,estado,creado_por,actualizado_por)
    VALUES(cam_a,'Porcentaje A','PORCENTAJE',50,5,desde,hasta,'HABILITADA',actor,actor) RETURNING id INTO primero;
    INSERT INTO cms.cms_promociones(campana_id,nombre,tipo,porcentaje,prioridad,inicio,fin,estado,creado_por,actualizado_por)
    VALUES(cam_b,'Porcentaje B','PORCENTAJE',50,10,desde,hasta,'HABILITADA',actor,actor) RETURNING id INTO segundo;
    INSERT INTO cms.cms_promociones(campana_id,nombre,tipo,porcentaje,prioridad,inicio,fin,estado,creado_por,actualizado_por)
    VALUES(cam_b,'Porcentaje B duplicado','PORCENTAJE',50,10,desde,hasta,'HABILITADA',actor,actor) RETURNING id INTO tercero;
    INSERT INTO cms.cms_promociones(nombre,tipo,precio_fijo,prioridad,inicio,fin,estado,creado_por,actualizado_por)
    VALUES('Fijo','PRECIO_FIJO',4.99,0,desde,hasta,'HABILITADA',actor,actor) RETURNING id INTO fijo;
    INSERT INTO cms.cms_promocion_productos VALUES(primero,producto),(segundo,producto),(tercero,producto),(fijo,producto);
    SELECT precio_efectivo,promocion_id INTO actual,elegido FROM cms.resolver_precios(ARRAY[producto],desde);
    ASSERT actual=4.99 AND elegido=fijo;
    UPDATE cms.cms_promociones SET estado='DESACTIVADA' WHERE id=fijo;
    SELECT precio_efectivo,promocion_id INTO actual,elegido FROM cms.resolver_precios(ARRAY[producto],desde);
    ASSERT actual=5.03 AND elegido=segundo;
    UPDATE cms.cms_campanas SET estado='DESACTIVADA' WHERE id=cam_b;
    SELECT precio_efectivo,promocion_id INTO actual,elegido FROM cms.resolver_precios(ARRAY[producto],desde);
    ASSERT actual=5.03 AND elegido=primero;
    ASSERT (SELECT precio_efectivo FROM cms.resolver_precios(ARRAY[producto],desde-interval '1 microsecond'))=10.05;
    ASSERT (SELECT precio_efectivo FROM cms.resolver_precios(ARRAY[producto],hasta))=10.05;
    ASSERT (SELECT precio FROM public.productos WHERE id_producto=producto)=10.05;
    UPDATE cms.cms_promociones SET estado='HABILITADA',precio_fijo=21 WHERE id=fijo;
    ASSERT (SELECT precio_efectivo FROM cms.resolver_precios(ARRAY[producto],desde))=5.03;
    DELETE FROM cms.cms_campana_productos WHERE campana_id=cam_a AND producto_id=producto;
    ASSERT (SELECT precio_efectivo FROM cms.resolver_precios(ARRAY[producto],desde))=10.05;
    UPDATE public.productos SET precio=0.01 WHERE id_producto=producto;
    INSERT INTO cms.cms_campana_productos VALUES(cam_a,producto,1);
    UPDATE cms.cms_promociones SET porcentaje=99.99 WHERE id=primero;
    ASSERT (SELECT precio_efectivo FROM cms.resolver_precios(ARRAY[producto],desde))=0.01;
    UPDATE public.productos SET id_estado_producto=(SELECT id_estado_producto FROM public.estados_producto WHERE nombre='INACTIVO')
    WHERE id_producto=producto;
    SELECT count(*) INTO cant FROM cms.resolver_precios(ARRAY[producto],desde);
    ASSERT cant=0;
END
$test$;

SELECT id_usuario AS actor FROM public.usuarios WHERE firebase_uid='demo-cms-admin' \gset
SELECT id_usuario AS cliente FROM public.usuarios WHERE firebase_uid='demo-cms-cliente' \gset
SELECT id AS recurso FROM cms.cms_recursos \gset
SELECT set_config('cms_test.actor', :'actor', false),set_config('cms_test.cliente', :'cliente', false),
       set_config('cms_test.recurso', :'recurso', false);

SET ROLE cms_test_app;
DO $test$
DECLARE actor int:=current_setting('cms_test.actor')::int;
    cliente int:=current_setting('cms_test.cliente')::int;
    recurso bigint:=current_setting('cms_test.recurso')::bigint;
    borrador bigint; seccion bigint; banner bigint; copia bigint; sd bigint;
BEGIN
    ASSERT NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user);
    ASSERT NOT has_schema_privilege(current_user,'cms','CREATE');
    ASSERT NOT has_function_privilege(current_user,'cms.resolver_precios(integer[],timestamptz)','EXECUTE');
    BEGIN
        PERFORM cms.crear_borrador(cliente,gen_random_uuid());
        RAISE EXCEPTION 'Se permitió escribir a un cliente';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM cms.crear_borrador((SELECT id_usuario FROM public.usuarios WHERE firebase_uid='demo-cms-inactivo'),gen_random_uuid());
        RAISE EXCEPTION 'Se permitió escribir al administrador inactivo';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    borrador:=cms.crear_borrador(actor,gen_random_uuid());
    ASSERT cms.inicio_publico() IS NULL;
    BEGIN
        PERFORM cms.publicar(borrador,1,1,actor,gen_random_uuid());
        RAISE EXCEPTION 'Publicación incompleta aceptada';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    ASSERT cms.inicio_publico() IS NULL;
    seccion:=cms.guardar_seccion(borrador,1,actor,gen_random_uuid(),'CARRUSEL','Inicio',1::smallint,true,3::smallint);
    banner:=cms.guardar_banner(borrador,2,actor,gen_random_uuid(),seccion,NULL,NULL,recurso,recurso,'Prueba',
        NULL,NULL,'Imagen de escritorio','Imagen móvil','Ver','/catalogo',1::smallint,true,NULL,NULL);
    ASSERT cms.inicio_publico() IS NULL;
    ASSERT cms.vista_previa(borrador,actor)#>>'{secciones,0,items,0,titulo}'='Prueba';
    PERFORM cms.publicar(borrador,3,1,actor,gen_random_uuid());
    ASSERT cms.inicio_publico()->>'revision'=borrador::text;
    BEGIN
        UPDATE cms.cms_revisiones SET nombre_tienda='cambio' WHERE id=borrador;
        RAISE EXCEPTION 'DML directo en revisión sellada';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        UPDATE cms.cms_portadas SET revision_publica_id=NULL;
        RAISE EXCEPTION 'DML directo en puntero';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        UPDATE cms.cms_banners SET titulo='cambio' WHERE id=banner;
        RAISE EXCEPTION 'DML directo en banner sellado';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM cms.guardar_seccion(borrador,4,actor,gen_random_uuid(),'CARRUSEL','cambio',1::smallint,true,3::smallint);
        RAISE EXCEPTION 'Se editó una revisión sellada';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;
    BEGIN
        PERFORM cms.vista_previa(borrador,cliente);
        RAISE EXCEPTION 'Vista previa de cliente';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    copia:=cms.crear_borrador(actor,gen_random_uuid(),borrador);
    ASSERT copia<>borrador;
    ASSERT cms.inicio_publico()->>'revision'=borrador::text;
    ASSERT cms.vista_previa(copia,actor)#>>'{secciones,0,items,0,escritorioId}'=recurso::text;
    PERFORM cms.desvincular_banner(copia,1,actor,gen_random_uuid(),
        (cms.vista_previa(copia,actor)#>>'{secciones,0,items,0,id}')::bigint);
    ASSERT cms.inicio_publico()#>>'{secciones,0,items,0,escritorioId}'=recurso::text;
    BEGIN
        PERFORM cms.publicar(copia,2,2,actor,gen_random_uuid());
        RAISE EXCEPTION 'Publicación incompleta sobre portada activa';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    ASSERT cms.inicio_publico()->>'revision'=borrador::text;

    -- Dos borradores de la misma base para la carrera real en verificar.sh.
    FOR intento IN 1..2 LOOP
        copia:=cms.crear_borrador(actor,gen_random_uuid(),borrador);
        sd:=cms.guardar_seccion(copia,1,actor,gen_random_uuid(),'CARRUSEL','Concurrencia',1::smallint,true,3::smallint);
        PERFORM cms.guardar_seccion(copia,2,actor,gen_random_uuid(),'OFERTAS','Ofertas',2::smallint,true,4::smallint);
    END LOOP;
END
$test$;

RESET ROLE;
SET ROLE cms_test_owner;
DO $test$
BEGIN
    ASSERT (SELECT count(*) FROM cms.cms_eventos WHERE accion='PUBLICAR')=1;
    ASSERT (SELECT count(*) FROM cms.cms_recursos WHERE estado='LISTO')=1;
    BEGIN
        UPDATE cms.cms_eventos SET fecha=fecha;
        RAISE EXCEPTION 'El historial permitió UPDATE';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;
    BEGIN
        DELETE FROM cms.cms_eventos;
        RAISE EXCEPTION 'El historial permitió DELETE';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;
    BEGIN
        TRUNCATE cms.cms_eventos;
        RAISE EXCEPTION 'El historial permitió TRUNCATE';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;
    BEGIN
        UPDATE cms.cms_revisiones SET nombre_tienda='cambio' WHERE estado='SELLADA';
        RAISE EXCEPTION 'El trigger permitió cambiar una revisión sellada';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;
    BEGIN
        UPDATE cms.cms_banners SET titulo='cambio'
        WHERE seccion_id IN (SELECT s.id FROM cms.cms_secciones s JOIN cms.cms_revisiones v ON v.id=s.revision_id WHERE v.estado='SELLADA');
        RAISE EXCEPTION 'El trigger permitió cambiar contenido sellado';
    EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
    END;
    BEGIN
        UPDATE cms.cms_portadas SET revision_publica_id=(SELECT min(id) FROM cms.cms_revisiones WHERE estado='BORRADOR');
        RAISE EXCEPTION 'El trigger permitió apuntar a un borrador';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        DELETE FROM cms.cms_recursos;
        RAISE EXCEPTION 'Se eliminó recurso compartido';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
END
$test$;
RESET ROLE;
