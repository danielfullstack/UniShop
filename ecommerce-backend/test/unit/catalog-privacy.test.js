import assert from 'node:assert/strict';
import test from 'node:test';
import { toCatalogProduct } from '../../src/modules/catalogo/catalogo.adapter.js';

test('el catálogo entrega rutas públicas para imágenes gestionadas y omite metadatos privados', () => {
    const key = 'productos/25/2ee4028d-777b-4feb-8773-c7dc0016b4ae';
    const product = toCatalogProduct({
        id_producto: 25,
        imagenes: [
            { id: 2, url: `gs://demo-store.appspot.com/${key}#123` },
            { id: 3, url: `https://firebasestorage.googleapis.com/v0/b/demo-store.appspot.com/o/${encodeURIComponent(key)}?alt=media` },
            { id: 4, url: 'https://example.invalid/example.png?generation=123' },
            { id: 5, url: 'https://example.invalid/example.png?token=synthetic' },
        ],
        especificaciones_tecnicas: {
            dimensiones: { ancho: 10, generation: '123', _interno: 'oculto' },
            acceso: { hmac: 'synthetic', clave: `gs://demo-store.appspot.com/${key}#123` },
            etiquetas: ['Accesorios'],
        },
    });
    assert.equal(product.imagen, '/productos/25/imagenes/2/archivo');
    assert.deepEqual(product.imagenes, [product.imagen]);
    assert.deepEqual(product.especificacionesTecnicas, {
        dimensiones: { ancho: 10 }, acceso: { clave: null }, etiquetas: ['Accesorios'],
    });
});
