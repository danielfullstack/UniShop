import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';

test('directorio, historial, exportaciones y revocación comercial en PostgreSQL descartable',async (t)=>{
    assert.equal(process.env.NODE_ENV,'test');
    const urls=[process.env.UNISHOP_CMS_TEST_OWNER_URL,process.env.UNISHOP_CMS_TEST_APP_URL];
    for (const value of urls) {
        const uri=new URL(value);
        assert.equal(uri.hostname,'127.0.0.1');
        assert.equal(uri.port,'55461');
        assert.equal(uri.pathname,'/unishop_cms_nueva_test');
    }
    const [owner,pool]=urls.map((connectionString)=>new pg.Pool({connectionString}));
    let enteringWrite;
    pool.on('connect',(client)=>{
        const query=client.query.bind(client);
        client.query=(sql,...args)=>{
            const result=query(sql,...args);
            if (typeof sql==='string' && sql.startsWith('SELECT estado FROM public.usuarios') && enteringWrite) enteringWrite();
            return result;
        };
    });
    const server=createApp({database:pool,checkout:{enabled:true},cmsCommercialEnabled:true,
        verifyToken:async (token)=>({uid:'customer-'+token.split('.')[0]}),logger:()=>{}}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async()=>{await new Promise((resolve)=>server.close(resolve));await Promise.all([pool.end(),owner.end()]);});
    const base=`http://127.0.0.1:${server.address().port}/api/v1`;
    async function response(path,{user='admin',body,method=body?'POST':'GET',status=200}={}) {
        const res=await fetch(base+path,{method,headers:{
            ...(user&&{Authorization:`Bearer ${user}.x.y`}),
            ...(body&&{'Content-Type':'application/json'}),
        },body:body&&JSON.stringify(body)});
        assert.equal(res.status,status,res.status===status?'':await res.clone().text());
        return res;
    }
    async function api(path,options) {
        const payload=await (await response(path,options)).json();
        return payload.error?.code ?? payload.data;
    }
    const {rows:accounts}=await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol,estado,fecha_registro,telefono)
       SELECT v.nombre,'customer-'||v.uid||'@example.invalid','customer-'||v.uid,r.id_rol,v.activo,
              v.fecha::timestamptz,v.telefono
       FROM (VALUES ('admin','Administrador sintético','ADMINISTRADOR',true,'2026-01-01T12:00:00Z',NULL),
                    ('second','Otro administrador','ADMINISTRADOR',true,'2026-01-01T12:00:00Z',NULL),
                    ('buyer','Nombre de Ensayo','CLIENTE',true,'2026-11-24T04:30:00Z','+51 999123456'),
                    ('other','Otro cliente','CLIENTE',false,'2026-11-24T05:00:00Z',NULL)) v(uid,nombre,rol,activo,fecha,telefono)
       JOIN public.roles r ON r.nombre=v.rol RETURNING id_usuario,firebase_uid,xmin::text version`);
    const account=(uid)=>accounts.find((r)=>r.firebase_uid==='customer-'+uid);
    const customer=account('buyer').id_usuario;
    const directory='/admin/clientes';
    const page=`${directory}/${customer}`;
    assert.equal(await api(directory,{user:null,status:401}),'AUTH_REQUIRED');
    assert.equal(await api(directory,{user:'buyer',status:403}),'FORBIDDEN');
    const filtered=await api(directory+'?q=999-123&estado=ACTIVO&desde=2026-11-23&hasta=2026-11-23');
    assert.deepEqual(filtered.items.map(({id})=>id),[customer]);
    assert.deepEqual(filtered.indicadores,{total:2,activos:1,inactivos:1,nuevos:1});
    assert.deepEqual((await api(directory+'?q=customer-buyer')).items.map(({id})=>id),[customer]);
    assert.deepEqual((await api(directory+'?q=Nombre%20de%20Ensayo')).items.map(({id})=>id),[customer]);
    assert.equal((await api(directory+'?estado=INACTIVO')).items[0].id,account('other').id_usuario);
    await api(directory+'?desde=2026-11-25&hasta=2026-11-24',{status:400});
    await api(`${directory}/${account('second').id_usuario}`,{status:404});
    for (const [uid,status] of [['admin',403],['second',404]]) {
        const target=account(uid);
        await api(`${directory}/${target.id_usuario}/estado`,{method:'PATCH',body:{activo:false,version:target.version},status});
    }

    const {rows:[item]}=await owner.query(`INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock)
      SELECT 1,id_estado_producto,'CUSTOMER-TEST','Producto de ensayo',19.95,4 FROM public.estados_producto WHERE nombre='ACTIVO'
      RETURNING id_producto AS id`);
    const buyer={user:'buyer'};
    const selection={entrega:'RECOJO_EN_TIENDA'};
    await api(`/carrito/items/${item.id}`,{...buyer,body:{cantidad:1}});
    const quote=await api('/checkout/cotizar',{...buyer,body:selection});
    const order=await api('/pedidos',{...buyer,body:{...selection,huella:quote.huella,clave:randomUUID(),
        nombre:'Cliente ficticio',correo:'customer-buyer@example.invalid',telefono:'123456789'}});
    const approve=(result)=>api(`/pedidos/${order.id}/pagos`,{...buyer,body:{clave:randomUUID(),metodo:'STRIPE_SIMULADO',aprobado:result}});
    await approve(false);
    assert.equal((await api(page)).estadisticas.compras,0);
    await approve(true);
    const detail=await api(page);
    assert.deepEqual(detail.estadisticas,{compras:1,acumulado:'19.95',ticket:'19.95',compras_simuladas:1,importe_simulado:'19.95'});
    assert.equal(detail.pedidos.items[0].simulado,true);
    assert.equal(Object.hasOwn(detail.cliente,'firebase_uid'),false);
    for (const format of ['csv','pdf','xlsx']) {
        const exportDirectory=await response(directory+'/exportar/'+format+'?q=customer-buyer');
        const exportHistory=await response(page+'/pedidos/exportar/'+format);
        const exportFile=Buffer.from(await exportDirectory.arrayBuffer());
        const orderFile=Buffer.from(await exportHistory.arrayBuffer());
        if (format==='pdf') assert.equal(orderFile.subarray(0,5).toString(),'%PDF-');
        if (format==='xlsx') assert.equal(orderFile.subarray(0,2).toString(),'PK');
        if (format==='csv') {
            assert.ok(!exportFile.toString().includes('customer-buyer@example.invalid'));
            assert.ok(orderFile.toString().includes('19.95'));
            assert.ok(orderFile.toString().includes('Simulado'));
        }
    }

    // An older authenticated request reaches the business transaction while a
    // concurrent deactivation holds the row lock. After commit it must fail.
    const blocker=await owner.connect();
    try {
        await blocker.query('BEGIN');
        await blocker.query('UPDATE public.usuarios SET estado=false WHERE id_usuario=$1',[customer]);
        const atWrite=new Promise((resolve)=>{enteringWrite=resolve;});
        const inFlight=api(`/carrito/items/${item.id}`,{...buyer,body:{cantidad:1}}).then(
            ()=>{ throw new Error('El carrito aceptó una escritura de la cuenta desactivada.'); },
            (error)=>error,
        );
        try {
            let timer;
            try {
                await Promise.race([atWrite,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('La escritura no llegó al bloqueo')),3000);})]);
            } finally { clearTimeout(timer); }
        } finally { await blocker.query('COMMIT'); }
        assert.match((await inFlight).message,/ACCOUNT_DISABLED/);
    } finally { blocker.release(); }

    for (const path of ['/auth/me','/carrito','/favoritos','/checkout','/pedidos','/recomendaciones/personales']) {
        assert.equal(await api(path,{...buyer,status:403}),'ACCOUNT_DISABLED');
    }
    assert.equal(await api(`${page}/estado`,{method:'PATCH',body:{activo:true,version:detail.cliente.version},status:409}),'STALE_VERSION');
    const current=await api(page);
    const active=await api(`${page}/estado`,{method:'PATCH',body:{activo:true,version:current.cliente.version}});
    assert.equal(active.activo,true);
    assert.equal((await api('/pedidos',{...buyer})).items.length,1);
    const disabled=await api(`${page}/estado`,{method:'PATCH',body:{activo:false,version:active.version}});
    assert.equal(disabled.activo,false);
    assert.equal(await api('/checkout/cotizar',{...buyer,body:selection,status:403}),'ACCOUNT_DISABLED');
    assert.equal((await api(page)).estadisticas.compras,1);
    const now=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'}).format(new Date());
    const dashboard=await api(`/admin/dashboard?desde=${now}&hasta=${now}`);
    assert.equal(dashboard.metrics.simulado,'19.95');
});
