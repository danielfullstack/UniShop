import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApp } from '../../src/app.js';
import { readConfig } from '../../src/config/env.js';
import { createPool } from '../../src/db/pool.js';
import { importOriginal } from '../../scripts/catalogo/import-original.js';

const file = new URL('../../database/catalogo-original/productos-918b605.json', import.meta.url);
const inventory = JSON.parse(readFileSync(file, 'utf8'));

test('el archivo coincide con la extracción reproducible de Git y propone ocho SKU únicos', () => {
    const generated = execFileSync(process.execPath, ['scripts/catalogo/recover-original.js'], { encoding: 'utf8' });
    assert.equal(generated, readFileSync(file, 'utf8'));
    assert.deepEqual(inventory.productos.map(({ precio, stock }) => [precio, stock]),
        [[3500, 5], [250, 18], [2200, 10], [120, 25], [400, 12], [950, 7], [650, 9], [480, 16]]);
    assert.deepEqual(inventory.productos.map(({ categoriaDestino }) => categoriaDestino),
        ['Computadoras', 'Audífonos', 'Celulares', 'Mouse', 'Teclados', 'Monitores', 'Muebles', 'Almacenamiento']);
    assert.equal(new Set(inventory.productos.map(({ sku }) => sku)).size, 8);
    assert.ok(inventory.productos.every((row) => row.descripcion && row.etiquetas.length &&
        row.imagen.startsWith('https://') && row.imagenesAprobadas.length === 0));
});

