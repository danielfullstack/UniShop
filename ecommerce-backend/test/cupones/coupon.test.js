import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';

test('gestión, vigencia y rendimiento de cupones en PostgreSQL descartable', async (t) => {
    assert.equal(process.env.NODE_ENV,'test');
    const urls=[process.env.UNISHOP_CMS_TEST_OWNER_URL,process.env.UNISHOP_CMS_TEST_APP_URL];
    for (const value of urls) {
        const uri=new URL(value);
        assert.equal(uri.hostname,'127.0.0.1');
        assert.equal(uri.port,'55461');
        assert.equal(uri.pathname,'/unishop_cms_nueva_test');
    }
    const [owner,pool]=urls.map((connectionString)=>new pg.Pool({connectionString}));
    const server=createApp({database:pool,checkout:{enabled:true,deliveryFee:'8.00'},
        verifyToken:async (token)=>({uid:`coupon-${token.split('.')[0]}`}),logger:()=>{}}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async()=>{await new Promise((resolve)=>server.close(resolve));await Promise.all([pool.end(),owner.end()]);});
    const base=`http://127.0.0.1:${server.address().port}/api/v1`;
    const prefix='/admin/cupones';
    async function request(path,{ user='root', method='GET',body,status=200 }={}) {
        const response=await fetch(base+path,{method,headers:{...(user&&{Authorization:`Bearer ${user}.x.y`}),
            ...(body&&{'Content-Type':'application/json'})},body:body&&JSON.stringify(body)});
        assert.equal(response.status,status,response.status===status ? '' : await response.clone().text());
        const result=await response.json();
        return status>=400 ? result.error.code : result.data;
    }
    await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol)
        SELECT 'Prueba cupones', 'coupon-'||v.uid||'@example.invalid', 'coupon-'||v.uid, r.id_rol
        FROM (VALUES ('root','ADMINISTRADOR'),('buyer','CLIENTE')) v(uid,rol) JOIN public.roles r ON r.nombre=v.rol`);
    const {rows:[product]}=await owner.query(`INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock)
        SELECT 1,id_estado_producto,'CP-A','Producto de ensayo de cupón',59.99,5 FROM public.estados_producto WHERE nombre='ACTIVO'
        RETURNING id_producto AS id`);
    assert.equal(await request(prefix,{user:null,status:401}),'AUTH_REQUIRED');
    assert.equal(await request(prefix,{user:'buyer',status:403}),'FORBIDDEN');
    await request(prefix,{user:'buyer',method:'POST',body:{},status:403});
    const day=(delta)=>new Date(Date.now()+delta*86400000).toISOString();
    const data={ codigo:' ab-cuPoN ',nombre:'Ensayo fiscal',descripcion:null,tipo_descuento:'PORCENTAJE',valor:'10.00',
        compra_minima:'50.00',fecha_inicio:day(-2),fecha_fin:day(2),activo:true };
    const post=(body,status=201)=>request(prefix,{method:'POST',body,status});
    const patch=(id,body,status=200,suffix='')=>request(`${prefix}/${id}${suffix}`,{method:'PATCH',body,status});
    const find=async (qs)=>(await request(prefix+'?'+qs)).items;
    const coupon=await post(data);
    assert.equal(coupon.codigo,'AB-CUPON');
    assert.equal(await post({...data,codigo:' AB-cupon '},409),'COUPON_CODE_CONFLICT');
    assert.equal(await post({...data,valor:'100.01'},400),'COUPON_VALUE');
    assert.equal(await post({...data,valor:'0.001'},400),'COUPON_INVALID');
    assert.equal(await post({...data,fecha_fin:day(-3)},400),'COUPON_DATES');
    assert.equal(await post({...data,tipo_descuento:'ENVIO_GRATIS',valor:'2'},400),'COUPON_VALUE');
    assert.equal(await post({...data,tipo_descuento:'MONTO_FIJO',valor:'0'},400),'COUPON_VALUE');
    await post({...data,codigo:'FUTURO',fecha_inicio:day(2),fecha_fin:day(3)});
    await post({...data,codigo:'VENCIDO',fecha_inicio:day(-3),fecha_fin:day(-1)});
    await post({...data,codigo:'INACTIVO',activo:false});
    await post({...data,codigo:'ENVIO',tipo_descuento:'ENVIO_GRATIS',valor:'0'});
    await post({...data,codigo:'FIJO',tipo_descuento:'MONTO_FIJO',valor:'4.00'});
    for (const state of ['PROGRAMADO','VENCIDO','INACTIVO']) assert.equal((await find('estado='+state)).length,1);
    assert.equal((await find('q=  ab-cu&estado=ACTIVO&tipo=PORCENTAJE'))[0].id,coupon.id);

    const renameBody={...data,codigo:'AB-CUPON-2',version:coupon.version};
    const renamed=await patch(coupon.id,renameBody);
    assert.equal(await patch(coupon.id,renameBody,409),'STALE_VERSION');
    const buyer=(path,body,status=200)=>request(path,{user:'buyer',method:'POST',body,status});
    await buyer(`/carrito/items/${product.id}`,{cantidad:1});
    const selection={entrega:'RECOJO_EN_TIENDA',cupon:renamed.codigo};
    const quote=await buyer('/checkout/cotizar',selection);
    assert.equal(quote.descuento,'6.00');
    assert.equal((await buyer('/checkout/cotizar',{...selection,cupon:'FIJO'})).total,'55.99');
    assert.equal((await buyer('/checkout/cotizar',{entrega:'DELIVERY',cupon:'ENVIO'})).costo_envio,'0.00');
    assert.equal(await buyer('/checkout/cotizar',{...selection,cupon:'ENVIO'},409),'INVALID_COUPON');
    assert.equal(await buyer('/checkout/cotizar',{...selection,cupon:'FUTURO'},409),'INVALID_COUPON');
    assert.equal(await buyer('/checkout/cotizar',{...selection,cupon:'VENCIDO'},409),'INVALID_COUPON');
    const orderInput={...selection,clave:randomUUID(),huella:quote.huella,
        nombre:'Cliente ficticio',correo:'coupon-buyer@example.invalid',telefono:'123456789'};
    const disabled=await patch(renamed.id,{version:renamed.version,activo:false},200,'/estado');
    assert.equal(await buyer('/pedidos',orderInput,409),'QUOTE_CHANGED');
    const active=await patch(disabled.id,{version:disabled.version,activo:true},200,'/estado');
    const order=await buyer('/pedidos',orderInput);
    assert.equal(order.descuento,'6.00');
    assert.equal(await patch(active.id,{...data,codigo:'NO-RENOMBRAR',version:active.version},409),'COUPON_CODE_IN_USE');
    await buyer(`/pedidos/${order.id}/pagos`,{clave:randomUUID(),metodo:'STRIPE_SIMULADO',aprobado:false});
    const [before]=await find('q=AB-CUPON-2');
    assert.equal(before.usos,0);
    assert.equal(before.pedidos,1);
    await buyer(`/pedidos/${order.id}/pagos`,{clave:randomUUID(),metodo:'STRIPE_SIMULADO',aprobado:true});
    const updated=await patch(active.id,{...data,codigo:active.codigo,valor:'20.00',version:active.version});
    const [after]=await find('q=AB-CUPON-2');
    assert.equal(after.usos,1);
    assert.equal(after.descuentos,'6.00');
    assert.equal(after.aprobado,'53.99');
    assert.equal(after.simulado,'53.99');
    assert.equal(updated.valor,'20.00');
    const historical=await request(`/pedidos/${order.id}`,{user:'buyer'});
    assert.equal(historical.descuento,'6.00');
    assert.equal(historical.codigo_cupon,active.codigo);
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'}).format(new Date());
    const range=`desde=${today}&hasta=${today}`;
    const report=await request('/admin/informes/cupones?'+range);
    assert.equal(report.rows.find(({codigo})=>codigo===active.codigo).descuento,'6.00');
    const dashboard=await request('/admin/dashboard?'+range);
    assert.equal(dashboard.metrics.descuentos,'6.00');
});
