import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { importOriginal } from './import-original.js';

async function main() {
    const { values } = parseArgs({ options: {
        'dry-run': { type: 'boolean' }, 'apply-test': { type: 'boolean' }, 'apply-dev': { type: 'boolean' },
    } });
    if (Object.values(values).filter(Boolean).length > 1) throw new Error('Selecciona un modo.');
    const apply = Boolean(values['apply-test'] || values['apply-dev']);
    const testUrl = process.env.CATALOG_ORIGINAL_TEST_URL;
    const config = testUrl ? readConfig({ NODE_ENV: 'test', DATABASE_URL: testUrl }) : readConfig();
    const { host, database, user } = config.db;
    const expected = testUrl
        ? database === 'unishop_original_test' && user === 'unishop_original_test_owner'
        : database === 'unishop_dev' && user === 'unishop_dev_app';
    if (!expected || !['127.0.0.1', 'localhost', '::1'].includes(host) ||
        (values['apply-test'] && !testUrl) || (values['apply-dev'] && testUrl)) {
        throw new Error('Destino no autorizado.');
    }
    const path = new URL('../../database/catalogo-original/productos-918b605.json', import.meta.url);
    const inventory = JSON.parse(await readFile(path, 'utf8'));
    const categoriesSql = apply
        ? await readFile(new URL('../../database/catalogo-original/001_categorias_originales.sql', import.meta.url), 'utf8')
        : undefined;
    const pool = createPool(config.db);
    try {
        const products = await importOriginal(pool, inventory, { apply, targetDatabase: database, categoriesSql });
        const modo = values['apply-dev'] ? 'desarrollo' : values['apply-test'] ? 'prueba' : 'dry-run';
        console.log(JSON.stringify({ origen: inventory.origen, modo, productos: products }, null, 2));
    } finally {
        await pool.end();
    }
}

try {
    await main();
} catch {
    console.error('No se completó la preparación del catálogo original. Comprueba el destino, el esquema y el archivo fuente.');
    process.exitCode = 1;
}
