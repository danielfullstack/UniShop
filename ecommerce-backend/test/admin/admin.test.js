import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { deleteApp, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createApp } from '../../src/app.js';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { createImageAttestation } from '../../src/modules/imagenes/image.attestation.js';
import { imageKey, imageReference } from '../../src/modules/imagenes/image.reference.js';
import { sha256 } from '../../src/shared/hash.js';
import { demoImageSecret, simulatedImages, tinyImage } from '../support/image-storage.js';
import { createFirebaseTokenVerifier } from '../../src/integrations/firebaseAuth.js';

const corsOrigin = 'http://localhost:5173';

async function serve(t, options) {
    const server = createApp({ corsOrigin, logger: () => {}, ...options }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    return async (path, { method = 'GET', token, body, status = 200, code } = {}) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`, {
            method, body: body === undefined ? undefined : JSON.stringify(body),
            headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
        });
        const result = await response.json();
        assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(result)}`);
        if (code) assert.equal(result.error?.code, code);
        if (path.startsWith('/admin/')) assert.equal(response.headers.get('Cache-Control'), 'no-store');
        return result;
    };
}

test('administración con Firebase Auth Emulator y PostgreSQL aislado', async (t) => {
    const { NODE_ENV, FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST,
        UNISHOP_ADMIN_TEST_DATABASE_URL, UNISHOP_ADMIN_TEST_OWNER_URL } = process.env;
    assert.equal(NODE_ENV, 'test');
    assert.ok(FIREBASE_PROJECT_ID?.startsWith('demo-') && FIREBASE_AUTH_EMULATOR_HOST);
    assert.ok(UNISHOP_ADMIN_TEST_DATABASE_URL && UNISHOP_ADMIN_TEST_OWNER_URL);

    const setup = (connection, role) => {
        const config = readConfig({ NODE_ENV, FIREBASE_PROJECT_ID, FIREBASE_AUTH_EMULATOR_HOST, DATABASE_URL: connection });
        assert.equal(config.db.database, 'unishop_admin_test');
        assert.equal(config.db.user, role);
        assert.equal(config.db.host, '127.0.0.1');
        assert.notEqual(config.db.port, 5432);
        return config;
    };
    const appConfig = setup(UNISHOP_ADMIN_TEST_DATABASE_URL, 'unishop_admin_test_app');
    const ownerConfig = setup(UNISHOP_ADMIN_TEST_OWNER_URL, 'unishop_admin_test_owner');
    assert.equal(appConfig.db.port, ownerConfig.db.port);
    const database = createPool(appConfig.db);
    const owner = createPool(ownerConfig.db);
    t.after(() => Promise.all([database.end(), owner.end()]));
    const verifyToken = createFirebaseTokenVerifier(appConfig.firebase);
    const firebaseApp = getApp('unishop-auth');
    t.after(() => deleteApp(firebaseApp));
    const firebase = getAuth(firebaseApp);

    async function account(role, active = true) {
        const email = `admin-test-${randomBytes(6).toString('hex')}@example.invalid`;
        const password = randomBytes(24).toString('hex');
        const user = await firebase.createUser({ email, password, emailVerified: true });
        await owner.query(`INSERT INTO public.usuarios (nombre_completo,email,id_rol,firebase_uid,estado)
            SELECT 'Persona sintética', $1, id_rol, $2, $3 FROM public.roles WHERE nombre = $4`,
        [email, user.uid, active, role]);
        const response = await fetch(`http://${FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-only`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, returnSecureToken: true }),
        });
        assert.equal(response.status, 200);
        return (await response.json()).idToken;
    }

    const storage = simulatedImages();
    const request = await serve(t, { database, verifyToken, imageStorage: storage, imageSecret: demoImageSecret });
    const [token, customer, inactive] = await Promise.all([
        account('ADMINISTRADOR'), account('CLIENTE'), account('ADMINISTRADOR', false),
    ]);
    const admin = (path, options) => request('/admin' + path, { token, ...options });
    const input = { nombre: 'Teclado sintético', sku: 'ADMIN-SINTETICO', precio: '19.90', precioAnterior: '29.90',
        categoriaId: 1, marca: 'Pruebas', descripcion: 'Descripción sintética', stockMinimo: 4,
        caracteristicas: 'Cable USB', especificacionesTecnicas: { etiquetas: ['prueba'], ancho: 12 } };

    await t.test('www-authenticate, perfiles PostgreSQL y rechazo de escalamiento', async () => {
        await admin('/productos', { token: null, status: 401, code: 'AUTH_REQUIRED' });
        await admin('/categorias', { token: 'abc.def.ghi', status: 401, code: 'INVALID_TOKEN' });
        await admin('/productos', { token: customer, status: 403, code: 'FORBIDDEN' });
        await admin('/categorias', { token: inactive, status: 403, code: 'ACCOUNT_DISABLED' });
        await admin('/productos', { method: 'POST', token: customer, status: 403, body: { ...input, rol: 'ADMINISTRADOR' } });
        await admin('/productos', { method: 'POST', status: 400, body: { ...input, id_rol: 2 } });
        assert.equal((await admin('/categorias')).data.length, 8);
    });

    let category;
    await t.test('alta, edición, equivalencia de nombres y carrera de categorías', async () => {
        category = (await admin('/categorias', { method: 'POST', body: { nombre: '  Admin   Prueba ', descripcion: 'Sintética' }, status: 201 })).data;
        assert.equal(category.nombre, 'Admin Prueba');
        await admin('/categorias', { method: 'POST', body: { nombre: '  admin   PRUEBA ' }, status: 409, code: 'CATEGORY_CONFLICT' });
        const url = `/categorias/${category.id}`;
        const edited = (await admin(url, { method: 'PATCH', body: { version: category.version, descripcion: 'Editada' } })).data;
        assert.equal(edited.descripcion, 'Editada');
        await admin(url, { method: 'PATCH', body: { version: category.version, nombre: 'Obsoleta' }, status: 409, code: 'STALE_VERSION' });
        category = edited;
        const contenders = await Promise.allSettled([1, 2].map(() => admin('/categorias', {
            method: 'POST', body: { nombre: 'Categoría concurrente' }, status: 201,
        })));
        assert.equal(contenders.filter((r) => r.status === 'fulfilled').length, 1);
        assert.match(contenders.find((r) => r.status === 'rejected').reason.message, /CATEGORY_CONFLICT/);
    });

    let product;
    await t.test('alta en edición, validación y controles de stock', async () => {
        const nested = Array.from({ length: 20 }).reduce((value) => [value], 'nivel');
        for (const bad of [{ precio: '19.999' }, { precio: 0 }, { precioAnterior: -1 }, { stock: 4 },
            { estado: 'ACTIVO' }, { imagenes: ['https://example.invalid/a.png'] }, { especificacionesTecnicas: { _origen_catalogo: {} } }, { especificacionesTecnicas: { nested } }]) {
            await admin('/productos', { method: 'POST', body: { ...input, ...bad }, status: 400, code: 'INVALID_ADMIN_REQUEST' });
        }
        await admin('/productos', { method: 'POST', body: { ...input, categoriaId: 100000 }, status: 400, code: 'CATEGORY_NOT_FOUND' });
        product = (await admin('/productos', { method: 'POST', body: { ...input, categoriaId: category.id }, status: 201 })).data;
        assert.equal(product.estado, 'EN_EDICION');
        assert.equal(product.stock, 0);
        assert.equal(product.precio, 19.9);
        assert.equal(product.precioAnterior, 29.9);
        assert.equal(product.stockMinimo, 4);
        await admin('/productos', { method: 'POST', body: { ...input, sku: input.sku.toLowerCase() }, status: 409, code: 'SKU_CONFLICT' });
        const url = `/productos/${product.id}`;
        await admin(url, { method: 'PATCH', body: { version: product.version, stock: 9 }, status: 400 });
        await admin(url, { method: 'PATCH', body: { version: product.version, categoriaId: 100000 }, status: 400, code: 'CATEGORY_NOT_FOUND' });
        await request(url, { status: 404, code: 'PRODUCT_NOT_FOUND' });
        await admin('/productos/100000', { status: 404, code: 'ADMIN_NOT_FOUND' });
        assert.equal((await request('/productos')).meta.total, 0);
        await assert.rejects(owner.query('UPDATE public.productos SET id_categoria = $2 WHERE id_producto = $1', [product.id, 100000]),
            { code: '23503' });
    });

    await t.test('filtros y paginación parametrizados, edición con versión y datos internos preservados', async () => {
        const list = await admin(`/productos?estado=EN_EDICION&categoria=${category.id}&disponibilidad=agotado&q=pruebas&orden=nombre&limite=1`);
        assert.deepEqual(list.data.map(({ id }) => id), [product.id]);
        assert.deepEqual(list.meta, { pagina: 1, limite: 1, total: 1, paginas: 1 });
        assert.equal((await admin('/productos?estado=EN_EDICION&limite=1&pagina=2')).data.length, 0);
        assert.equal((await admin('/productos?q=' + encodeURIComponent("' OR 1=1 --"))).meta.total, 0);
        await admin('/productos?orden=desconocido', { status: 400, code: 'INVALID_ADMIN_REQUEST' });
        await owner.query(`UPDATE public.productos SET especificaciones_tecnicas =
            especificaciones_tecnicas || '{"_origen_catalogo":{"fuente":"sintetica"}}'::jsonb WHERE id_producto=$1`, [product.id]);
        const url = `/productos/${product.id}`;
        product = (await admin(url)).data;
        assert.equal(Object.hasOwn(product.especificacionesTecnicas, '_origen_catalogo'), false);
        const version = product.version;
        const replacements = ['Edición uno', 'Edición dos'];
        const results = await Promise.allSettled(replacements.map((nombre) => admin(url, {
            method: 'PATCH', body: { version, nombre, especificacionesTecnicas: { largo: 5 } },
        })));
        assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
        assert.match(results.find((r) => r.status === 'rejected').reason.message, /STALE_VERSION/);
        product = (await admin(url)).data;
        assert.ok(replacements.includes(product.nombre));
        assert.deepEqual(product.especificacionesTecnicas, { largo: 5 });
        assert.deepEqual((await owner.query(`SELECT especificaciones_tecnicas->'_origen_catalogo' AS marker
            FROM public.productos WHERE id_producto=$1`, [product.id])).rows[0].marker, { fuente: 'sintetica' });
    });

    await t.test('inventario autorizado, movimientos, filtros y alertas', async () => {
        const item = (await admin('/productos', { method: 'POST', status: 201, body: {
            ...input, nombre: 'Inventario sintético', sku: 'INVENTARIO-SINTETICO',
        } })).data;
        const path = `/inventario/productos/${item.id}/movimientos`;
        const record = (tipo, cantidad, version, options) => admin(path, {
            method: 'POST', status: 201, body: { tipo, cantidad, motivo: 'Prueba aislada', version }, ...options,
        });
        const alerts = async () => (await admin('/inventario/alertas')).data.filter((row) => row.id_producto === item.id);
        assert.equal((await alerts()).length, 1);
        await record('ENTRADA', 1, item.version, { token: null, status: 401 });
        await record('ENTRADA', 1, item.version, { token: customer, status: 403 });
        await record('ENTRADA', 1, item.version, { token: inactive, status: 403 });
        for (const [type, quantity] of [['ENTRADA', 0], ['SALIDA', -1], ['AJUSTE', 1.1], ['AJUSTE', 2147483648]]) {
            await record(type, quantity, item.version, { status: 400 });
        }
        for (const body of [{ motivo: ' ' }, { id_usuario: 1 }]) {
            await admin(path, { method: 'POST', status: 400,
                body: { tipo: 'ENTRADA', cantidad: 1, version: item.version, motivo: 'Prueba', ...body } });
        }
        const entry = (await record('ENTRADA', 8, item.version)).data;
        assert.equal(entry.stock_nuevo, 8);
        assert.equal(entry.tipo_movimiento, 'REPOSICION');
        assert.equal(entry.cantidad_movimiento, 8);
        assert.ok(entry.id_usuario);
        assert.equal((await alerts()).length, 0);
        await record('ENTRADA', 8, item.version, { status: 409, code: 'STALE_INVENTORY' });
        await record('SALIDA', 9, entry.version, { status: 409, code: 'INVENTORY_RANGE' });
        const exit = (await record('SALIDA', 4, entry.version)).data;
        assert.equal(exit.tipo_movimiento, 'AJUSTE');
        assert.equal(exit.stock_nuevo, 4);
        assert.equal((await alerts())[0].stock_detectado, 4);
        const zero = (await record('AJUSTE', 0, exit.version)).data;
        assert.equal(zero.stock_nuevo, 0);
        assert.equal((await alerts()).length, 1);
        const list = (await admin('/inventario?q=Inventario-sintetico&disponibilidad=AGOTADO&limite=1')).data;
        assert.equal(list[0].id_producto, item.id);
        assert.equal(list[0].version, zero.version);
        assert.ok((await admin(`/inventario?q=${encodeURIComponent(list[0].categoria)}`)).meta.total >= 1);
        assert.ok((await admin('/inventario/indicadores')).data.agotados >= 1);
        await record('AJUSTE', 0, zero.version, { status: 409, code: 'INVENTORY_UNCHANGED' });
        const competing = await Promise.allSettled([
            record('ENTRADA', 5, zero.version),
            record('ENTRADA', 5, zero.version),
        ]);
        assert.equal(competing.filter((result) => result.status === 'fulfilled').length, 1);
        assert.match(competing.find((result) => result.status === 'rejected').reason.message, /STALE_INVENTORY/);
        const winner = competing.find((result) => result.status === 'fulfilled').value.data;
        assert.equal(winner.stock_nuevo, 5);
        assert.equal((await alerts()).length, 0);
        const history = await admin(path + '?limite=3');
        assert.equal(history.meta.total, 4);
        assert.equal(history.data[0].id_movimiento, winner.id_movimiento);
        await admin(path, { method: 'DELETE', status: 404 });

        // Fail the last write on the disposable database to prove both earlier writes roll back.
        assert.ok(Number.isInteger(item.id));
        await owner.query(`ALTER TABLE public.alertas_stock ADD CONSTRAINT test_alert_failure
            CHECK (id_producto <> ${item.id}) NOT VALID`);
        try {
            await record('AJUSTE', 0, winner.version, { status: 500 });
        } finally {
            await owner.query('ALTER TABLE public.alertas_stock DROP CONSTRAINT test_alert_failure');
        }
        assert.equal((await admin(path)).meta.total, 4);
        const unchanged = (await admin(`/productos/${item.id}`)).data;
        assert.equal(unchanged.stock, 5);
        assert.equal(unchanged.version, winner.version);
        assert.equal((await alerts()).length, 0);

        const edited = (await admin(`/productos/${item.id}`, { method: 'PATCH',
            body: { version: winner.version, stockMinimo: 5 } })).data;
        assert.equal((await alerts()).length, 1);
        await admin(`/productos/${item.id}`, { method: 'PATCH',
            body: { version: edited.version, stockMinimo: 4 } });
        assert.equal((await alerts()).length, 0);
    });

    await t.test('publicación explícita, controles de referencia y desactivación', async () => {
        const url = `/productos/${product.id}`;
        const update = (estado, status, code) => admin(url + '/estado', {
            method: 'PATCH', body: { version: product.version, estado }, status, code,
        });
        await update('INACTIVO', 409, 'INVALID_PRODUCT_TRANSITION');
        await update('ACTIVO', 409, 'PUBLICATION_REQUIREMENTS');
        const addImage = (image) => owner.query(`INSERT INTO public.imagenes_producto (id_producto,url) VALUES ($1,$2)
            ON CONFLICT (id_producto,orden) DO UPDATE SET url=excluded.url`, [product.id, image]);
        await addImage('https://images.example.invalid/externa.webp');
        await update('ACTIVO', 409, 'PUBLICATION_REQUIREMENTS');
        const key = imageKey(product.id, randomUUID());
        const data = await tinyImage('red');
        const attest = createImageAttestation(storage.bucket, demoImageSecret);
        const uploaded = await storage.put(key, data, attest.attest(key, { data, type: 'image/png', width: 16, height: 8 },
            sha256(data), sha256(data)));
        await addImage(imageReference(storage.bucket, key, uploaded.generation));
        const withoutApproval = await serve(t, { database, verifyToken });
        await withoutApproval('/admin' + url + '/estado', { token, method: 'PATCH',
            body: { version: product.version, estado: 'ACTIVO' }, status: 409, code: 'PUBLICATION_REQUIREMENTS' });
        product = (await admin(url, { method: 'PATCH', body: { version: product.version, descripcion: null } })).data;
        await update('ACTIVO', 409, 'PUBLICATION_REQUIREMENTS');
        product = (await admin(url, { method: 'PATCH', body: { version: product.version, descripcion: 'Completa' } })).data;
        storage.fault.stat = true;
        try {
            await update('ACTIVO', 503, 'IMAGE_STORAGE_UNAVAILABLE');
            assert.equal((await admin(url)).data.estado, 'EN_EDICION');
        } finally {
            storage.fault.stat = false;
        }
        product = (await update('ACTIVO', 200)).data;
        const beforeStock = product;
        const movement = (await admin(`/inventario/productos/${product.id}/movimientos`, { method: 'POST', status: 201,
            body: { tipo: 'ENTRADA', cantidad: 1, motivo: 'Publicación sintética', version: product.version } })).data;
        const adjust = (await admin(`/inventario/productos/${product.id}/movimientos`, { method: 'POST', status: 201,
            body: { tipo: 'AJUSTE', cantidad: 0, motivo: 'Inventario agotado', version: movement.version } })).data;
        await admin(url + '/estado', { method: 'PATCH', status: 409, code: 'STALE_VERSION',
            body: { version: beforeStock.version, estado: 'INACTIVO' } });
        product = (await admin(url)).data;
        assert.equal(product.version, adjust.version);
        assert.equal((await request(url)).data.stock, 0);
        assert.equal(product.estado, 'ACTIVO');
        assert.equal((await request(url)).data.id, String(product.id));
        await admin(url, { method: 'PATCH', body: { version: product.version, sku: 'CAMBIO-ACTIVO' }, status: 409, code: 'ACTIVE_PRODUCT_FIELDS' });
        await update('ACTIVO', 409, 'INVALID_PRODUCT_TRANSITION');
        product = (await update('INACTIVO', 200)).data;
        assert.equal(product.estado, 'INACTIVO');
        await request(url, { status: 404, code: 'PRODUCT_NOT_FOUND' });
        product = (await update('ACTIVO', 200)).data;
        assert.equal(product.estado, 'ACTIVO');
        await admin(url, { method: 'DELETE', status: 404 });
        await admin(`/categorias/${category.id}`, { method: 'DELETE', status: 404 });
    });
});

test('caída PostgreSQL durante la resolución de perfil se sanitiza en la API administrativa', async (t) => {
    const database = { async query() {
        throw Object.assign(new Error('detalle privado del servidor'), { code: 'ECONNREFUSED' });
    } };
    const request = await serve(t, { database, verifyToken: async () => ({ uid: 'sintetico' }) });
    const result = await request('/admin/productos', { token: 'abc.def.ghi', status: 503, code: 'ADMIN_UNAVAILABLE' });
    assert.doesNotMatch(JSON.stringify(result), /privado/);
});
