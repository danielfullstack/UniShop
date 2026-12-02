#!/usr/bin/env bash
# Restaura únicamente en un clúster descartable sin TCP. No lee configuración del backend.
set -euo pipefail
umask 077
backup=${1:?Indica el archivo custom de respaldo}
case "${2:-}" in
    '') expected_cms=0 ;;
    --cms|--pre008|--pre009|--pre010) expected_cms=14 ;;
    *) echo 'Opción de verificación desconocida' >&2; exit 1 ;;
esac
[[ -f "$backup" && ! -L "$backup" && "$(stat -c '%a' -- "$backup")" == 600 ]]
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
bin=${PG16_BIN:-/usr/lib/postgresql/16/bin}
scratch=$(mktemp -d /tmp/unishop-cms-restore.XXXXXXXX)
trap '"$bin/pg_ctl" -D "$scratch/data" -w stop -m fast >/dev/null 2>&1 || true; rm -rf -- "$scratch"' EXIT
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS PGAPPNAME DATABASE_URL
before=$(sha256sum -- "$backup")
"$bin/pg_restore" --list "$backup" > "$scratch/toc"
rg -q '^;.*dbname: unishop_dev$' "$scratch/toc"
test "$(rg -c '^\d+; .* TABLE public ' "$scratch/toc")" = 25
"$bin/initdb" -D "$scratch/data" -U postgres -A trust --encoding=UTF8 --no-locale >/dev/null
"$bin/pg_ctl" -D "$scratch/data" -l "$scratch/postgres.log" -o "-c listen_addresses='' -k $scratch -p 55465" -w start >/dev/null
conn=(-h "$scratch" -p 55465 -U postgres)
"$bin/psql" -Xqw "${conn[@]}" -v ON_ERROR_STOP=1 -d postgres <<'SQL'
CREATE ROLE unishop_dev_app LOGIN;
CREATE ROLE unishop_dev_cms_web_exec NOLOGIN NOINHERIT;
CREATE ROLE unishop_dev_cms_publicador NOLOGIN NOINHERIT;
CREATE ROLE unishop_app LOGIN;
CREATE ROLE daniel LOGIN CREATEDB;
CREATE DATABASE cms_respaldo_test TEMPLATE template0;
SQL
"$bin/pg_restore" "${conn[@]}" -d cms_respaldo_test --exit-on-error --single-transaction "$backup"
{
    printf 'BEGIN;\n'
    cat "$root/huella_public.sql" "$root/huella_datos_cms.sql"
    cat <<'SQL'
SELECT set_config('unishop.backup_expected_cms', :'expected_cms', true),
       set_config('unishop.backup_stage', :'stage', true);
DO $check$
DECLARE esperado int := current_setting('unishop.backup_expected_cms')::int;
    pre010 boolean := current_setting('unishop.backup_stage')='--pre010';
    con_publicacion boolean := current_setting('unishop.backup_stage') IN ('--pre009','--pre010');
    con_editor boolean := current_setting('unishop.backup_stage') IN ('--pre008','--pre009','--pre010');
BEGIN
    IF current_database()<>'cms_respaldo_test' OR inet_server_addr() IS NOT NULL
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>esperado
       OR (esperado=0 AND to_regnamespace('cms') IS NOT NULL)
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>25
       OR (SELECT count(*) FROM pg_views WHERE schemaname='public')<>10
       OR (SELECT count(*) FROM pg_sequences WHERE schemaname='public')<>25 THEN
        RAISE EXCEPTION 'Estructura restaurada inesperada';
    END IF;
    IF esperado=14 THEN
        IF (SELECT count(*) FROM cms.cms_portadas)<>1
           OR NOT EXISTS (SELECT FROM cms.cms_portadas WHERE id=1 AND (con_publicacion OR revision_publica_id IS NULL))
           OR EXISTS (SELECT FROM pg_constraint WHERE connamespace='cms'::regnamespace AND NOT convalidated)
           OR has_schema_privilege('unishop_dev_app','cms','USAGE') IS DISTINCT FROM con_editor
           OR (to_regprocedure('cms.web_editor(integer,text,jsonb)') IS NOT NULL) IS DISTINCT FROM con_editor
           OR (to_regprocedure('cms.web_inicio(bigint)') IS NOT NULL) IS DISTINCT FROM con_publicacion
           OR (to_regprocedure('cms.web_comercio(integer,text,bigint,bigint,jsonb)') IS NOT NULL) IS DISTINCT FROM pre010
           OR EXISTS (SELECT FROM pg_attribute WHERE attrelid='public.carrito'::regclass
               AND attname='sincronizaciones' AND NOT attisdropped) THEN
            RAISE EXCEPTION 'El respaldo no corresponde a la etapa CMS esperada';
        END IF;
    END IF;
END
$check$;
SQL
    cat "$root/conteos.sql"
    cat <<'SQL'
SELECT 'HUELLA_PUBLIC', pg_temp.huella_public();
SELECT 'HUELLA_DATOS_CMS', pg_temp.huella_datos_cms() WHERE :'expected_cms' = '14';
SELECT 'PRODUCTO_25',e.nombre,p.stock,
    (SELECT array_agg(i.id_imagen ORDER BY i.orden) FROM public.imagenes_producto i WHERE i.id_producto=p.id_producto)
FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
WHERE p.id_producto=25 AND p.sku='UNISHOP-ORIG-001';
ROLLBACK;
SQL
} | "$bin/psql" -XqwAt "${conn[@]}" -v ON_ERROR_STOP=1 -v expected_cms="$expected_cms" -v stage="${2:-}" -d cms_respaldo_test
test "$before" = "$(sha256sum -- "$backup")"
printf 'RESPALDO_BYTES|%s\n' "$(stat -c '%s' -- "$backup")"
printf 'RESPALDO_SHA256|%s\n' "${before%% *}"
