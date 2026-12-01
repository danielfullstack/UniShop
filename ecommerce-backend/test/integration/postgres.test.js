import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { withTransaction } from '../../src/db/transaction.js';

test('readiness, COMMIT, ROLLBACK y reutilización del cliente en PostgreSQL aislado', async (t) => {
    const dbUrl = process.env.UNISHOP_TEST_DATABASE_URL;
    assert.ok(dbUrl, 'Define UNISHOP_TEST_DATABASE_URL para la base descartable.');
    const config = readConfig({ NODE_ENV: 'test', DATABASE_URL: dbUrl, DB_POOL_MAX: '2' });
    assert.equal(config.db.database, 'unishop_backend_test', 'Se requiere una base descartable exclusiva.');
    assert.ok(['localhost', '127.0.0.1', '::1'].includes(config.db.host), 'Se requiere PostgreSQL local.');

    const pool = createPool(config.db);
    const receiver = await pool.connect();
    t.after(async () => {
        receiver.release(true);
        await pool.end();
    });

    const app = createApp({ database: pool, corsOrigin: config.corsOrigin });
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    const ready = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/health/ready`);
    assert.deepEqual(await ready.json(), { data: { status: 'ready' } });
    assert.equal(ready.status, 200);

    // NOTIFY solo se entrega al confirmar la transacción y no requiere tablas.
    const notifications = [];
    await receiver.query('LISTEN unishop_test_transaction');
    receiver.on('notification', (notification) => notifications.push(notification.payload));

    await withTransaction(pool, (client) =>
        client.query('SELECT pg_notify($1, $2)', ['unishop_test_transaction', 'confirmed']));
    await assert.rejects(withTransaction(pool, async (client) => {
        await client.query('SELECT pg_notify($1, $2)', ['unishop_test_transaction', 'reverted']);
        throw new Error('rollback esperado');
    }), /rollback esperado/);
    // La segunda notificación confirmada delimita ambas transacciones anteriores.
    await withTransaction(pool, (client) =>
        client.query('SELECT pg_notify($1, $2)', ['unishop_test_transaction', 'boundary']));
    for (let step = 0; step < 50 && !notifications.includes('boundary'); step++) await delay(20);
    assert.deepEqual(notifications, ['confirmed', 'boundary']);
    assert.equal(pool.waitingCount, 0);
    assert.equal(pool.idleCount, 1);
    const result = await pool.query('SELECT $1::int AS value', [42]);
    assert.equal(result.rows[0].value, 42);
});
