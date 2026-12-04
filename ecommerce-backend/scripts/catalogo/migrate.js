import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { importInventory, inspectInventory } from './importer.js';
import { inventoryReport } from './report.js';

const snapshot = z.strictObject({
    projectId: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
    documents: z.array(z.strictObject({ id: z.string(), data: z.record(z.string(), z.json()) })),
});

async function main() {
    const { values } = parseArgs({ options: {
        input: { type: 'string' }, 'use-local-dev': { type: 'boolean' },
        'dry-run': { type: 'boolean' }, 'apply-test': { type: 'boolean' },
    } });
    if (!values.input || (values['dry-run'] && values['apply-test']) ||
        (values['use-local-dev'] && (!values.input || values['apply-test'] || process.env.CATALOG_MIGRATION_DATABASE_URL))) {
        throw new Error('Usa --input ARCHIVO y elige --dry-run o --apply-test (solo archivo sintético).');
    }
    const input = JSON.parse(await readFile(values.input, 'utf8'));
    const inventory = snapshot.parse(input);
    const url = process.env.CATALOG_MIGRATION_DATABASE_URL;
    const apply = values['apply-test'] === true;
    if (apply && (!url || !inventory.projectId.startsWith('demo-'))) throw new Error('Escritura de prueba restringida.');
    if (!url && !values['use-local-dev']) {
        const report = inventoryReport(inventory.documents, inspectInventory(inventory.documents));
        console.log(JSON.stringify({ proyecto: inventory.projectId, modo: 'inventario', ...report }, null, 2));
        return;
    }

    const config = values['use-local-dev'] ? readConfig() : readConfig({ NODE_ENV: 'test', DATABASE_URL: url });
    const local = ['localhost', '127.0.0.1', '::1'].includes(config.db.host);
    if (values['use-local-dev'] && (!local || config.db.database !== 'unishop_dev' ||
        config.db.user !== 'unishop_dev_app')) {
        throw new Error('El dry-run local requiere unishop_dev y su usuario de aplicación.');
    }
    if (apply && (config.db.database !== 'unishop_catalog_test' ||
        !local ||
        config.db.user !== 'unishop_catalog_test_owner')) {
        throw new Error('Escritura reservada al propietario de la base aislada local.');
    }
    const pool = createPool(config.db);
    try {
        const report = await importInventory(pool, inventory, { apply });
        const output = inventoryReport(inventory.documents, report);
        console.log(JSON.stringify({ proyecto: inventory.projectId, modo: apply ? 'prueba' : 'dry-run', ...output }, null, 2));
    } finally {
        await pool.end();
    }
}

try {
    await main();
} catch {
    console.error('No se completó la migración. Revisa el formato, los permisos y el destino según la documentación.');
    process.exitCode = 1;
}
