#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."

measure() {
    local component=$1
    shift
    local destination="$component/coverage"
    mkdir -p "$destination"
    local scratch
    scratch=$(mktemp -d "$destination/.run.XXXXXXXX")
    local test_file
    local -a tests=()
    for test_file in "$@"; do tests+=("${test_file#"$component/"}"); done
    if ! (cd "$component" && node --test --experimental-test-coverage --test-concurrency=1 \
        --test-coverage-include='src/**' \
        --test-reporter=tap --test-reporter-destination="${scratch#"$component/"}/tests.tap" \
        --test-reporter=lcov --test-reporter-destination="${scratch#"$component/"}/raw.lcov" "${tests[@]}"); then
        mv -- "$scratch/tests.tap" "$destination/failed-tests.tap"
        rm -r -- "$scratch"
        printf 'Fallaron pruebas de %s. Diagnóstico en %s/failed-tests.tap\n' "$component" "$destination" >&2
        return 1
    fi
    if ! awk -v component="$component" '
        /^SF:/ { files++; if (index($0, "SF:src/") != 1) bad = 1; sub(/^SF:/, "SF:" component "/") }
        /^DA:/ { lines++ }
        { print }
        END { exit !(files && lines && !bad) }
    ' "$scratch/raw.lcov" > "$scratch/lcov.info"; then
        rm -r -- "$scratch"
        printf 'LCOV vacío o con rutas ajenas a %s/src\n' "$component" >&2
        return 1
    fi
    mv -- "$scratch/lcov.info" "$destination/lcov.info"
    mv -- "$scratch/tests.tap" "$destination/tests.tap"
    rm -- "$scratch/raw.lcov"
    rmdir -- "$scratch"
}

case ${1:-} in
    frontend)
        shift
        test "$#" = 0
        measure ecommerce-frontend ecommerce-frontend/test/*.test.mjs
        ;;
    backend)
        shift
        if (($# == 0)); then
            set -- ecommerce-backend/test/unit/*.test.js \
                ecommerce-backend/test/imagenes/{references,storage-adapter,validator}.test.js \
                ecommerce-backend/test/catalogo/report.test.js
        fi
        measure ecommerce-backend "$@"
        ;;
    *) printf 'Uso: bash %s frontend | backend [archivos de prueba]\n' "$0" >&2; exit 2 ;;
esac
