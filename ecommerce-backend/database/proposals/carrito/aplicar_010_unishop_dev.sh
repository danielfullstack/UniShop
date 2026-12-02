#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.."
test "$(git branch --show-current)" = desarrollo/unishop-v2
test "$(git rev-parse --short=7 HEAD)" = 864eb3d
test "$(git rev-parse --short=7 main)" = 35e60d7
node --env-file=.env --input-type=module -e '
import { readConfig } from "./src/config/env.js";
const { db, cmsEnabled, cmsPublicationEnabled, cmsCommercialEnabled } = readConfig();
if (process.versions.node.split(".")[0] !== "22" || !cmsEnabled || !cmsPublicationEnabled || !cmsCommercialEnabled ||
    db.host !== "127.0.0.1" || db.port !== 5432 ||
    db.database !== "unishop_dev" || db.user !== "unishop_dev_app") {
    console.error("Configuración local inesperada para 010");
    process.exit(1);
}
'
bin=/usr/lib/postgresql/16/bin
conn=(-w -h /var/run/postgresql -p 5432 -U postgres -d unishop_dev)
cms=database/proposals/cms
migration=database/migrations/010_recibos_sincronizacion.sql
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS
sudo -v
backup=$(mktemp "$HOME/UniShop_Backup/unishop_dev-pre010.XXXXXXXX.backup")
sudo -u postgres "$bin/pg_dump" "${conn[@]}" -Fc > "$backup"
printf 'RESPALDO|%s\n' "$backup"
restored=$(bash "$cms/verificar_respaldo.sh" "$backup" --pre010)
printf '%s\n' "$restored"
public_hash=$(awk -F '|' '$1=="HUELLA_PUBLIC"{print $2}' <<< "$restored")
cms_hash=$(awk -F '|' '$1=="HUELLA_DATOS_CMS"{print $2}' <<< "$restored")
[[ "$public_hash" =~ ^[a-f0-9]{64}$ && "$cms_hash" =~ ^[a-f0-9]{64}$ ]]
grep -Fxq 'PRODUCTO_25|ACTIVO|5|{2,1,3}' <<< "$restored"

input=$(mktemp /tmp/unishop-carrito-010.XXXXXXXX)
trap 'rm -- "$input"' EXIT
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
CREATE FUNCTION pg_temp.validar_huella_010() RETURNS void LANGUAGE plpgsql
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
SELECT pg_temp.validar_huella_010();
DO $guard$
BEGIN
    IF current_database()<>'unishop_dev' OR current_user<>'postgres' OR inet_server_addr() IS NOT NULL
       OR current_setting('server_version_num')::int<>160015
       OR NOT EXISTS (SELECT FROM cms.cms_portadas WHERE id=1 AND revision_publica_id=1)
       OR NOT EXISTS (SELECT FROM cms.cms_revisiones WHERE id=1 AND estado='SELLADA')
       OR NOT EXISTS (SELECT FROM cms.cms_banners b JOIN cms.cms_secciones s ON s.id=b.seccion_id
           WHERE s.revision_id=1 AND s.tipo='CARRUSEL' AND b.recurso_escritorio_id=1 AND b.recurso_movil_id=2)
       OR (SELECT count(*) FROM cms.cms_recursos WHERE id IN (1,2) AND estado='LISTO')<>2 THEN
        RAISE EXCEPTION 'Estado previo de unishop_dev inesperado';
    END IF;
END
$guard$;
SQL
    cat "$migration"
    cat <<'SQL'
SET LOCAL unishop.huella_omitir_010='true';
SELECT pg_temp.validar_huella_010();
DO $post$
BEGIN
    IF EXISTS (SELECT FROM public.carrito WHERE sincronizaciones IS DISTINCT FROM '{}'::jsonb)
       OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.carrito'::regclass
                      AND conname='carrito_sincronizaciones_objeto' AND convalidated)
       OR NOT has_column_privilege('unishop_dev_app','public.carrito','sincronizaciones','SELECT')
       OR NOT has_column_privilege('unishop_dev_app','public.carrito','sincronizaciones','UPDATE')
       OR EXISTS (SELECT FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
                  WHERE c.oid='public.carrito'::regclass AND a.grantee=0 AND a.privilege_type IN ('SELECT','UPDATE')) THEN
        RAISE EXCEPTION 'Estado o permisos inesperados de los recibos';
    END IF;
END
$post$;
SQL
    cat "$cms/conteos.sql"
    printf '\nCOMMIT;\n'
} > "$input"
sudo -u postgres "$bin/psql" -X "${conn[@]}" -v ON_ERROR_STOP=1 \
    -v expected_public="$public_hash" -v expected_data="$cms_hash" -f - < "$input"
