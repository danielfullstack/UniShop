import assert from 'node:assert/strict';
import test from 'node:test';
import { inventoryReport } from '../../scripts/catalogo/report.js';

test('resume el inventario sin exponer referencias privadas de Storage', () => {
    const documents = [
        { id: 'doc-1', data: {
            nombre: 'Producto sintético', sku: ' demo ', categoria: 'Teclados', activo: true,
            marca: ' Marca ', precio: 'S/ 19,50', stock: '7', descripcion: 'Texto sintético',
            etiquetas: ['oferta'], especificacionesTecnicas: { puerto: 'USB' },
            imagenUrl: 'https://firebasestorage.googleapis.com/img?token=marcador-prueba-privado',
            imagenes: ['https://catalogo.example.invalid/2'],
        } },
        { id: 'doc-2', data: { estado: 'INACTIVO', stock: 0, precio: 20 } },
    ];
    const report = inventoryReport(documents, [
        { firestore_id: 'doc-1', estado: 'candidato', motivos: [] },
        { firestore_id: 'doc-2', estado: 'rechazado', motivos: ['SKU_OBLIGATORIO_O_INVALIDO'] },
    ]);
    assert.deepEqual(report.resumen.estados, { activo: 1, inactivo: 1, en_edicion: 0, sin_estado_interpretable: 0 });
    assert.deepEqual(report.resumen.precio_pen, { min: 19.5, max: 20 });
    assert.equal(report.resumen.sin_sku, 1);
    assert.equal(report.resumen.con_galeria, 1);
    assert.equal(report.resumen.con_especificaciones, 1);
    assert.deepEqual(report.productos[0].normalizaciones, ['sku', 'precio', 'stock', 'categoria', 'marca']);
    assert.equal(report.productos[0].estado_inicial, 'EN_EDICION');
    assert.equal(report.productos[0].categoria_normalizada, 'teclados');
    assert.deepEqual(report.productos[0].imagenes.map(({ orden }) => orden), [1, 2]);
    assert.ok(!JSON.stringify(report).includes('marcador-prueba-privado'));
});
