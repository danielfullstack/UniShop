#!/usr/bin/env bash
# Usa exclusivamente un clúster efímero sin TCP. No toma la configuración del backend.
set -euo pipefail
umask 077
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
bin=${PG16_BIN:-/usr/lib/postgresql/16/bin}
scratch=$(mktemp -d /tmp/unishop-cms.XXXXXXXX)
port=55464
nueva=unishop_cms_nueva_test
actual=unishop_cms_actualizacion_test
cleanup() {
    "$bin/pg_ctl" -D "$scratch/data" -w stop -m fast >/dev/null 2>&1 || true
    rm -rf -- "$scratch"
}
trap cleanup EXIT
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS PGAPPNAME DATABASE_URL
"$bin/initdb" -D "$scratch/data" -U cms_test_super -A trust --encoding=UTF8 --no-locale > /dev/null
"$bin/pg_ctl" -D "$scratch/data" -l "$scratch/postgres.log" -o "-c listen_addresses='' -k $scratch -p $port" -w start > /dev/null
psql_test() { "$bin/psql" -X -w -v ON_ERROR_STOP=1 -h "$scratch" -p "$port" "$@"; }
owner() { psql_test -U cms_test_owner "$@"; }
app() { psql_test -U cms_test_app "$@"; }
cms_files=(-f migrations/004_cms_editorial.sql -f migrations/005_cms_comercial.sql -f migrations/006_cms_operaciones_permisos.sql)
psql_test -U cms_test_super -d postgres -q <<SQL
CREATE ROLE cms_test_owner LOGIN;
CREATE ROLE cms_test_app LOGIN;
CREATE DATABASE $nueva OWNER cms_test_owner TEMPLATE template0;
CREATE DATABASE $actual OWNER cms_test_owner TEMPLATE template0;
CREATE DATABASE unishop_cms_base_test OWNER cms_test_owner TEMPLATE template0;
GRANT cms_test_app TO cms_test_super;
SQL

base_files=(-f migrations/001_initial_schema.sql -f migrations/002_fix_search_path.sql -f seeds/001_catalogos.sql)
owner -d "$nueva" -q -1 -v app_role=cms_test_app -v cms_target="$nueva" "${base_files[@]}" -f permissions/001_app_permissions.sql "${cms_files[@]}" > /dev/null
owner -d unishop_cms_base_test -q -1 -v app_role=cms_test_app "${base_files[@]}" -f permissions/001_app_permissions.sql > /dev/null
owner -d unishop_cms_base_test -q <<'SQL'
INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock)
VALUES(1,2,'CMS-TEST-SENTINEL','Producto de respaldo sintético',120.00,5);
SQL
"$bin/pg_dump" -h "$scratch" -p "$port" -U cms_test_owner -Fc -f "$scratch/base.backup" unishop_cms_base_test
"$bin/pg_restore" -h "$scratch" -p "$port" -U cms_test_owner -d "$actual" --no-owner --exit-on-error --single-transaction "$scratch/base.backup"
if owner -d "$actual" -q -1 -v app_role=cms_test_app -v cms_target="$actual" "${cms_files[@]}" -c 'SELECT 1/0' > "$scratch/rollback.log" 2>&1; then
    echo 'Falló la prueba de rollback' >&2; exit 1
fi
rg -q 'division by zero' "$scratch/rollback.log"
test "$(owner -d "$actual" -Atc "SELECT to_regnamespace('cms') IS NULL")" = t
test "$(owner -d "$actual" -Atc "SELECT count(*) FROM public.productos WHERE sku='CMS-TEST-SENTINEL' AND precio=120 AND stock=5")" = 1
owner -d "$actual" -q -1 -v app_role=cms_test_app -v cms_target="$actual" "${cms_files[@]}" > /dev/null
test "$(owner -d "$actual" -Atc "SELECT count(*) FROM public.productos WHERE sku='CMS-TEST-SENTINEL' AND precio=120 AND stock=5")" = 1
schema_dump() {
    "$bin/pg_dump" -h "$scratch" -p "$port" -U cms_test_owner --schema-only -n public "$1" |
        sed '/^\\restrict /d; /^\\unrestrict /d'
}
schema_dump unishop_cms_base_test > "$scratch/base.schema"
schema_dump "$nueva" > "$scratch/nueva.schema"
schema_dump "$actual" > "$scratch/actual.schema"
cmp "$scratch/base.schema" "$scratch/nueva.schema"
cmp "$scratch/base.schema" "$scratch/actual.schema"
echo 'PASÓ instalación nueva, restauración, rollback y definición original idéntica'

for db in "$nueva" "$actual"; do
    owner -d "$db" -q -1 -f proposals/cms/habilitar_solo_pruebas.sql
    # Superusuario solo para SET ROLE en las aserciones. Operaciones ejecutadas con current_user propietario o aplicación.
    psql_test -U cms_test_super -d "$db" -q -f proposals/cms/verificar.sql
    echo "PASÓ integridad, precios, historial y permisos en $db"
done

# Dos sesiones conectadas como aplicación. Ambas intentan publicar desde la misma base.
read -r actor first second < <(owner -d "$nueva" -At -F ' ' -c "
SELECT min(creado_por),min(id),max(id) FROM cms.cms_revisiones WHERE estado='BORRADOR' AND version=3")
app -d "$nueva" -q -c "BEGIN; SELECT cms.publicar($first,3,2,$actor,gen_random_uuid()); SELECT pg_sleep(2); COMMIT" > "$scratch/first.log" &
winner=$!
ready=0
for _ in {1..40}; do
    if psql_test -U cms_test_super -d "$nueva" -Atc "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE usename='cms_test_app' AND wait_event='PgSleep')" | rg -qx t; then
        ready=1; break
    fi
    sleep .04
done
test "$ready" = 1
(
    if app -d "$nueva" -q -c "SELECT cms.guardar_seccion($first,3,$actor,gen_random_uuid(),
        'CARRUSEL','Escritura concurrente',1::smallint,true,3::smallint)" > "$scratch/edited.log" 2>&1; then
        echo 'Fallo: se editó la revisión durante el sellado' >&2; exit 1
    fi
    rg -q 'Borrador ausente, sellado o desactualizado' "$scratch/edited.log"
) &
editor=$!
if app -d "$nueva" -q -c "SELECT cms.publicar($second,3,2,$actor,gen_random_uuid())" > "$scratch/second.log" 2>&1; then
    echo 'Fallo: dos publicaciones con la misma base' >&2; exit 1
fi
wait "$winner"
wait "$editor"
rg -q 'Base pública desactualizada' "$scratch/second.log"
test "$(owner -d "$nueva" -Atc "SELECT revision_publica_id=$first AND version=3 FROM cms.cms_portadas")" = t
test "$(owner -d "$nueva" -Atc "SELECT estado='BORRADOR' AND version=3 FROM cms.cms_revisiones WHERE id=$second")" = t
echo 'PASÓ concurrencia entre publicadores y edición durante el sellado'

owner -d "$nueva" -q -f proposals/cms/rendimiento.sql
