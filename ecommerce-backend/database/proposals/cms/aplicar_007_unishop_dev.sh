#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.."
test "$(git branch --show-current)" = desarrollo/unishop-v2
test "$(git rev-parse HEAD)" = fbeeffdde2c26bfa10548e2590d3d77ffbe75169
test "$(git rev-parse --short=7 main)" = 35e60d7
node --env-file=.env --input-type=module -e '
import { readConfig } from "./src/config/env.js";
const { db, cmsEnabled } = readConfig();
if (process.versions.node.split(".")[0] !== "22" || cmsEnabled ||
    db.host !== "127.0.0.1" || db.port !== 5432 ||
    db.database !== "unishop_dev" || db.user !== "unishop_dev_app") {
    console.error("Configuración local inesperada para 007");
    process.exit(1);
}
'
bin=/usr/lib/postgresql/16/bin
conn=(-w -h /var/run/postgresql -p 5432 -U postgres -d unishop_dev)
cms=database/proposals/cms
migration=database/migrations/007_contenido_web_permisos.sql
core=database/migrations/lib/007_contenido_web_core.sql
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
sudo -v
backup=$(mktemp "$HOME/UniShop_Backup/unishop_dev-pre007.XXXXXXXX.backup")
sudo -u postgres "$bin/pg_dump" "${conn[@]}" -Fc > "$backup"
printf 'RESPALDO|%s\n' "$backup"
restored=$(bash "$cms/verificar_respaldo.sh" "$backup" --cms)
printf '%s\n' "$restored"
public_hash=$(awk -F '|' '$1=="HUELLA_PUBLIC"{print $2}' <<< "$restored")
cms_hash=$(awk -F '|' '$1=="HUELLA_DATOS_CMS"{print $2}' <<< "$restored")
[[ "$public_hash" =~ ^[a-f0-9]{64}$ && "$cms_hash" =~ ^[a-f0-9]{64}$ ]]
grep -Fxq 'PRODUCTO_25|ACTIVO|5|{2,1,3}' <<< "$restored"

input=$(mktemp /tmp/unishop-cms-007.XXXXXXXX)
trap 'rm -- "$input"' EXIT
test "$(tail -n 1 "$migration")" = '\ir lib/007_contenido_web_core.sql'
{
    printf "BEGIN;\nSET LOCAL lock_timeout='5s';\n"
    cat "$cms/huella_public.sql" "$cms/huella_datos_cms.sql"
    cat <<'SQL'
SELECT format('LOCK TABLE %I.%I IN SHARE MODE', schemaname,tablename)
FROM pg_tables WHERE schemaname IN ('public','cms')
ORDER BY schemaname,tablename
\gexec
SELECT set_config('cms.expected_public', :'expected_public', true),
       set_config('cms.expected_data', :'expected_data', true);
CREATE FUNCTION pg_temp.validar_huella_007() RETURNS void LANGUAGE plpgsql
SET search_path=pg_catalog AS $guard$
BEGIN
    IF pg_temp.huella_public() IS DISTINCT FROM current_setting('cms.expected_public')
       OR pg_temp.huella_datos_cms() IS DISTINCT FROM current_setting('cms.expected_data')
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>25
       OR (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>14 THEN
        RAISE EXCEPTION 'La estructura o los datos difieren del respaldo restaurado';
    END IF;
END
$guard$;
SELECT pg_temp.validar_huella_007();
SQL
    head -n -1 "$migration"
    cat "$core"
    printf '\nSELECT pg_temp.validar_huella_007();\n'
    cat "$cms/conteos.sql"
    printf '\nCOMMIT;\n'
} > "$input"
sudo -u postgres "$bin/psql" -X "${conn[@]}" -v ON_ERROR_STOP=1 -v confirmar_007=unishop_dev \
    -v expected_public="$public_hash" -v expected_data="$cms_hash" -f - < "$input"
