#!/usr/bin/env bash
# Requiere autorización previa. La elevación se usa solo para la conexión local de instalación.
set -euo pipefail
umask 077
backup=${1:?Indica la ruta del respaldo recién creado de unishop_dev}
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
repositorio=$(git rev-parse --show-toplevel)
test "$(git -C "$repositorio" branch --show-current)" = desarrollo/unishop-v2
test "$(git -C "$repositorio" rev-parse --short HEAD)" = 533e86c
test "$(git -C "$repositorio" rev-parse --short main)" = 35e60d7
case "$backup" in "$HOME"/UniShop_Backup/unishop_dev-pre-cms.*.backup) ;; *) echo 'Ruta de respaldo no autorizada' >&2; exit 1;; esac

restauracion=$(bash proposals/cms/verificar_respaldo.sh "$backup")
printf '%s\n' "$restauracion"
esperada=$(awk -F '|' '$1=="HUELLA_PUBLIC"{print $2}' <<< "$restauracion")
[[ "$esperada" =~ ^[a-f0-9]{64}$ ]]

# Prepara toda la entrada antes de invocar psql. Un archivo ausente no puede producir un COMMIT parcial.
entrada=$(mktemp /tmp/unishop-cms-install.XXXXXXXX)
trap 'rm -- "$entrada"' EXIT
{
    printf "BEGIN;\nSET LOCAL lock_timeout='5s';\n"
    cat proposals/cms/huella_public.sql proposals/cms/preinstalacion_dev.sql \
        migrations/004_cms_editorial.sql migrations/005_cms_comercial.sql \
        migrations/006_cms_operaciones_permisos.sql proposals/cms/postinstalacion_dev.sql \
        proposals/cms/conteos.sql
    printf '\nCOMMIT;\n'
} > "$entrada"
sudo -u postgres /usr/lib/postgresql/16/bin/psql -Xw -h /var/run/postgresql -p 5432 -U postgres -d unishop_dev \
    -v ON_ERROR_STOP=1 -v app_role=unishop_dev_app -v cms_target=unishop_dev -v cms_expected="$esperada" -f - < "$entrada"
