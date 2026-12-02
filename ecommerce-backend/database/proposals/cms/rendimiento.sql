DO $guard$
BEGIN
    IF current_database() NOT IN ('unishop_cms_nueva_test', 'unishop_cms_actualizacion_test')
       OR inet_server_addr() IS NOT NULL THEN
        RAISE EXCEPTION 'Candidato CMS: se requiere una base de verificación por socket local';
    END IF;
END
$guard$;

\timing on
-- Datos sintéticos exclusivos de un clúster descartable.
INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock)
SELECT 1,(SELECT id_estado_producto FROM public.estados_producto WHERE nombre='ACTIVO'),
       'CMS-BENCH-'||n,'Producto sintético '||n,(20+n%90)::numeric,10
FROM generate_series(1,5000) n;

INSERT INTO cms.cms_promociones(nombre,tipo,porcentaje,prioridad,inicio,fin,estado,creado_por,actualizado_por)
SELECT 'Regla sintética '||n,'PORCENTAJE',5+n%35,n%10,statement_timestamp()-interval '1 hour',
       statement_timestamp()+interval '1 hour','HABILITADA',u.id_usuario,u.id_usuario
FROM generate_series(1,80) n CROSS JOIN public.usuarios u WHERE u.firebase_uid='demo-cms-admin';

INSERT INTO cms.cms_promocion_productos(promocion_id,producto_id)
SELECT m.id,p.id_producto FROM cms.cms_promociones m CROSS JOIN public.productos p
WHERE m.nombre LIKE 'Regla sintética %' AND p.sku LIKE 'CMS-BENCH-%'
    AND (p.id_producto+m.id)%20=0;

ANALYZE public.productos;
ANALYZE public.estados_producto;
ANALYZE cms.cms_campanas;
ANALYZE cms.cms_campana_productos;
ANALYZE cms.cms_promociones;
ANALYZE cms.cms_promocion_productos;
SELECT (SELECT count(*) FROM public.productos WHERE sku LIKE 'CMS-BENCH-%') productos_sinteticos,
       (SELECT count(*) FROM cms.cms_promocion_productos) participantes;

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT count(*),sum(precio_efectivo) FROM cms.resolver_precios(NULL,statement_timestamp());

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT count(*),sum(precio_efectivo) FROM cms.resolver_precios(
    ARRAY(SELECT id_producto FROM public.productos WHERE sku LIKE 'CMS-BENCH-%' ORDER BY id_producto LIMIT 24),
    statement_timestamp());

EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT jsonb_array_length(cms.proyectar(revision_publica_id,statement_timestamp(),false)->'secciones')
FROM cms.cms_portadas WHERE id=1;

-- El plan externo de la función no expande su cuerpo al fijar search_path.
-- Se prepara la misma consulta de la función para medir también las operaciones internas.
SELECT 'PREPARE cms_plan(bigint,timestamptz,boolean) AS ' ||
       replace(replace(replace(prosrc,'p_revision','$1'),'p_instante','$2'),'p_previa','$3')
FROM pg_proc WHERE oid='cms.proyectar(bigint,timestamptz,boolean)'::regprocedure
\gexec
SELECT revision_publica_id AS revision_bench,statement_timestamp() AS instante_bench
FROM cms.cms_portadas WHERE id=1 \gset
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) EXECUTE cms_plan(:revision_bench,:'instante_bench',false);
DEALLOCATE cms_plan;

SELECT count(*) revisiones_antes FROM cms.cms_revisiones;
SELECT count(*) eventos_antes FROM cms.cms_eventos;
SELECT relname,pg_total_relation_size(oid) bytes_totales
FROM pg_class WHERE relnamespace='cms'::regnamespace
AND relname IN ('cms_revisiones','cms_eventos','cms_secciones','cms_banners') ORDER BY relname;
SELECT count(cms.crear_borrador(u.id_usuario,gen_random_uuid())) AS copias
FROM generate_series(1,100) serie CROSS JOIN public.usuarios u WHERE u.firebase_uid='demo-cms-admin';

SELECT relname,pg_total_relation_size(oid) bytes_totales
FROM pg_class WHERE relnamespace='cms'::regnamespace
AND relname IN ('cms_revisiones','cms_eventos','cms_secciones','cms_banners') ORDER BY relname;
SELECT count(*) revisiones_despues FROM cms.cms_revisiones;
SELECT count(*) eventos_despues FROM cms.cms_eventos;
