import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';

test('notificaciones operativas aisladas y roles administrativos de consulta',async (t)=>{
    assert.equal(process.env.NODE_ENV,'test');
    const urls=[process.env.UNISHOP_CMS_TEST_OWNER_URL,process.env.UNISHOP_CMS_TEST_APP_URL];
    for (const value of urls) {
        const uri=new URL(value);
        assert.equal(uri.hostname,'127.0.0.1');
        assert.equal(uri.port,'55461');
        assert.equal(uri.pathname,'/unishop_cms_nueva_test');
    }
    const [owner,pool]=urls.map((connectionString)=>new pg.Pool({connectionString}));
    const server=createApp({database:pool,checkout:{enabled:true},
        verifyToken:async (token)=>({uid:'operations-'+token.split('.')[0]}),logger:()=>{}}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async()=>{await new Promise((resolve)=>server.close(resolve));await Promise.all([pool.end(),owner.end()]);});
    const base=`http://127.0.0.1:${server.address().port}/api/v1`;
    const admin='/admin/notificaciones';
    async function api(path,{user='one',body,method=body?'POST':'GET',status=200}={}) {
        const res=await fetch(base+path,{method,headers:{
            ...(user&&{Authorization:`Bearer ${user}.x.y`}),...(body&&{'Content-Type':'application/json'}),
        },body:body&&JSON.stringify(body)});
        assert.equal(res.status,status,res.status===status?'':await res.clone().text());
        const response=await res.json();
        return response.error?.code ?? response.data;
    }
    const {rows:accounts}=await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol,estado)
        SELECT 'Fixture '||v.code,'operations-'||v.code||'@example.invalid','operations-'||v.code,r.id_rol,v.active
        FROM (VALUES('one','ADMINISTRADOR',true),('two','ADMINISTRADOR',true),('off','ADMINISTRADOR',false),
            ('buyer','CLIENTE',true)) v(code,rol,active) JOIN public.roles r ON r.nombre=v.rol RETURNING id_usuario,firebase_uid`);
    const buyer=accounts.find((a)=>a.firebase_uid==='operations-buyer');
    const buyerSession={user:'buyer'};
    assert.equal(await api(admin,{user:null,status:401}),'AUTH_REQUIRED');
    assert.equal(await api(admin,{...buyerSession,status:403}),'FORBIDDEN');
    await api(admin+'/contador',{user:'off',status:403});
    await api(admin+'/leidas',{...buyerSession,method:'PATCH',status:403});
    await api(admin+'?desde=2020-01-01&hasta=2025-12-31',{status:400});
    assert.equal((await api(admin+'/contador')).pendientes,0);
    const roles=await api('/admin/roles-permisos');
    assert.deepEqual(new Set(roles.roles.map(({nombre})=>nombre)),new Set(['CLIENTE','ADMINISTRADOR']));
    assert.ok(roles.matrix.length>2);
    await api('/admin/roles-permisos',{...buyerSession,status:403});
    await api('/admin/roles-permisos/cuentas',{status:404});
    const {rows:[capability]}=await pool.query("SELECT has_column_privilege(current_user,'public.usuarios','id_rol','UPDATE') AS can_assign");
    assert.equal(capability.can_assign,false);

    const {rows:[product]}=await owner.query(`INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock,stock_minimo)
        SELECT 1,id_estado_producto,'OPERATIONS-TEST','Producto operativo sintético',20,1,1
        FROM public.estados_producto WHERE nombre='ACTIVO' RETURNING id_producto AS id`);
    await api(`/carrito/items/${product.id}`,{...buyerSession,body:{cantidad:1}});
    const selection={entrega:'RECOJO_EN_TIENDA'};
    const quote=await api('/checkout/cotizar',{...buyerSession,body:selection});
    const order=await api('/pedidos',{...buyerSession,body:{...selection,huella:quote.huella,clave:randomUUID(),
        nombre:'Cliente prueba',correo:'operations-buyer@example.invalid',telefono:'123456789'}});
    const rejected={clave:randomUUID(),metodo:'STRIPE_SIMULADO',aprobado:false};
    await api(`/pedidos/${order.id}/pagos`,{...buyerSession,body:rejected});
    await api(`/pedidos/${order.id}/pagos`,{...buyerSession,body:rejected});
    await api(`/pedidos/${order.id}/pagos`,{...buyerSession,body:{...rejected,clave:randomUUID(),aprobado:true}});
    await api(`/admin/pedidos/${order.id}/estado`,{method:'PATCH',body:{estado:'PREPARANDO'}});
    await owner.query(`INSERT INTO public.notificaciones(id_usuario,id_tipo_notificacion,id_pedido,titulo,mensaje)
        SELECT $1,id_tipo_notificacion,$2,'Privada','Esto pertenece al cliente'
        FROM public.tipos_notificacion WHERE nombre='GENERAL'`,[buyer.id_usuario,order.id]);
    const notices=await api(admin);
    assert.deepEqual(new Set(notices.items.map((event)=>event.tipo)),new Set([
        'PEDIDO_CONFIRMADO','PAGO_RECHAZADO','PAGO_APROBADO','ESTADO_PEDIDO','AGOTADO',
    ]));
    assert.equal(notices.items.length,5);
    assert.ok(!JSON.stringify(notices).includes('Esto pertenece al cliente'));
    assert.ok(!JSON.stringify(notices).includes('operations-buyer@'));
    const approved=notices.items.find((event)=>event.tipo==='PAGO_APROBADO');
    assert.equal(approved.simulado,true);
    assert.equal(approved.monto,'20.00');
    assert.equal((await api(admin+'?tipo=AGOTADO')).items[0].id_producto,product.id);
    const inventory=await api('/admin/inventario?producto='+product.id);
    assert.equal(inventory[0].id_producto,product.id);
    const target=admin+'/'+approved.key.replace(':','-')+'/leida';
    const parallel=await Promise.all([api(target,{method:'PATCH'}),api(target,{method:'PATCH'})]);
    assert.equal(parallel.reduce((sum,{marcadas})=>sum+marcadas,0),1);
    assert.equal((await api(admin+'/contador')).pendientes,4);
    assert.equal((await api(admin+'/contador',{user:'two'})).pendientes,5);
    assert.equal((await api(admin+'?leida=true')).items.length,1);
    assert.equal((await api(admin+'/leidas?tipo=AGOTADO',{method:'PATCH'})).marcadas,1);
    assert.equal((await api(admin+'/leidas',{method:'PATCH'})).marcadas,3);
    assert.equal((await api(admin+'/leidas',{method:'PATCH'})).marcadas,0);
    assert.equal((await api(admin+'/contador')).pendientes,0);
    assert.equal((await api(admin+'/contador',{user:'two'})).pendientes,5);
    assert.ok((await api(`/pedidos/${order.id}`,buyerSession)).notificaciones.some((notice)=>notice.titulo==='Privada'));
    await api(admin+'/pago-999999/leida',{method:'PATCH',status:404});
});
