import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { importInventory, inspectInventory } from '../../scripts/catalogo/importer.js';

const makeProduct = (id, data = {}) => ({
    id, data: {
        sku: id, nombre: id, marca: '  Marca  Test  ', categoria: '  teclaDOS ', precio: 'S/ 20,75', stock: '7',
        descripcion: 'Descripción sintética', caracteristicas: 'Diseño de prueba',
        especificacionesTecnicas: { cable: 'USB', dimensiones: { ancho: 10 } }, etiquetas: ['Oferta'],
        imagenUrl: 'https://catalogo.example.invalid/primera.svg',
        imagenes: ['gs://demo-unishop.appspot.com/segunda.svg', 'https://catalogo.example.invalid/primera.svg'],
        ...data,
    },
});
const connect = (value, user) => {
    assert.ok(value, 'Configura las URL de la base aislada.');
    const { db } = readConfig({ NODE_ENV: 'test', DATABASE_URL: value });
    assert.equal(db.database, 'unishop_catalog_test');
    assert.equal(db.user, user);
    assert.ok(['127.0.0.1', 'localhost', '::1'].includes(db.host));
    return createPool(db);
};

async function serve(t, database) {
    const app = createApp({ database, corsOrigin: 'http://localhost:5173', logger: () => {} });
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve) => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}/api/v1`;
}

test('inventario marca campos faltantes y detecta SKU duplicado tras normalizar', () => {
    const statuses = inspectInventory([
        makeProduct('a', { sku: 'b  ' }), makeProduct('b'), makeProduct('c', { precio: 0, stock: -1, nombre: '' }),
    ]);
    assert.ok(statuses.slice(0, 2).every((row) => row.motivos.includes('SKU_DUPLICADO_ORIGEN')));
    assert.deepEqual(statuses[2].motivos, ['NOMBRE_OBLIGATORIO_O_INVALIDO', 'PRECIO_OBLIGATORIO_O_INVALIDO',
        'STOCK_OBLIGATORIO_O_INVALIDO']);
    assert.ok(inspectInventory([makeProduct('assets', { imagenes: ['http://ejemplo.invalid/x'] })])[0]
        .motivos.includes('IMAGEN_INVALIDA'));
});

test('catálogo e importación en PostgreSQL aislado', async (t) => {
    const owner = connect(process.env.CATALOG_TEST_OWNER_URL, 'unishop_catalog_test_owner');
    const app = connect(process.env.CATALOG_TEST_APP_URL, 'unishop_catalog_test_app');
    t.after(() => Promise.all([owner.end(), app.end()]));

    const products = [
        makeProduct('doc-teclado', { nombre: 'Teclado de prueba' }),
        makeProduct('doc-mouse', { nombre: 'Ratón de prueba', categoria: 'Mouse', stock: 0, precio: 30 }),
        makeProduct('doc-inactivo', { nombre: 'Reservado', precio: 12 }),
        makeProduct('doc-conflicto', { sku: 'EXISTENTE' }),
        makeProduct('doc-incompleto', { sku: '' }),
    ];
    const snapshot = { projectId: 'demo-unishop-catalog', documents: products };
    await owner.query(`INSERT INTO public.productos (id_categoria, id_estado_producto, sku, nombre, precio)
        VALUES (1, 3, 'EXISTENTE', 'Sintético sin vínculo', 12)`);
    const count = async (table) => (await owner.query(`SELECT count(*)::int AS count FROM public.${table}`)).rows[0].count;
    const before = await count('productos');
    const beforeImages = await count('imagenes_producto');
    const sequence = async () => (await owner.query('SELECT last_value, is_called FROM public.productos_id_producto_seq')).rows[0];
    const beforeSequence = await sequence();
    const simulated = await importInventory(owner, snapshot);
    assert.equal(simulated.filter((row) => row.estado === 'candidato').length, 3);
    assert.ok(simulated.find((row) => row.firestore_id === 'doc-conflicto').motivos.includes('SKU_OCUPADO_DESTINO'));
    assert.equal(await count('productos'), before);
    assert.equal(await count('imagenes_producto'), beforeImages);
    assert.deepEqual(await sequence(), beforeSequence);
    console.log('dry-run de solo lectura: filas, imágenes y secuencia intactas');

    const imported = await importInventory(owner, snapshot, { apply: true });
    const keys = Object.fromEntries(imported.filter((row) => row.estado === 'importado')
        .map((row) => [row.firestore_id, row.id_producto]));
    assert.equal(Object.keys(keys).length, 3);
    assert.equal(await count('productos'), before + 3);
    const again = await importInventory(owner, snapshot, { apply: true });
    for (const [key, value] of Object.entries(keys)) {
        assert.deepEqual(again.find((row) => row.firestore_id === key),
            { firestore_id: key, id_producto: value, estado: 'sin_cambios', motivos: [] });
    }
    assert.equal(await count('productos'), before + 3);
    assert.equal(await count('imagenes_producto'), beforeImages + 6);
    const drift = await importInventory(owner, {
        ...snapshot, documents: [makeProduct('doc-teclado', { nombre: 'Teclado de prueba', stock: 9 })],
    }, { apply: true });
    assert.equal(drift[0].estado, 'requiere_revision');
    assert.equal((await owner.query('SELECT stock FROM public.productos WHERE id_producto=$1', [keys['doc-teclado']])).rows[0].stock, 7);
    await assert.rejects(importInventory(owner, { ...snapshot, projectId: 'unishop-7be49' }, { apply: true }));

    await owner.query('UPDATE public.productos SET id_estado_producto = 2 WHERE id_producto = ANY($1::int[])',
        [[keys['doc-teclado'], keys['doc-mouse']]]);
    await owner.query('UPDATE public.productos SET precio_anterior = 29.90 WHERE id_producto = $1', [keys['doc-teclado']]);
    await owner.query(`INSERT INTO public.productos_relacionados
        (id_producto, id_producto_relacionado, id_tipo_relacion, activo)
        VALUES ($1, $2, 1, true), ($1, $3, 1, true), ($2, $1, 1, false)`,
    [keys['doc-teclado'], keys['doc-mouse'], keys['doc-inactivo']]);
    const base = await serve(t, app);
    const get = async (path, status = 200) => {
        const response = await fetch(base + path);
        assert.equal(response.status, status);
        return response.json();
    };
    const { data, meta } = await get('/productos?orden=precio_asc');
    const byName = data.map((row) => row.nombre);
    assert.deepEqual(byName, ['Teclado de prueba', 'Ratón de prueba']);
    assert.equal(meta.total, 2);
    assert.equal(data[0].stock, 7);
    assert.equal(data[0].precio, 20.75);
    assert.equal(data[0].precioAnterior, 29.90);
    assert.equal(data[1].precioAnterior, null);
    assert.equal(data[0].id, String(keys['doc-teclado']));
    assert.deepEqual(data[0].etiquetas, ['Oferta']);
    assert.deepEqual(data[0].especificacionesTecnicas.dimensiones, { ancho: 10 });
    assert.equal(data[0].descripcion, 'Descripción sintética');
    assert.equal(Object.hasOwn(data[0], 'firestore_id'), false);
    assert.equal(Object.hasOwn(data[0], 'stock_minimo'), false);
    assert.equal(Object.hasOwn(data[0], 'id_estado_producto'), false);

    assert.equal((await get('/productos?orden=precio_desc&pagina=2&limite=1')).data[0].id, data[0].id);
    assert.deepEqual((await get('/productos?pagina=3&limite=1')).meta, { pagina: 3, limite: 1, total: 2, paginas: 2 });
    for (const query of ['q=teclado', 'q=marca%20test&categoria=1', 'q=doc-teclado',
        'precioMin=20.75&precioMax=20.75', 'disponibilidad=disponible', 'oferta=true', 'etiqueta=oferta&categoria=1']) {
        assert.deepEqual((await get('/productos?' + query)).data.map((row) => row.id), [data[0].id], query);
    }
    const marca = encodeURIComponent(data[0].marca.toUpperCase());
    assert.deepEqual((await get('/productos?categoria=1&marca=' + marca)).data.map(({ id }) => id), [data[0].id]);
    const brandOptions = (await get('/marcas')).data;
    assert.deepEqual(brandOptions, [{ nombre: data[0].marca.trim() }]);
    const combined = await get('/productos?' + new URLSearchParams({
        q: 'teclado', categoria: '1', marca: data[0].marca.toUpperCase(), precioMin: '20',
        precioMax: '25', disponibilidad: 'disponible', oferta: 'true', orden: 'precio_desc', limite: '1',
    }));
    assert.deepEqual(combined.data.map(({ id }) => id), [data[0].id]);
    assert.deepEqual(combined.meta, { pagina: 1, limite: 1, total: 1, paginas: 1 });
    assert.deepEqual((await get('/productos/' + data[0].id)).data.relacionados.map(({ id }) => id), [data[1].id]);
    assert.deepEqual((await get('/productos/' + data[1].id)).data.relacionados, []);
    assert.equal((await get('/productos?disponibilidad=agotado')).data[0].stock, 0);
    assert.equal((await get('/productos?q=' + encodeURIComponent("' OR 1=1 --"))).data.length, 0);
    for (const path of ['/productos?orden=sql', '/productos?pagina=0', '/productos/01', '/productos/2147483648',
        '/productos?categoria=1&categoria=2', '/productos?precioMin=20&precioMax=10']) {
        assert.equal((await get(path, 400)).error.code, 'INVALID_CATALOG_QUERY');
    }
    assert.equal((await get('/productos/' + keys['doc-inactivo'], 404)).error.code, 'PRODUCT_NOT_FOUND');
    assert.equal((await get('/productos/999999', 404)).error.code, 'PRODUCT_NOT_FOUND');
    const detail = (await get('/productos/' + data[0].id)).data;
    assert.deepEqual(detail.imagenes, ['https://catalogo.example.invalid/primera.svg',
        'https://firebasestorage.googleapis.com/v0/b/demo-unishop.appspot.com/o/segunda.svg?alt=media']);
    assert.equal(detail.imagen, detail.imagenes[0]);
    assert.ok((await get('/categorias')).data.some((category) => category.nombre === 'Teclados'));
    assert.equal((await get('/health')).data.status, 'ok');
});

test('caída de PostgreSQL devuelve 503 genérico', async (t) => {
    const base = await serve(t, { async query() {
        throw Object.assign(new Error('detalle privado de conexión'), { code: 'ECONNREFUSED' });
    } });
    const response = await fetch(base + '/productos');
    assert.equal(response.status, 503);
    const payload = await response.json();
    assert.equal(payload.error.code, 'CATALOG_UNAVAILABLE');
    assert.equal(JSON.stringify(payload).includes('privado'), false);
});
