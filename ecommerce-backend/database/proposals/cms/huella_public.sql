-- Ayuda de verificación. Solo crea objetos temporales en la sesión del operador.
SET LOCAL timezone = 'UTC';
SET LOCAL datestyle = 'ISO, YMD';
SET LOCAL search_path = pg_catalog;
CREATE TEMP TABLE unishop_huella_temporal(etapa text PRIMARY KEY, huella text NOT NULL) ON COMMIT DROP;

CREATE FUNCTION pg_temp.huella_public() RETURNS text LANGUAGE plpgsql
SET search_path=pg_catalog AS $fn$
DECLARE parte record; huellas jsonb := '{}'; huella text; estructura jsonb;
    omitir_010 boolean := coalesce(current_setting('unishop.huella_omitir_010',true),'')='true';
    fila_sql text;
BEGIN
    FOR parte IN SELECT c.relname AS nombre,c.relkind AS clase FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','S') ORDER BY c.relname
    LOOP
        IF parte.clase='r' THEN
            fila_sql := CASE WHEN omitir_010 AND parte.nombre='carrito'
                THEN '(to_jsonb(t)-''sincronizaciones'')' ELSE 'to_jsonb(t)' END;
            EXECUTE format('SELECT encode(sha256(convert_to(coalesce(string_agg(%s::text, E''\\n'' '
                'ORDER BY %s::text COLLATE "C"),''''),''UTF8'')),''hex'') FROM public.%I t',
                fila_sql,fila_sql,parte.nombre) INTO huella;
        ELSE
            EXECUTE format('SELECT concat(last_value,'':'',is_called) FROM public.%I',parte.nombre) INTO huella;
        END IF;
        huellas:=huellas||jsonb_build_object(parte.nombre,huella);
    END LOOP;
    SELECT jsonb_build_object(
      'relaciones', (SELECT jsonb_agg(jsonb_build_array(c.relname,c.relkind,pg_get_userbyid(c.relowner),
          c.relrowsecurity,c.relforcerowsecurity,c.reloptions,CASE WHEN c.relkind='v' THEN pg_get_viewdef(c.oid) END,
          (SELECT jsonb_agg(to_jsonb(s)-'seqrelid') FROM pg_sequence s WHERE s.seqrelid=c.oid),
          (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,
              a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
           FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
           WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
             AND NOT (omitir_010 AND c.relname='carrito' AND a.attname='sincronizaciones')))
          ORDER BY c.relname)
          FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','v','S')),
      'restricciones', (SELECT jsonb_agg(jsonb_build_array(c.relname,k.conname,pg_get_constraintdef(k.oid),
              k.convalidated,k.condeferrable,k.condeferred) ORDER BY c.relname,k.conname)
          FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND NOT (omitir_010 AND c.relname='carrito' AND k.conname='carrito_sincronizaciones_objeto')),
      'indices', (SELECT jsonb_agg(jsonb_build_array(i.relname,pg_get_indexdef(i.oid),x.indisvalid) ORDER BY i.relname)
          FROM pg_index x JOIN pg_class i ON i.oid=x.indexrelid JOIN pg_namespace n ON n.oid=i.relnamespace
          WHERE n.nspname='public'),
      'triggers', (SELECT jsonb_agg(jsonb_build_array(c.relname,t.tgname,pg_get_triggerdef(t.oid),t.tgenabled)
              ORDER BY c.relname,t.tgname)
          FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND NOT t.tgisinternal),
      'funciones', (SELECT jsonb_agg(jsonb_build_array(p.proname,pg_get_functiondef(p.oid),pg_get_userbyid(p.proowner))
              ORDER BY p.proname,pg_get_function_identity_arguments(p.oid))
          FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f')
    ) INTO estructura;
    RETURN encode(sha256(convert_to(jsonb_build_array(estructura,huellas)::text,'UTF8')),'hex');
END
$fn$;
