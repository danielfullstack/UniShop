import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import express from 'express';
import { deleteApp, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createApp } from '../../src/app.js';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { createFirebaseTokenVerifier } from '../../src/integrations/firebaseAuth.js';
import { authenticate, requireOwner, requireRole, resolveActiveUser } from '../../src/middleware/auth.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { createUserRepository } from '../../src/modules/usuarios/usuario.repository.js';
import { createUserService } from '../../src/modules/usuarios/usuario.service.js';

async function listen(t, app) {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}`;
}

function request(base, path, { method = 'GET', token, body } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

async function errorCode(pending, status, code) {
    const response = await pending;
    assert.equal(response.status, status);
    const body = await response.json();
    assert.deepEqual(Object.keys(body.error).sort(), ['code', 'message']);
    assert.equal(body.error.code, code);
    if (status === 401) assert.equal(response.headers.get('www-authenticate'), 'Bearer');
}

function rewriteEmulatorToken(token, changes) {
    const [header, payload] = token.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    // Los JWT del emulador no tienen firma y no prueban criptografía.
    return `${header}.${Buffer.from(JSON.stringify({ ...claims, ...changes })).toString('base64url')}.`;
}

test('Firebase Auth Emulator y PostgreSQL aislado', async (t) => {
    const { NODE_ENV, FIREBASE_AUTH_EMULATOR_HOST, FIREBASE_PROJECT_ID,
        UNISHOP_AUTH_TEST_DATABASE_URL, UNISHOP_AUTH_TEST_OWNER_URL } = process.env;
    assert.equal(NODE_ENV, 'test');
    assert.ok(FIREBASE_AUTH_EMULATOR_HOST);
    assert.ok(FIREBASE_PROJECT_ID?.startsWith('demo-'));
    assert.ok(UNISHOP_AUTH_TEST_DATABASE_URL && UNISHOP_AUTH_TEST_OWNER_URL, 'Configura ambas conexiones de prueba.');

    const configFor = (connection) => readConfig({
        NODE_ENV, DATABASE_URL: connection, FIREBASE_AUTH_EMULATOR_HOST, FIREBASE_PROJECT_ID,
    });
    const config = configFor(UNISHOP_AUTH_TEST_DATABASE_URL);
    const ownerConfig = configFor(UNISHOP_AUTH_TEST_OWNER_URL);
    for (const { db } of [config, ownerConfig]) {
        assert.equal(db.database, 'unishop_auth_test');
        assert.ok(['127.0.0.1', 'localhost', '::1'].includes(db.host));
    }
    assert.equal(config.db.port, ownerConfig.db.port);
    assert.equal(config.db.user, 'unishop_auth_test_app');
    assert.equal(ownerConfig.db.user, 'unishop_auth_test_owner');

    const database = createPool(config.db);
    const owner = createPool(ownerConfig.db);
    t.after(() => Promise.all([database.end(), owner.end()]));
    const verifyToken = createFirebaseTokenVerifier(config.firebase);
    const authApp = getApp('unishop-auth');
    createFirebaseTokenVerifier(config.firebase);
    assert.equal(getApp('unishop-auth'), authApp);
    t.after(() => deleteApp(authApp));
    const firebase = getAuth(authApp);
    const password = randomBytes(24).toString('hex');

    async function signIn(email) {
        const url = `http://${FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-only`;
        const result = await fetch(url, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, returnSecureToken: true }),
        });
        assert.equal(result.status, 200);
        return (await result.json()).idToken;
    }

    async function account({ name = 'Persona de prueba', verified = true } = {}) {
        const email = `auth-${randomBytes(8).toString('hex')}@example.invalid`;
        const user = await firebase.createUser({
            email, password, emailVerified: verified, ...(name ? { displayName: name } : {}),
        });
        return { email, uid: user.uid, token: await signIn(email) };
    }

    const base = await listen(t, createApp({ database, verifyToken, corsOrigin: config.corsOrigin }));
    const sync = (token, body) => request(base, '/api/v1/auth/sync', { method: 'POST', token, body });
    const me = (token) => request(base, '/api/v1/auth/me', { token });
    const patch = (token, body) => request(base, '/api/v1/users/me', { method: 'PATCH', token, body });

    const customer = await account();
    let profile;
    await t.test('salud sin token y 401 por token ausente, inválido, vencido o de otro proyecto', async () => {
        for (const path of ['/api/v1/health', '/api/v1/health/ready']) {
            assert.equal((await request(base, path)).status, 200);
        }
        await errorCode(me(), 401, 'AUTH_REQUIRED');
        await errorCode(me('abc.def.ghi'), 401, 'INVALID_TOKEN');
        await errorCode(me(rewriteEmulatorToken(customer.token, { exp: 1 })), 401, 'TOKEN_EXPIRED');
        await errorCode(me(rewriteEmulatorToken(customer.token, { aud: 'demo-otro-proyecto' })), 401, 'INVALID_TOKEN');
        await errorCode(me(customer.token), 403, 'PROFILE_REQUIRED');
        const environment = { ...process.env, NODE_ENV: 'production' };
        delete environment.FIREBASE_AUTH_EMULATOR_HOST;
        const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
            import assert from 'node:assert/strict';
            import { readFileSync } from 'node:fs';
            import { createFirebaseTokenVerifier } from './src/integrations/firebaseAuth.js';
            const verify = createFirebaseTokenVerifier({ projectId: process.env.FIREBASE_PROJECT_ID });
            await assert.rejects(verify(readFileSync(0, 'utf8')), { status: 401, code: 'INVALID_TOKEN' });
        `], { env: environment, input: customer.token, stdio: ['pipe', 'ignore', 'ignore'], timeout: 5000 });
        assert.equal(child.status, 0, 'La verificación normal rechaza un JWT sin firma del emulador.');
    });

    await t.test('sincronización concurrente, idempotencia, rol CLIENTE y datos de salida', async () => {
        await errorCode(sync(customer.token, { firebase_uid: 'otro-uid' }), 400, 'INVALID_PROFILE');
        await errorCode(sync(customer.token, { email: 'otro@example.invalid' }), 400, 'INVALID_PROFILE');
        const results = await Promise.all(Array.from({ length: 8 }, () => sync(customer.token)));
        assert.equal(results.filter((result) => result.status === 201).length, 1);
        assert.equal(results.filter((result) => result.status === 200).length, 7);
        const profiles = await Promise.all(results.map(async (result) => (await result.json()).data));
        profile = profiles[0];
        assert.ok(profiles.every((row) => row.id_usuario === profile.id_usuario && row.rol === 'CLIENTE'));
        assert.equal((await database.query(
            'SELECT count(*)::int AS count FROM public.usuarios WHERE firebase_uid = $1', [customer.uid],
        )).rows[0].count, 1);
        assert.equal((await sync(customer.token)).status, 200);
        const response = await me(customer.token);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(Object.keys((await response.json()).data).sort(), [
            'email', 'estado', 'fecha_actualizacion', 'fecha_registro', 'id_usuario', 'nombre_completo', 'rol', 'telefono',
        ]);
    });

    await t.test('valida correo verificado y nombre; no vincula por correo ni aplica cambios de correo', async () => {
        await errorCode(sync((await account({ verified: false })).token), 403, 'VERIFIED_EMAIL_REQUIRED');
        const missingName = await account({ name: '' });
        await errorCode(sync(missingName.token), 422, 'NAME_REQUIRED');
        assert.equal((await sync(missingName.token, { nombre_completo: 'Nombre válido' })).status, 201);

        const conflict = await account();
        await owner.query(
            'INSERT INTO public.usuarios (firebase_uid, email, nombre_completo) VALUES ($1, $2, $3)',
            ['uid-ajeno-' + randomBytes(8).toString('hex'), conflict.email, 'Perfil ajeno'],
        );
        await errorCode(sync(conflict.token), 409, 'EMAIL_CONFLICT');
        await errorCode(me(conflict.token), 403, 'PROFILE_REQUIRED');

        const changed = await account();
        assert.equal((await sync(changed.token)).status, 201);
        const newEmail = `nuevo-${randomBytes(6).toString('hex')}@example.invalid`;
        await firebase.updateUser(changed.uid, { email: newEmail, emailVerified: true });
        await errorCode(sync(await signIn(newEmail)), 409, 'EMAIL_CHANGE_REQUIRED');
    });

    await t.test('actualiza perfil, rechaza campos protegidos y parametriza texto', async () => {
        for (const body of [{ id_rol: 2 }, { estado: false }, { firebase_uid: 'uid-ajeno' },
            { email: 'otro@example.invalid' }, { rol: 'ADMINISTRADOR' }, { id_usuario: 99 }, {}]) {
            await errorCode(patch(customer.token, body), 400, 'INVALID_PROFILE');
        }
        const sqlText = "Nombre '); DROP TABLE usuarios; --";
        const result = await patch(customer.token, { nombre_completo: sqlText, telefono: '12345' });
        assert.equal(result.status, 200);
        const { data } = await result.json();
        assert.equal(data.nombre_completo, sqlText);
        assert.equal(data.telefono, '12345');
        assert.equal(data.rol, 'CLIENTE');
        assert.equal(data.estado, true);
        assert.equal(data.email, customer.email);
        const cleared = await patch(customer.token, { telefono: null });
        assert.equal((await cleared.json()).data.telefono, null);
        assert.equal((await me(customer.token)).status, 200);
    });

    await t.test('roles PostgreSQL y titularidad mediante rutas de prueba exclusivamente', async () => {
        const service = createUserService(createUserRepository(database));
        const isolatedApp = express();
        const guards = [authenticate(verifyToken), resolveActiveUser(service)];
        isolatedApp.get('/admin', ...guards, requireRole('ADMINISTRADOR'), (_req, response) => response.sendStatus(204));
        isolatedApp.get('/owned', ...guards, requireOwner(() => profile.id_usuario), (_req, response) => response.sendStatus(204));
        isolatedApp.use(errorHandler(() => {}));
        const sandbox = await listen(t, isolatedApp);
        const admin = await account();
        assert.equal((await sync(admin.token)).status, 201);
        await errorCode(request(sandbox, '/admin', { token: customer.token }), 403, 'FORBIDDEN');
        await owner.query(`UPDATE public.usuarios SET id_rol =
            (SELECT id_rol FROM public.roles WHERE nombre = 'ADMINISTRADOR') WHERE firebase_uid = $1`, [admin.uid]);
        assert.equal((await request(sandbox, '/admin', { token: admin.token })).status, 204);
        assert.equal((await request(sandbox, '/owned', { token: customer.token })).status, 204);
        await errorCode(request(sandbox, '/owned', { token: admin.token }), 403, 'FORBIDDEN');
        assert.equal((await request(base, '/admin', { token: admin.token })).status, 404);
    });

    await t.test('deniega cuenta PostgreSQL deshabilitada, cuenta Firebase deshabilitada y token revocado', async () => {
        await owner.query('UPDATE public.usuarios SET estado = false WHERE firebase_uid = $1', [customer.uid]);
        await errorCode(me(customer.token), 403, 'ACCOUNT_DISABLED');
        await errorCode(sync(customer.token), 403, 'ACCOUNT_DISABLED');
        await errorCode(patch(customer.token, { telefono: '1' }), 403, 'ACCOUNT_DISABLED');

        const disabled = await account();
        await firebase.updateUser(disabled.uid, { disabled: true });
        await errorCode(sync(disabled.token), 403, 'ACCOUNT_DISABLED');

        const revoked = await account();
        await delay(1200);
        await firebase.revokeRefreshTokens(revoked.uid);
        await errorCode(sync(revoked.token), 401, 'TOKEN_REVOKED');
    });
});
