#!/usr/bin/env bash
# Construye una copia estructural equivalente y prueba la variante operativa solo en un socket privado.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
bin=${PG16_BIN:-/usr/lib/postgresql/16/bin}
scratch=$(mktemp -d /tmp/unishop-007.XXXXXXXX)
cleanup() {
    "$bin/pg_ctl" -D "$scratch/data" -w stop -m fast >/dev/null 2>&1 || true
    rm -r -- "$scratch"
}
trap cleanup EXIT
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGOPTIONS PGAPPNAME DATABASE_URL
"$bin/initdb" -D "$scratch/data" -U postgres -A trust --encoding=UTF8 --no-locale > /dev/null
"$bin/pg_ctl" -D "$scratch/data" -l "$scratch/postgres.log" -o "-c listen_addresses='' -k $scratch -p 55468" -w start > /dev/null
db() { "$bin/psql" -Xqw -h "$scratch" -p 55468 -U postgres -v ON_ERROR_STOP=1 "$@"; }
db -d postgres <<'SQL'
CREATE ROLE unishop_dev_app LOGIN;
CREATE ROLE unishop_app LOGIN;
CREATE DATABASE cms_base_test TEMPLATE template0;
CREATE DATABASE unishop TEMPLATE template0;
SQL
db -d unishop <<'SQL'
CREATE TABLE public.control_007(id int PRIMARY KEY);
INSERT INTO public.control_007 VALUES(25);
GRANT SELECT ON public.control_007 TO unishop_app;
SQL
db -d cms_base_test -1 -v app_role=unishop_dev_app -v cms_target=cms_base_test \
    -f migrations/001_initial_schema.sql -f migrations/002_fix_search_path.sql \
    -f seeds/001_catalogos.sql -f permissions/001_app_permissions.sql \
    -f migrations/004_cms_editorial.sql -f migrations/005_cms_comercial.sql \
    -f migrations/006_cms_operaciones_permisos.sql > /dev/null
db -d postgres -c 'ALTER DATABASE cms_base_test RENAME TO unishop_dev'
"$bin/pg_dump" -h "$scratch" -p 55468 -U postgres -Fc -d unishop_dev -f "$scratch/pre007.backup"
bash proposals/cms/verificar_respaldo.sh "$scratch/pre007.backup" --cms > "$scratch/restauracion.log"
rg -q '^cms\|14\|' "$scratch/restauracion.log"
echo 'PASÓ restauración custom del esquema de 39 tablas cerrado antes de 007'
args=(-1 -v confirmar_007=unishop_dev -f migrations/007_contenido_web_permisos.sql)
if db -d unishop "${args[@]}" > "$scratch/original.log" 2>&1; then
    echo 'Se permitió aplicar 007 en unishop' >&2; exit 1
fi
# La instalación termina, pero un fallo en la misma transacción debe revertir también el rol de clúster.
if db -d unishop_dev "${args[@]}" -c 'SELECT 1/0' > "$scratch/rollback.log" 2>&1; then
    echo 'El fallo de 007 no revirtió' >&2; exit 1
fi
rg -q 'division by zero' "$scratch/rollback.log"
test "$(db -At -d unishop_dev -c "SELECT to_regprocedure('cms.web_editor(integer,text,jsonb)') IS NULL
 AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname='unishop_dev_cms_web_exec')
 AND NOT has_schema_privilege('unishop_dev_app','cms','USAGE')")" = t
db -d unishop_dev "${args[@]}" > /dev/null

db -d unishop_dev <<'SQL'
DO $test$
DECLARE r constant text := 'unishop_dev_app';
    e constant text := 'unishop_dev_cms_web_exec';
