import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { deleteApp, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createApp } from '../../src/app.js';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { createFirebaseTokenVerifier } from '../../src/integrations/firebaseAuth.js';
import { imageKey, imageReference } from '../../src/modules/imagenes/image.reference.js';
import { demoImageSecret, simulatedImages, tinyImage } from '../support/image-storage.js';

test('galería con PostgreSQL y Firebase Auth Emulator aislados, Storage simulado', async (t) => {
    const { NODE_ENV, FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST,
        UNISHOP_IMAGES_TEST_APP_URL, UNISHOP_IMAGES_TEST_OWNER_URL } = process.env;
    assert.equal(NODE_ENV, 'test');
    assert.ok(FIREBASE_PROJECT_ID?.startsWith('demo-') && /^127\.0\.0\.1:\d+$/.test(FIREBASE_AUTH_EMULATOR_HOST));
    const isolatedConfig = (url, user) => {
        assert.ok(url);
        const config = readConfig({ NODE_ENV, FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST, DATABASE_URL: url });
        assert.equal(config.db.database, 'unishop_images_test');
        assert.equal(config.db.host, '127.0.0.1');
        assert.notEqual(config.db.port, 5432);
        assert.equal(config.db.user, user);
        return config;
    };
    const config = isolatedConfig(UNISHOP_IMAGES_TEST_APP_URL, 'unishop_images_test_app');
    const ownerConfig = isolatedConfig(UNISHOP_IMAGES_TEST_OWNER_URL, 'unishop_images_test_owner');
    assert.equal(ownerConfig.db.port, config.db.port);
    const owner = createPool(ownerConfig.db);
    const pool = createPool(config.db);
    t.after(() => Promise.all([owner.end(), pool.end()]));
    const verifyToken = createFirebaseTokenVerifier(config.firebase);
    const firebaseApp = getApp('unishop-auth');
    const auth = getAuth(firebaseApp);
    t.after(() => deleteApp(firebaseApp));

    async function account(role, active = true) {
        const password = randomBytes(24).toString('hex');
        const email = `storage-test-${randomUUID()}@example.invalid`;
        const user = await auth.createUser({ email, password, emailVerified: true });
        await owner.query(`INSERT INTO public.usuarios (nombre_completo,email,id_rol,firebase_uid,estado)
            SELECT 'Cuenta sintética',$1,id_rol,$2,$3 FROM public.roles WHERE nombre=$4`, [email, user.uid, active, role]);
        const response = await fetch(`http://${FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-only`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, returnSecureToken: true }),
        });
        assert.equal(response.status, 200);
        return (await response.json()).idToken;
    }

    const storage = simulatedImages();
    const sqlFault = { insert: false, ambiguousCommit: false, read: false };
    let beforeReferenceLock;
    const database = {
        query(...args) {
            if (sqlFault.read) throw Object.assign(new Error('Detalle privado PostgreSQL'), { code: 'ECONNREFUSED' });
            return pool.query(...args);
        },
        async connect() {
            const client = await pool.connect();
            return {
                release: client.release.bind(client),
                async query(...args) {
                    if (sqlFault.insert && args[0].includes('INSERT INTO public.imagenes_producto')) {
                        throw Object.assign(new Error('Detalle privado PostgreSQL'), { code: 'ECONNREFUSED' });
                    }
                    if (args[0].startsWith('LOCK TABLE public.imagenes_producto')) beforeReferenceLock?.();
                    const result = await client.query(...args);
                    if (sqlFault.ambiguousCommit && args[0] === 'COMMIT') {
                        sqlFault.ambiguousCommit = false;
                        throw Object.assign(new Error('Conexión interrumpida tras confirmar'), { code: 'ECONNRESET' });
                    }
                    return result;
                },
            };
        },
    };
    const server = createApp({
        database, verifyToken, imageStorage: storage, imageSecret: demoImageSecret, imageLimit: 3,
        corsOrigin: config.corsOrigin, logger: () => {},
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const root = `http://127.0.0.1:${server.address().port}/api/v1`;
    const [admin, client, inactive] = await Promise.all([
        account('ADMINISTRADOR'), account('CLIENTE'), account('ADMINISTRADOR', false),
    ]);

    async function call(path, { method = 'GET', token = admin, body, bytes, type, idempotencyKey } = {}) {
        return fetch(root + path, { method, body: bytes ?? (body ? JSON.stringify(body) : undefined),
            headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }),
                ...(type && { 'Content-Type': type }), ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }) } });
    }
    async function result(pending, status = 200, code) {
        const response = await pending;
        const payload = await response.json();
        assert.equal(response.status, status, JSON.stringify(payload));
        if (code) assert.equal(payload.error?.code, code);
        return payload.data ?? payload;
    }
    const product = (sku) => result(call('/admin/productos', {
        method: 'POST', body: { nombre: `Producto sintético ${sku}`, sku, precio: '15.90', descripcion: 'Imagen sintética', categoriaId: 1 },
    }), 201);
    const front = await product('STORAGE-FRENTE');
    const other = await product('STORAGE-OTRO');
    const fail = await product('STORAGE-FALLOS');
    const base = (item) => `/admin/productos/${item.id}/imagenes`;
    const upload = (item, bytes, idempotencyKey = randomUUID(), type = 'image/png', token = admin) =>
        call(base(item), { method: 'POST', bytes, type, idempotencyKey, token });
    const gallery = (item) => result(call(base(item)));
    const changeState = async (item, estado, status = 200, code) => {
        const current = await result(call(`/admin/productos/${item.id}`));
        return result(call(`/admin/productos/${item.id}/estado`, {
            method: 'PATCH', body: { version: current.version, estado },
        }), status, code);
    };
    const red = await tinyImage('red');
    const green = await tinyImage('green', 'webp');
    const blue = await tinyImage('blue', 'jpeg');

    await t.test('roles, MIME real, tamaño, dimensiones, archivos dañados y producto inexistente', async () => {
        await result(upload(front, red, randomUUID(), 'image/png', null), 401, 'AUTH_REQUIRED');
        await result(upload(front, red, randomUUID(), 'image/png', client), 403, 'FORBIDDEN');
        await result(upload(front, red, randomUUID(), 'image/png', inactive), 403, 'ACCOUNT_DISABLED');
        await result(upload(front, red, '../escape'), 400, 'INVALID_GALLERY_REQUEST');
        await result(upload(front, red, randomUUID(), 'image/webp'), 415, 'IMAGE_TYPE');
        await result(upload(front, Buffer.from('<svg/>'), randomUUID(), 'image/svg+xml'), 415, 'IMAGE_TYPE');
        await result(upload(front, Buffer.from('<html>'), randomUUID(), 'image/png'), 415, 'IMAGE_TYPE');
        await result(upload(front, red.subarray(0, 18)), 422, 'IMAGE_INVALID');
        await result(upload(front, Buffer.alloc(5 * 1024 * 1024 + 1)), 413, 'PAYLOAD_TOO_LARGE');
        await result(upload(front, await tinyImage('red', 'png', 4097)), 422, 'IMAGE_DIMENSIONS');
        await result(upload({ id: 100000 }, red), 404, 'ADMIN_NOT_FOUND');
        assert.equal(storage.objects.size, 0);
    });

    let first;
    let second;
    let foreign;
    await t.test('carga JPEG, PNG y WebP, concurrencia idempotente, estado y vista previa protegida', async () => {
        const key = randomUUID();
        const responses = await Promise.all([upload(front, red, key), upload(front, red, key)]);
        assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 201]);
        first = (await responses[0].json()).data;
        assert.equal((await gallery(front)).imagenes.length, 1);
        const status = await result(call(base(front) + '/cargas/' + key));
        assert.deepEqual(status, { estado: 'VINCULADA', idImagen: first.id });
        await result(upload(front, red), 409, 'IMAGE_DUPLICATE');
        await result(upload(front, green, key, 'image/webp'), 409, 'IMAGE_UPLOAD_CONFLICT');
        second = await result(upload(front, green, randomUUID(), 'image/webp'), 201);
        await result(upload(front, blue, randomUUID(), 'image/jpeg'), 201);
        await result(upload(front, await tinyImage('violet')), 409, 'GALLERY_LIMIT');
        foreign = await result(upload(other, blue, randomUUID(), 'image/jpeg'), 201);
        const stored = (await gallery(front)).imagenes[0];
        assert.equal(stored.principal, true);
        const view = await call(stored.archivo);
        assert.equal(view.headers.get('content-type'), 'image/png');
        assert.equal(view.headers.get('cache-control'), 'no-store');
        assert.ok((await view.arrayBuffer()).byteLength > 0);
        await result(call(stored.archivo, { token: client }), 403, 'FORBIDDEN');
        await result(call(`/productos/${front.id}/imagenes/${first.id}/archivo`, { token: null }), 404, 'IMAGE_NOT_FOUND');
    });

    await t.test('reordenamiento, principal, concurrencia y catálogo público sin revelar referencias', async () => {
        const current = await gallery(front);
        const ids = current.imagenes.map((row) => row.id);
        const reorder = (values) => call(base(front) + '/orden', {
            method: 'PATCH', body: { revision: current.revision, ids: values },
        });
        await result(reorder([ids[0], ids[0], foreign.id]), 400, 'INVALID_GALLERY_ORDER');
        await result(call(base(front) + '/' + second.id + '/principal',
            { method: 'PATCH', body: { revision: current.revision } }));
        assert.equal((await gallery(front)).imagenes[0].id, second.id);
        await result(reorder(ids), 409, 'GALLERY_STALE');
        await changeState(front, 'ACTIVO');
        const detail = await result(call(`/productos/${front.id}`, { token: null }));
        assert.equal(detail.imagen, `/productos/${front.id}/imagenes/${second.id}/archivo`);
        assert.doesNotMatch(JSON.stringify(detail), /gs:\/\/|token=|example.invalid/);
        const image = await call(detail.imagen, { token: null });
        assert.equal(image.status, 200);
        assert.equal(image.headers.get('content-type'), 'image/webp');
        await result(call(`/productos/${front.id}/imagenes/${foreign.id}/archivo`, { token: null }), 404, 'IMAGE_NOT_FOUND');
    });

    await t.test('eliminación de imagen propia, conservación de principal activa y prohibición de borrar archivos ajenos', async () => {
        let current = await gallery(front);
        const remove = (imageId) => call(base(front) + '/' + imageId, {
            method: 'DELETE', body: { revision: current.revision },
        });
        const before = storage.objects.size;
        await result(remove(foreign.id), 404, 'IMAGE_NOT_FOUND');
        assert.equal(storage.objects.size, before);
        const unique = (await gallery(other)).imagenes[0];
        await owner.query('INSERT INTO public.imagenes_producto (id_producto,url,orden) VALUES ($1,$2,2)',
            [other.id, 'https://example.invalid/legacy-not-approved.png']);
        await changeState(other, 'ACTIVO');
        const otherGallery = await gallery(other);
        await result(call(base(other) + '/' + unique.id, {
            method: 'DELETE', body: { revision: otherGallery.revision },
        }), 409, 'ACTIVE_IMAGE_REQUIRED');
        for (const row of current.imagenes.slice(1)) current = await result(remove(row.id));
        assert.equal(current.imagenes.length, 1);
        await result(remove(current.imagenes[0].id), 409, 'ACTIVE_IMAGE_REQUIRED');
        assert.ok(storage.removed.every((key) => key.startsWith(`productos/${front.id}/`)));
        const retired = storage.removed[0].split('/').at(-1);
        assert.equal((await result(call(base(front) + '/cargas/' + retired))).estado, 'RETIRADA');
        await result(upload(front, red, retired), 409, 'IMAGE_UPLOAD_RETIRED');
        storage.fault.stat = true;
        assert.equal((await changeState(front, 'INACTIVO')).estado, 'INACTIVO');
        await changeState(front, 'ACTIVO', 503, 'IMAGE_STORAGE_UNAVAILABLE');
        storage.fault.stat = false;
    });

    await t.test('borrado y reconciliación conservan un alias HTTPS insertado concurrentemente', async () => {
        const source = await product('STORAGE-ALIAS-A');
        const destination = await product('STORAGE-ALIAS-B');
        const id = randomUUID();
        const key = imageKey(source.id, id);
        const linked = await result(upload(source, red, id), 201);
        const record = storage.objects.get(key);
        record.data.timeCreated = '2000-01-01T00:00:00Z';
        const url = `https://storage.googleapis.com/download/storage/v1/b/${storage.bucket}/o/${encodeURIComponent(key)}?alt=media&generation=${record.data.generation}`;
        const writer = await owner.connect();
        try {
            await writer.query('BEGIN');
            await writer.query('INSERT INTO public.imagenes_producto(id_producto,url,orden) VALUES($1,$2,1)', [destination.id, url]);
            const lockReached = new Promise((resolve) => { beforeReferenceLock = resolve; });
            const deleting = call(base(source) + '/' + linked.id, { method: 'DELETE', body: { revision: linked.revision } });
            await Promise.race([lockReached, deleting.then(() => { throw new Error('Terminó sin bloquear las referencias.'); })]);
            await writer.query('COMMIT');
            assert.equal((await result(deleting)).imagenes.length, 0);
            assert.ok(storage.objects.has(key));
        } finally {
            beforeReferenceLock = undefined;
            await writer.query('ROLLBACK');
            writer.release();
        }
        assert.deepEqual((await result(call(base(source) + '/reconciliacion'))).candidatos, []);
        const cleanup = () => call(base(source) + '/reconciliacion/' + id, {
            method: 'DELETE', body: { generacion: record.data.generation },
        });
        await result(cleanup(), 409, 'IMAGE_REFERENCED');
        await owner.query(`UPDATE public.imagenes_producto SET url=$2 WHERE id_producto=$1`,
            [destination.id, `gs://${storage.bucket}/${key}#${BigInt(record.data.generation) - 1n}`]);
        assert.deepEqual(await result(cleanup()), { estado: 'ELIMINADO' });
    });

    await t.test('compensación conserva una referencia ambigua de otro producto', async () => {
        const source = await product('STORAGE-COMP-A');
        const destination = await product('STORAGE-COMP-B');
        const id = randomUUID();
        const key = imageKey(source.id, id);
        const put = storage.put;
        storage.put = async (...args) => {
            const data = await put(...args);
            await owner.query('INSERT INTO public.imagenes_producto(id_producto,url,orden) VALUES($1,$2,1)',
                [destination.id, `https://firebasestorage.googleapis.com/v0/b/${storage.bucket}/o/${encodeURIComponent(key)}?generation=42&generation=43`]);
            return data;
        };
        try {
            sqlFault.insert = true;
            await result(upload(source, red, id), 503, 'ADMIN_UNAVAILABLE');
            assert.ok(storage.objects.has(key));
            assert.equal((await gallery(source)).imagenes.length, 0);
        } finally {
            storage.put = put;
            sqlFault.insert = false;
        }
    });

    await t.test('fallos, compensación, COMMIT ambiguo y detección dry-run de huérfanos', async () => {
        const key = randomUUID();
        storage.fault.put = true;
        await result(upload(fail, red, key), 503, 'IMAGE_STORAGE_UNAVAILABLE');
        storage.fault.put = false;
        storage.fault.afterPut = true;
        await result(upload(fail, red, key), 503, 'IMAGE_STORAGE_UNAVAILABLE');
        storage.fault.afterPut = false;
        assert.equal(storage.objects.has(imageKey(fail.id, key)), false);
        sqlFault.insert = true;
        await result(upload(fail, red, key), 503, 'ADMIN_UNAVAILABLE');
        sqlFault.insert = false;
        assert.equal(storage.objects.has(imageKey(fail.id, key)), false);
        assert.equal((await gallery(fail)).imagenes.length, 0);

        sqlFault.ambiguousCommit = true;
        await result(upload(fail, red, key), 503, 'ADMIN_UNAVAILABLE');
        assert.equal(storage.objects.has(imageKey(fail.id, key)), true);
        assert.equal((await result(call(base(fail) + '/cargas/' + key))).estado, 'VINCULADA');
        const linked = await result(upload(fail, red, key));
        const record = storage.objects.get(imageKey(fail.id, key));
        record.data.timeCreated = '2000-01-01T00:00:00Z';
        storage.fault.remove = true;
        const deleted = await result(call(base(fail) + '/' + linked.id, {
            method: 'DELETE', body: { revision: linked.revision },
        }));
        storage.fault.remove = false;
        assert.equal(deleted.limpiezaPendiente, true);
        assert.equal(deleted.imagenes.length, 0);
        const deletedBeforeScan = storage.removed.length;
        const dry = await result(call(base(fail) + '/reconciliacion'));
        assert.equal(dry.soloLectura, true);
        assert.equal(dry.candidatos[0].cargaId, key);
        assert.equal(storage.removed.length, deletedBeforeScan);
        assert.equal(storage.objects.has(imageKey(fail.id, key)), true);
        await owner.query(`INSERT INTO public.imagenes_producto(id_producto,url,orden) VALUES($1,$2,1)`,
            [fail.id, imageReference(storage.bucket, record.data.name, record.data.generation)]);
        assert.equal((await result(call(base(fail) + '/reconciliacion'))).candidatos.length, 0);
        const retry = () => call(base(fail) + '/reconciliacion/' + key, {
            method: 'DELETE', body: { generacion: record.data.generation },
        });
        await result(retry(), 409, 'IMAGE_REFERENCED');
        await owner.query('DELETE FROM public.imagenes_producto WHERE id_producto=$1', [fail.id]);
        assert.deepEqual(await result(retry()), { estado: 'ELIMINADO' });
        assert.deepEqual(await result(retry()), { estado: 'SIN_ARCHIVO' });
        assert.equal(storage.objects.has(imageKey(fail.id, key)), false);
        sqlFault.read = true;
        await result(call(base(fail)), 503, 'ADMIN_UNAVAILABLE');
        sqlFault.read = false;
    });
});
