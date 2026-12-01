import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { createApp } from '../../src/app.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';

const corsOrigin = 'http://localhost:5173';

async function serve(t, app) {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
    return `http://127.0.0.1:${server.address().port}`;
}

test('Express escucha, sirve salud y readiness, y consulta únicamente SELECT 1', async (t) => {
    const queries = [];
    const app = createApp({ database: { query: async (text) => queries.push(text) }, corsOrigin });
    const base = await serve(t, app);

    const health = await fetch(`${base}/api/v1/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('cache-control'), 'no-store');
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-powered-by'), null);
    assert.deepEqual(await health.json(), { data: { status: 'ok' } });
    assert.deepEqual(queries, []);

    const ready = await fetch(`${base}/api/v1/health/ready`);
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), { data: { status: 'ready' } });
    assert.deepEqual(queries, ['SELECT 1']);
});

test('responde 503 sanitizado cuando falla PostgreSQL y 404 para una ruta desconocida', async (t) => {
    const database = { async query() { throw new Error('credencial-ficticia'); } };
    const base = await serve(t, createApp({ database, corsOrigin }));
    const ready = await fetch(`${base}/api/v1/health/ready`);
    assert.equal(ready.status, 503);
    assert.deepEqual(await ready.json(), {
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Servicio temporalmente no disponible.' },
    });

    const missing = await fetch(`${base}/no-existe`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'NOT_FOUND');
});

test('CORS habilita únicamente el origen autorizado, incluso en el preflight', async (t) => {
    const base = await serve(t, createApp({ database: {}, corsOrigin }));
    const endpoint = `${base}/api/v1/health`;
    const allowed = await fetch(endpoint, {
        method: 'OPTIONS', headers: { Origin: corsOrigin, 'Access-Control-Request-Method': 'GET' },
    });
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get('access-control-allow-origin'), corsOrigin);
    const denied = await fetch(endpoint, { headers: { Origin: 'https://otro.example.invalid' } });
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('clasifica JSON inválido y solicitudes grandes', async (t) => {
    const base = await serve(t, createApp({ database: {}, corsOrigin }));
    for (const [body, status, code] of [
        ['{', 400, 'INVALID_JSON'],
        [JSON.stringify('x'.repeat(33 * 1024)), 413, 'PAYLOAD_TOO_LARGE'],
    ]) {
        const response = await fetch(`${base}/api/v1/health`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        });
        assert.equal(response.status, status);
        assert.equal((await response.json()).error.code, code);
    }
});

test('sanitiza un error inesperado y registra un evento sin detalles sensibles', async (t) => {
    const app = express();
    const events = [];
    app.get('/', async () => { throw new Error('credencial-ficticia'); });
    app.use(errorHandler((...args) => events.push(args)));
    const base = await serve(t, app);
    const result = await fetch(base);
    assert.equal(result.status, 500);
    assert.deepEqual(await result.json(), { error: { code: 'INTERNAL_ERROR', message: 'Error interno.' } });
    assert.deepEqual(events, [['error', 'http_request_error']]);
});

test('las rutas de salud siguen disponibles si Firebase todavía no está configurado', async (t) => {
    const base = await serve(t, createApp({ database: { async query() {} }, corsOrigin, logger: () => {} }));
    const result = await fetch(`${base}/api/v1/auth/me`, { headers: { Authorization: 'Bearer abc.def.ghi' } });
    assert.equal(result.status, 503);
    assert.equal((await result.json()).error.code, 'AUTH_UNAVAILABLE');
    assert.equal((await fetch(`${base}/api/v1/health/ready`)).status, 200);
});