BEGIN
    ASSERT (SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','cms'))=39;
    ASSERT NOT EXISTS (SELECT FROM pg_auth_members WHERE member=e::regrole OR roleid=e::regrole);
    ASSERT NOT EXISTS (SELECT FROM pg_roles WHERE rolname=e AND (rolcanlogin OR rolinherit OR rolsuper OR rolcreaterole OR rolcreatedb));
    ASSERT NOT has_database_privilege(e,current_database(),'CREATE,TEMP');
    ASSERT NOT has_schema_privilege(e,'cms','CREATE');
    ASSERT NOT has_schema_privilege(r,'cms','CREATE');
    ASSERT NOT has_column_privilege(e,'cms.cms_portadas','revision_publica_id','UPDATE');
    ASSERT NOT has_column_privilege(e,'cms.cms_revisiones','estado','UPDATE');
    ASSERT has_column_privilege(e,'cms.cms_revisiones','version','UPDATE');
    ASSERT NOT has_table_privilege(e,'cms.cms_eventos','UPDATE,DELETE,TRUNCATE');
    ASSERT NOT has_function_privilege(e,'cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE');
    ASSERT NOT has_function_privilege(r,'cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE');
    ASSERT cms.inicio_publico() IS NULL;
END
$test$;
SELECT label, aplicativo, ejecutor FROM (VALUES
 ('USAGE esquema',has_schema_privilege('unishop_dev_app','cms','USAGE'),has_schema_privilege('unishop_dev_cms_web_exec','cms','USAGE')),
 ('CREATE esquema',has_schema_privilege('unishop_dev_app','cms','CREATE'),has_schema_privilege('unishop_dev_cms_web_exec','cms','CREATE')),
 ('SELECT banners',has_table_privilege('unishop_dev_app','cms.cms_banners','SELECT'),has_table_privilege('unishop_dev_cms_web_exec','cms.cms_banners','SELECT')),
 ('INSERT auditoría',has_table_privilege('unishop_dev_app','cms.cms_eventos','INSERT'),has_table_privilege('unishop_dev_cms_web_exec','cms.cms_eventos','INSERT')),
 ('UPDATE puntero',has_column_privilege('unishop_dev_app','cms.cms_portadas','revision_publica_id','UPDATE'),has_column_privilege('unishop_dev_cms_web_exec','cms.cms_portadas','revision_publica_id','UPDATE')),
 ('EXECUTE publicar',has_function_privilege('unishop_dev_app','cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE'),has_function_privilege('unishop_dev_cms_web_exec','cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE'))
) p(label,aplicativo,ejecutor);
SQL

app() { "$bin/psql" -Xqw -h "$scratch" -p 55468 -U unishop_dev_app -v ON_ERROR_STOP=1 -d unishop_dev "$@"; }
app -f proposals/cms/posinstalacion_007.sql
"$bin/pg_dump" -h "$scratch" -p 55468 -U postgres -Fc -d unishop_dev -f "$scratch/pre008.backup"
bash proposals/cms/verificar_respaldo.sh "$scratch/pre008.backup" --pre008 > "$scratch/restore-pre008.log"
rg -q "^HUELLA_DATOS_CMS\|" "$scratch/restore-pre008.log"
echo "PASÓ restauración custom después de 007 y antes de 008"
for query in 'SET ROLE unishop_dev_cms_web_exec' 'SELECT * FROM cms.cms_banners' \
    'UPDATE cms.cms_eventos SET fecha=fecha' 'SELECT cms.publicar(1,1,1,1,gen_random_uuid())'; do
    if app -c "$query" > "$scratch/acceso.log" 2>&1; then
        echo 'El rol de aplicación obtuvo acceso no autorizado' >&2; exit 1
    fi
    rg -q 'permission denied' "$scratch/acceso.log"
done
test "$(db -At -d unishop -c "SELECT id=25 AND to_regnamespace('cms') IS NULL
 AND NOT has_table_privilege('unishop_dev_cms_web_exec','public.control_007','SELECT,INSERT,UPDATE,DELETE')
 FROM public.control_007")" = t
db -d unishop_dev -1 -f proposals/cms/007_contenido_web_revocar.sql
if app -c "SELECT cms.web_editor(1,'listar','{}')" > "$scratch/off.log" 2>&1; then
    echo 'El rol de aplicación accedió después de la revocación' >&2; exit 1
fi
rg -q 'permission denied' "$scratch/off.log"
test "$(db -At -d unishop_dev -c "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','cms')")" = 39
echo 'PASÓ guarda de unishop, rollback de rol y funciones, permisos efectivos y revocación con 39 tablas'

# Restaura un respaldo con los propietarios exactos de 008 antes de ensayar 009.
db -d unishop_dev -c 'GRANT USAGE ON SCHEMA cms TO unishop_dev_app'
db -d unishop_dev -c 'GRANT EXECUTE ON FUNCTION cms.web_editor(integer,text,jsonb),cms.web_recurso(integer,text,jsonb) TO unishop_dev_app'
db -d unishop_dev -1 -v app_role=unishop_dev_app -v publisher_role=unishop_dev_cms_publicador \
    -f migrations/008_cms_publicacion_web.sql > /dev/null
"$bin/pg_dump" -h "$scratch" -p 55468 -U postgres -Fc -d unishop_dev -f "$scratch/pre009.backup"
bash proposals/cms/verificar_respaldo.sh "$scratch/pre009.backup" --pre009 > "$scratch/restore-pre009.log"
rg -q '^HUELLA_DATOS_CMS\|' "$scratch/restore-pre009.log"
db -d unishop_dev -1 -v app_role=unishop_dev_app -v publisher_role=unishop_dev_cms_publicador \
    -v editor_role=unishop_dev_cms_web_exec -f migrations/009_cms_comercial_web.sql > /dev/null
echo 'PASÓ restauración custom con 008 y permisos de 009 con nombres operativos en clúster descartable'

db -d unishop_dev -c "WITH usuario AS (
    INSERT INTO public.usuarios(nombre_completo,email,firebase_uid)
    VALUES('Ensayo de respaldo','pre010@example.invalid','pre010-ensayo') RETURNING id_usuario
) INSERT INTO public.carrito(id_usuario) SELECT id_usuario FROM usuario"
"$bin/pg_dump" -h "$scratch" -p 55468 -U postgres -Fc -d unishop_dev -f "$scratch/pre010.backup"
bash proposals/cms/verificar_respaldo.sh "$scratch/pre010.backup" --pre010 > "$scratch/restore-pre010.log"
public_hash=$(awk -F '|' '$1=="HUELLA_PUBLIC"{print $2}' "$scratch/restore-pre010.log")
cms_hash=$(awk -F '|' '$1=="HUELLA_DATOS_CMS"{print $2}' "$scratch/restore-pre010.log")
[[ "$public_hash" =~ ^[a-f0-9]{64}$ && "$cms_hash" =~ ^[a-f0-9]{64}$ ]]
db -At -d unishop_dev -1 -f proposals/cms/huella_public.sql -f proposals/cms/huella_datos_cms.sql \
    -f migrations/010_recibos_sincronizacion.sql -c "SET LOCAL unishop.huella_omitir_010='true'" \
    -c 'SELECT pg_temp.huella_public(),pg_temp.huella_datos_cms()' > "$scratch/compare-pre010.log"
rg -Fxq "$public_hash|$cms_hash" "$scratch/compare-pre010.log"
echo 'PASÓ restauración de 009, instalación de 010 y comparación de ambas huellas'
