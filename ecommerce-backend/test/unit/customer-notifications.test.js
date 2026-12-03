import assert from 'node:assert/strict';
import test from 'node:test';
import { createOrderRepository } from '../../src/modules/pedidos/order.repository.js';

test('el feed del cliente se limita al usuario y a notificaciones de sus propios pedidos', async () => {
    let captured;
    const repository=createOrderRepository({query:async (sql,values)=>{
        captured={sql,values};
        return {rows:[]};
    }});
    await repository.customerNotifications(73,false,2);
    assert.deepEqual(captured.values,[73,false,20]);
    assert.match(captured.sql,/n\.id_usuario=\$1/);
    assert.match(captured.sql,/p\.id_usuario=n\.id_usuario/);
    assert.match(captured.sql,/n\.titulo<>'Lectura de alerta administrativa'/);
    assert.match(captured.sql,/n\.id_pedido IS NOT NULL/);
    assert.doesNotMatch(captured.sql,/ADMIN_FEED_V1/);
});
