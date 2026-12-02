-- Registra filas y secuencias. Los cambios de funciones y ACL de 007 se verifican aparte.
CREATE FUNCTION pg_temp.huella_datos_cms() RETURNS text LANGUAGE plpgsql
SET search_path=pg_catalog AS $fn$
DECLARE parte record; huellas jsonb := '{}'; huella text;
BEGIN
    FOR parte IN SELECT c.relname, c.relkind FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='cms' AND c.relkind IN ('r','S') ORDER BY c.relname
    LOOP
        IF parte.relkind='r' THEN
            EXECUTE format('SELECT encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text, E''\\n'' '
                'ORDER BY to_jsonb(t)::text COLLATE "C"),''''),''UTF8'')),''hex'') FROM cms.%I t',
                parte.relname) INTO huella;
        ELSE
            EXECUTE format('SELECT concat(last_value,'':'',is_called) FROM cms.%I',parte.relname) INTO huella;
        END IF;
        huellas:=huellas||jsonb_build_object(parte.relname,huella);
    END LOOP;
    RETURN encode(sha256(convert_to(huellas::text,'UTF8')),'hex');
END
$fn$;