test('importación aislada sin 003 conserva los datos anteriores y el rol administrativo', async (t) => {
    assert.ok(process.env.CATALOG_ORIGINAL_TEST_URL);
    const { db } = readConfig({ NODE_ENV: 'test', DATABASE_URL: process.env.CATALOG_ORIGINAL_TEST_URL });
    assert.equal(db.database, 'unishop_original_test');
    assert.equal(db.user, 'unishop_original_test_owner');
    assert.ok(['127.0.0.1', 'localhost', '::1'].includes(db.host));
    const pool = createPool(db);
    t.after(() => pool.end());
    const rows = async (sql, values) => (await pool.query(sql, values)).rows;

    const previousProducts = await rows("SELECT * FROM public.productos WHERE sku LIKE 'FICTICIO-%' ORDER BY id_producto");
    const previousUsers = await rows('SELECT id_usuario, id_rol, estado FROM public.usuarios ORDER BY id_usuario');
    assert.equal(previousProducts.length, 24);
    assert.ok(previousUsers.some(({ id_rol, estado }) => id_rol === 2 && estado));
    assert.equal((await rows(`SELECT count(*)::int AS cols FROM pg_attribute WHERE attrelid='public.productos'::regclass
        AND attname='firestore_id' AND NOT attisdropped`))[0].cols, 0);

    const sequence = () => rows('SELECT last_value, is_called FROM public.productos_id_producto_seq');
    const before = await sequence();
    const dry = await importOriginal(pool, inventory);
    assert.equal(dry.filter(({ resultado }) => resultado === 'candidato').length, 8);
    assert.deepEqual(await sequence(), before);
    assert.equal((await rows('SELECT count(*)::int AS n FROM public.productos'))[0].n, 24);

    const invalid = structuredClone(inventory);
    invalid.productos[0].precio = 0;
    invalid.productos[0].stock = -1;
    const rejected = (await importOriginal(pool, invalid))[0];
    assert.equal(rejected.resultado, 'rechazado');
    assert.ok(rejected.motivos.includes('PRECIO_OBLIGATORIO_O_INVALIDO'));
    assert.ok(rejected.motivos.includes('STOCK_OBLIGATORIO_O_INVALIDO'));
    invalid.productos[0].sku = invalid.productos[1].sku;
    await assert.rejects(importOriginal(pool, invalid), /Inventario legado no reconocido/);


    const sample = structuredClone(inventory);
    sample.productos[0].imagenesAprobadas = ['https://test.example.invalid/original.svg'];
    const categoriesSql = readFileSync(new URL('../../database/catalogo-original/001_categorias_originales.sql', import.meta.url), 'utf8');
    const created = await importOriginal(pool, sample, { apply: true, categoriesSql });
    assert.equal(created.filter(({ resultado }) => resultado === 'importado').length, 8);
    const id = created[0].id_producto;
    assert.ok(created.every(({ id_producto }) => id_producto > 24));
    assert.deepEqual(await rows('SELECT url, orden FROM public.imagenes_producto WHERE id_producto=$1', [id]),
        [{ url: 'https://test.example.invalid/original.svg', orden: 1 }]);

    const imported = await rows(`SELECT p.sku, p.nombre, p.descripcion, p.precio, p.stock, p.marca, p.caracteristicas,
         p.especificaciones_tecnicas, c.nombre AS categoria, e.nombre AS estado
       FROM public.productos p JOIN public.categorias c USING(id_categoria)
       JOIN public.estados_producto e USING(id_estado_producto)
       WHERE p.sku LIKE 'UNISHOP-ORIG-%' ORDER BY p.sku`);
    for (const [index, row] of imported.entries()) {
        const original = inventory.productos[index];
        assert.equal(row.nombre, original.nombre);
        assert.equal(row.descripcion, original.descripcion);
        assert.equal(Number(row.precio), original.precio);
        assert.equal(row.stock, original.stock);
        assert.equal(row.categoria, original.categoriaDestino);
        assert.equal(row.estado, 'EN_EDICION');
        assert.equal(row.marca, null);
        assert.equal(row.caracteristicas, null);
        assert.deepEqual(row.especificaciones_tecnicas.etiquetas, original.etiquetas);
    }

    await rows('UPDATE public.productos SET precio=12.50, stock=31 WHERE id_producto=$1', [id]);
    const repeated = await importOriginal(pool, sample, { apply: true });
    assert.deepEqual(repeated.map((x) => x.resultado), Array(8).fill('sin_cambios'));
    assert.deepEqual(repeated.map((x) => x.id_producto), created.map((x) => x.id_producto));
    assert.deepEqual(await rows('SELECT precio,stock FROM public.productos WHERE id_producto=$1', [id]), [{ precio: '12.50', stock: 31 }]);
    assert.deepEqual(await rows("SELECT * FROM public.productos WHERE sku LIKE 'FICTICIO-%' ORDER BY id_producto"), previousProducts);
    assert.deepEqual(await rows('SELECT id_usuario,id_rol,estado FROM public.usuarios ORDER BY id_usuario'), previousUsers);
    assert.equal((await rows('SELECT count(*)::int AS n FROM public.imagenes_producto'))[0].n, 1);
    assert.equal((await rows('SELECT count(*)::int AS n FROM public.productos'))[0].n, 32);

    const app = createApp({ database: pool, corsOrigin: 'http://localhost:5173' });
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const fetchApi = (path) => fetch(`http://127.0.0.1:${server.address().port}/api/v1${path}`);
    try {
        assert.equal((await fetchApi(`/productos/${id}`)).status, 404);
        assert.equal((await (await fetchApi('/productos')).json()).meta.total, 24);
        assert.equal((await (await fetchApi('/categorias')).json()).data.length, 13);
        await rows('UPDATE public.productos SET id_estado_producto=2 WHERE id_producto=$1', [id]);
        const { data } = await (await fetchApi(`/productos/${id}`)).json();
        assert.equal(data.sku, created[0].sku);
        assert.equal(data.imagen, sample.productos[0].imagenesAprobadas[0]);
        assert.equal(Object.hasOwn(data.especificacionesTecnicas, '_origen_catalogo'), false);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }

    await rows(`INSERT INTO public.productos (id_categoria,id_estado_producto,sku,nombre,precio)
        VALUES (1,1,'UNISHOP-ORIG-001-COLISION','Control de colisión',1)`);
    await rows('UPDATE public.productos SET sku=$2 WHERE id_producto=$1', [id, 'SKU-MOVIDO-POR-ADMIN']);
    await rows("UPDATE public.productos SET sku='unishop-orig-001' WHERE sku='UNISHOP-ORIG-001-COLISION'");
    const conflict = (await importOriginal(pool, sample))[0];
    assert.equal(conflict.resultado, 'rechazado');
    assert.ok(conflict.motivos.includes('SKU_OCUPADO_DESTINO'));
});
