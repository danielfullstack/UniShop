import assert from 'node:assert/strict';
import test from 'node:test';
import { createOrderService } from '../../src/modules/pedidos/order.service.js';

test('expone solo la tarifa de demostración configurada y conserva los métodos activos', async () => {
    const pool = { query: async (sql) => {
        assert.match(sql, /SELECT nombre FROM public\.metodos_pago WHERE activo/);
        return { rows: [{ nombre: 'STRIPE_SIMULADO' }, { nombre: 'PAYPAL_SIMULADO' }, { nombre: 'YAPE_SIMULADO' }] };
    } };
    const service = createOrderService(pool, true, { enabled: true, deliveryFee: '10.00' });
    assert.deepEqual(await service.options(), {
        habilitado: true, delivery: true, tarifaDelivery: '10.00',
        metodos: ['STRIPE_SIMULADO', 'PAYPAL_SIMULADO', 'YAPE_SIMULADO'],
    });
});

test('no anuncia tarifa ni métodos cuando el checkout simulado está apagado', async () => {
    const service = createOrderService({ query: async () => { throw new Error('No debe consultar métodos'); } }, true,
        { enabled: false, deliveryFee: '10.00' });
    assert.deepEqual(await service.options(), {
        habilitado: false, delivery: true, tarifaDelivery: null, metodos: [],
    });
});
