import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';
import { readConfig } from '../../src/config/env.js';

test('checkout PostgreSQL con runtime restringido y datos descartables', async (t) => {
    assert.equal(process.env.NODE_ENV,'test');
    const settings = [process.env.UNISHOP_CMS_TEST_OWNER_URL,process.env.UNISHOP_CMS_TEST_APP_URL];
    for (const value of settings) {
        const uri = new URL(value);
        assert.equal(uri.hostname,'127.0.0.1');
        assert.equal(uri.port,'55461');
        assert.equal(uri.pathname,'/unishop_cms_nueva_test');
    }
    const [owner,pool] = settings.map((connectionString) => new pg.Pool({ connectionString }));
    const { checkout } = readConfig({
        NODE_ENV:'production', DATABASE_URL:settings[1], CORS_ORIGIN:'https://tienda.example.invalid',
        FIREBASE_PROJECT_ID:'unishop-production', CHECKOUT_SIMULATION_ENABLED:'true',
        CHECKOUT_PRODUCTION_DEMO_ENABLED:'true', CHECKOUT_SIMULATION_DELIVERY_FEE:'10.00',
    });
    const server = createApp({ database:pool, cmsCommercialEnabled:true, checkout,
        verifyToken: async (token) => ({ uid:`checkout-${token.split('.')[0]}` }), logger:() => {},
    }).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async () => { await new Promise((resolve) => server.close(resolve)); await Promise.all([pool.end(),owner.end()]); });
    const url = `http://127.0.0.1:${server.address().port}/api/v1`;
    async function call(path, { user='one',body,method=body ? 'POST' : 'GET',status=200,version } = {}) {
        const response = await fetch(url+path,{ method,headers:{
            ...(user && { Authorization:`Bearer ${user}.x.y` }),
            ...(body && { 'Content-Type':'application/json' }),
            ...(version && { 'If-Match': `"${version}"` }),
        },body:body && JSON.stringify(body) });
        const result = await response.json();
        assert.equal(response.status,status,JSON.stringify(result));
        return status < 400 ? result.data : result.error.code;
    }
    await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol)
        SELECT 'Cliente simulado', 'checkout-'||v.nombre||'@example.invalid','checkout-'||v.nombre,r.id_rol
        FROM (VALUES('one','CLIENTE'),('two','CLIENTE'),('admin','ADMINISTRADOR')) v(nombre,rol)
        JOIN public.roles r ON r.nombre=v.rol`);
    const products = await owner.query(`INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock,stock_minimo)
        SELECT 1,e.id_estado_producto,v.sku,'Ficticio de checkout',v.precio,v.stock,1
        FROM (VALUES('CHECKOUT-A',19.99,10),('CHECKOUT-B',100,1),('CHECKOUT-C',15.20,4)) v(sku,precio,stock)
        JOIN public.estados_producto e ON e.nombre='ACTIVO' RETURNING id_producto AS id,sku`);
    const [a,b,c] = ['CHECKOUT-A','CHECKOUT-B','CHECKOUT-C'].map((sku) => products.rows.find((row) => row.sku===sku).id);
    const pickup = { entrega:'RECOJO_EN_TIENDA' };
    const contact = { nombre:'Persona Sintética',correo:'checkout@example.invalid',telefono:'123456789' };
    const cart = (id,cantidad,user='one') => call(`/carrito/items/${id}`,{ user,body:{ cantidad } });
    const quote = (body=pickup,user='one') => call('/checkout/cotizar',{ user,body });
    const input = (summary,fields={}) => ({ ...pickup,...contact,huella:summary.huella,clave:randomUUID(),...fields });
    const pay = (order,body,user='one',status=200) => call(`/pedidos/${order.id}/pagos`,{ user,body,status });
    const stock = async (id) => (await owner.query('SELECT stock FROM public.productos WHERE id_producto=$1',[id])).rows[0].stock;
    const attempt = (aprobado,metodo='STRIPE_SIMULADO') => ({ clave:randomUUID(),metodo,aprobado });
    assert.equal(await call('/checkout',{ user:null,status:401 }), 'AUTH_REQUIRED');
    assert.deepEqual(await call('/checkout'), {
        habilitado:true, delivery:true, tarifaDelivery:'10.00',
        metodos:['STRIPE_SIMULADO','PAYPAL_SIMULADO','YAPE_SIMULADO'],
    });
    assert.equal(await call('/notificaciones',{ user:null,status:401 }), 'AUTH_REQUIRED');
    assert.equal(await call('/checkout/cotizar',{ body:pickup,status:409 }), 'EMPTY_CART');

    await t.test('vigencias, cupón, exactitud y dirección requerida', async () => {
        await cart(a,3);
        await owner.query(`INSERT INTO public.cupones(codigo,nombre,tipo_descuento,valor,compra_minima)
            VALUES('CHECK10','Prueba porcentual','PORCENTAJE',10,20)`);
        assert.equal(await call('/checkout/cotizar',{ body:{ ...pickup,cupon:'NONE' },status:409 }),'INVALID_COUPON');
        const promo = await owner.query(`INSERT INTO cms.cms_promociones
            (nombre,tipo,porcentaje,inicio,fin,estado,creado_por,actualizado_por)
            SELECT 'Prueba checkout','PORCENTAJE',20,now()-interval '1 hour',now()+interval '1 hour','HABILITADA',id_usuario,id_usuario
            FROM public.usuarios WHERE firebase_uid='checkout-admin' RETURNING id`);
        await owner.query('INSERT INTO cms.cms_promocion_productos VALUES($1,$2)',[promo.rows[0].id,a]);
        const summary = await quote({ entrega:'DELIVERY',cupon:'check10' });
        assert.equal(summary.ahorroProductos,'12.00');
        assert.equal(summary.subtotal,'47.97');
        assert.equal(summary.descuento,'4.80');
        assert.equal(summary.costo_envio,'10.00');
        assert.equal(summary.total,'53.17');
        assert.equal((await quote(pickup)).costo_envio,'0.00');
        const freeShipping=await owner.query(`INSERT INTO public.cupones(codigo,nombre,tipo_descuento,valor)
            VALUES('CHECKSHIP','Prueba envío gratis','ENVIO_GRATIS',0) RETURNING codigo`);
        assert.equal((await quote({entrega:'DELIVERY',cupon:freeShipping.rows[0].codigo})).costo_envio,'0.00');
        const delivery = input(summary,{ entrega:'DELIVERY',cupon:'check10' });
        await call('/pedidos',{ body:delivery,status:400 });
        await owner.query('UPDATE cms.cms_promociones SET fin=now() WHERE id=$1',[promo.rows[0].id]);
        assert.equal(await call('/pedidos',{ body:{ ...delivery,direccion:'Dirección sintética' },status:409 }),'QUOTE_CHANGED');
        assert.equal(await stock(a),10);
    });

    await t.test('idempotencia, rechazo, aislamiento, venta, carrito e historial', async () => {
        const body = input(await quote());
        const [order,repeated] = await Promise.all([call('/pedidos',{ body }),call('/pedidos',{ body })]);
        assert.equal(order.id,repeated.id);
        assert.equal(order.simulado,true);
        assert.ok((await call('/notificaciones',{ user:'one' })).items.some((entry)=>entry.id_pedido===order.id));
        assert.equal((await call('/notificaciones',{ user:'two' })).items.length,0);
        assert.deepEqual(await call('/checkout/recuperar',{ body:{ clave:body.clave } }),{ id:order.id });
        await call('/checkout/recuperar',{ user:'two',body:{ clave:body.clave },status:404 });
        assert.equal(order.total,'59.97');
        assert.equal(await call('/pedidos',{ body:{ ...body,nombre:'Distinto' },status:409 }),'ORDER_KEY_REUSED');
        assert.equal(await call(`/pedidos/${order.id}`,{ user:'two',status:404 }),'ORDER_NOT_FOUND');
        assert.equal(await call('/admin/pedidos',{ status:403 }),'FORBIDDEN');
        assert.equal(await call('/admin/pagos',{ status:403 }),'FORBIDDEN');
        assert.equal(await call(`/admin/pedidos/${order.id}/estado`,{
            method:'PATCH',body:{ estado:'PAGADO' },status:403,
        }),'FORBIDDEN');
        assert.equal(await pay(order,attempt(true),'two',404),'ORDER_NOT_FOUND');
        assert.equal(await pay(order,attempt(true,'STRIPE'),'one',400),'INVALID_CHECKOUT_INPUT');
        assert.equal(await pay(order,{ ...attempt(true),datosBancarios:{} },'one',400),'INVALID_CHECKOUT_INPUT');
        assert.equal((await call(`/pedidos/${order.id}`)).intentos.length,0);
        const rejected = attempt(false,'PAYPAL_SIMULADO');
        const declined = await pay(order,rejected);
        assert.equal(declined.intentos[0].estado,'RECHAZADO');
        assert.equal(declined.estado,'PENDIENTE');
        assert.equal((await pay(order,rejected)).intentos.length,1);
        assert.equal(await pay(order,{ ...rejected,aprobado:true },'one',409),'PAYMENT_KEY_REUSED');
        assert.equal(await stock(a),10);

        const current = await call('/carrito');
        await call(`/carrito/items/${a}`,{ method:'PUT',body:{ cantidad:1 },version:current.version });
        await cart(a,4);
        await cart(b,1);
        const approved = attempt(true,'YAPE_SIMULADO');
        const [confirmed,replayed] = await Promise.all([pay(order,approved),pay(order,approved)]);
        assert.equal(confirmed.estado,'PAGADO');
        assert.equal(replayed.intentos.length,2);
        assert.equal(await stock(a),7);
        const remaining = await call('/carrito');
        assert.deepEqual(remaining.items.map(({ id,cantidad })=>[id,cantidad]),[[a,4],[b,1]]);
        const sale = await owner.query('SELECT cantidad_movimiento FROM public.movimientos_inventario WHERE id_pedido=$1',[order.id]);
        assert.deepEqual(sale.rows,[{ cantidad_movimiento:-3 }]);
        assert.equal(confirmed.notificaciones.length,3);
        assert.equal((await call('/pedidos',{ body })).id,order.id);
        assert.equal(await pay(order,attempt(true),'one',409),'ORDER_STATE');

        const route = `/admin/pedidos/${order.id}/estado`;
        const state = (estado,status=200) => call(route,{ body:{ estado },method:'PATCH',user:'admin',status });
        await state('PREPARANDO');
        await state('ENVIADO',409);
        await state('LISTO_PARA_RECOJO');
        const done = await state('ENTREGADO');
        assert.equal(done.historial.length,5);
        assert.equal((await call('/admin/pagos?estado=RECHAZADO&metodo=PAYPAL_SIMULADO',{ user:'admin' })).items.length,1);
    });

    await t.test('última unidad, rollback y cancelación', async () => {
        await cart(b,1,'two');
        const own = await call('/carrito');
        await call(`/carrito/items/${a}`,{ method:'DELETE',version:own.version });
        const [first,second] = await Promise.all([quote(),quote(pickup,'two')]);
        const [order,other] = await Promise.all([call('/pedidos',{ body:input(first) }),call('/pedidos',{ body:input(second),user:'two' })]);
        // A deliberate failure after stock is changed proves that the whole approval rolls back.
        await owner.query(`ALTER TABLE public.notificaciones ADD CONSTRAINT reject_approval_test
            CHECK (mensaje<>'Pago simulado aprobado') NOT VALID`);
        try {
            await pay(order,attempt(true),'one',500);
            assert.equal(await stock(b),1);
            assert.equal((await call(`/pedidos/${order.id}`)).intentos.length,0);
        } finally {
            await owner.query('ALTER TABLE public.notificaciones DROP CONSTRAINT reject_approval_test');
        }
        const race = await Promise.allSettled([pay(order,attempt(true)),pay(other,attempt(true),'two')]);
        assert.equal(race.filter((entry) => entry.status==='fulfilled').length,1);
        const failure = race.find((entry) => entry.status==='rejected');
        assert.match(failure.reason.message,/ORDER_STOCK/);
        assert.equal(await stock(b),0);
        const failed = race[0].status === 'rejected' ? [order,'one'] : [other,'two'];
        assert.equal((await call(`/pedidos/${failed[0].id}/cancelar`,{ method:'POST',user:failed[1] })).estado,'CANCELADO');
        const alerts = await owner.query('SELECT count(*)::int AS total FROM public.alertas_stock WHERE id_producto=$1 AND fecha_resolucion IS NULL',[b]);
        assert.equal(alerts.rows[0].total,1);
    });

    await t.test('cupón fijo, envío gratis, estados delivery y precio histórico', async () => {
        const cartState = await call('/carrito');
        await call('/carrito',{ method:'DELETE',version:cartState.version });
        await cart(c,1);
        await owner.query(`INSERT INTO public.cupones(codigo,nombre,tipo_descuento,valor)
            VALUES('CHECKFIX','Prueba fija','MONTO_FIJO',30),('CHECKSHIP2','Prueba envío','ENVIO_GRATIS',0)`);
        const fixed = await quote({ ...pickup,cupon:'CHECKFIX' });
        assert.equal(fixed.descuento,'15.20');
        assert.equal(fixed.total,'0.00');
        const delivery = { entrega:'DELIVERY',cupon:'CHECKSHIP2' };
        const free = await quote(delivery);
        assert.equal(free.costo_envio,'0.00');
        const order = await call('/pedidos',{ body:input(free,{ ...delivery,direccion:'Dirección sintética' }) });
        await owner.query('UPDATE public.productos SET precio=20 WHERE id_producto=$1',[c]);
        const confirmed = await pay(order,attempt(true));
        assert.equal(confirmed.total,'15.20');
        assert.equal(confirmed.intentos[0].monto,'15.20');
        assert.equal(confirmed.productos[0].precio,'15.20');
        const move = (estado,status=200) => call(`/admin/pedidos/${order.id}/estado`,{
            user:'admin',method:'PATCH',body:{ estado },status,
        });
        await move('PREPARANDO');
        await move('LISTO_PARA_RECOJO',409);
        await move('ENVIADO');
        assert.equal((await move('ENTREGADO')).estado,'ENTREGADO');
    });
});
