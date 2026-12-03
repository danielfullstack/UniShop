import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';

test('carrito y favoritos utilizan PostgreSQL descartable', async (t)=>{
    const settings=[process.env.UNISHOP_CMS_TEST_OWNER_URL,process.env.UNISHOP_CMS_TEST_APP_URL];
    for (const value of settings) {
        const uri=new URL(value);
        assert.equal(uri.hostname,'127.0.0.1');
        assert.equal(uri.port,'55461');
        assert.equal(uri.pathname,'/unishop_cms_nueva_test');
    }
    assert.equal(process.env.NODE_ENV,'test');
    const [owner,pool]=settings.map((connectionString)=>new pg.Pool({connectionString}));
    t.after(async()=>{await pool.end();await owner.end();});
    const server=createApp({database:pool,cmsCommercialEnabled:true,
        verifyToken:async (token)=>({uid:`purchase-${token.split('.')[0]}`}),logger:()=>{}}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>new Promise((resolve)=>server.close(resolve)));
    const prefix=`http://127.0.0.1:${server.address().port}/api/v1`;
    const call=(path,{method='GET',body,user='one',version}={})=>fetch(prefix+path,{
        method,headers:{...(user&&{Authorization:`Bearer ${user}.x.y`}),...(body&&{'Content-Type':'application/json'}),
            ...(version!==undefined&&{'If-Match':`"${version}"`})},body:body&&JSON.stringify(body),
    });
    async function data(resp,status=200) {
        assert.equal(resp.status,status,resp.status===status?undefined:await resp.clone().text());
        return (await resp.json()).data;
    }
    const post=(path,body,options)=>call(path,{method:'POST',body,...options});
    await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid)
        VALUES ('Sintético','purchase-one@example.invalid','purchase-one'),('Sintético','purchase-two@example.invalid','purchase-two')`);
    const {rows}=await owner.query(`INSERT INTO public.productos
        (id_categoria,id_estado_producto,sku,nombre,precio,stock)
        SELECT 1,e.id_estado_producto,v.sku,'Producto sintético',v.precio,v.stock
        FROM (VALUES ('P5-A','ACTIVO',19.99,5),('P5-B','ACTIVO',31.90,0),
                     ('P5-C','INACTIVO',10,4),('P5-D','ACTIVO',1200.45,100)) v(sku,estado,precio,stock)
        JOIN public.estados_producto e ON e.nombre=v.estado RETURNING id_producto,sku`);
    const product=(suffix)=>rows.find((r)=>r.sku===`P5-${suffix}`).id_producto;
    const [a,b,c,d]=['A','B','C','D'].map(product);
    const url=(id)=>`/carrito/items/${id}`;
    await t.test('cotización anónima con precios, límites y vigencia',async()=>{
        const quote=await data(await post('/carrito/cotizar',{items:[{id:a,cantidad:7},{id:b,cantidad:1},{id:c,cantidad:1}]},{user:null}));
        assert.equal(quote.subtotal,'99.95');
        assert.equal(quote.ahorro,'0.00');
        assert.deepEqual([a,b,c].map((id)=>quote.items.find((v)=>v.id===id).motivo),['CANTIDAD_LIMITADA','AGOTADO','NO_PUBLICADO']);
        assert.equal(quote.items.find((v)=>v.id===c).producto,null);
        assert.equal((await post('/carrito/cotizar',{items:[{id:a,cantidad:1,precio:0}]})).status,400);
        const promotion=await owner.query(`INSERT INTO cms.cms_promociones
            (nombre,tipo,porcentaje,inicio,fin,estado,creado_por,actualizado_por)
            SELECT 'Prueba','PORCENTAJE',20,now()-interval '1 hour',now()+interval '1 hour','HABILITADA',id_usuario,id_usuario
            FROM public.usuarios WHERE firebase_uid='purchase-one' RETURNING id`);
        await owner.query('INSERT INTO cms.cms_promocion_productos VALUES($1,$2)',[promotion.rows[0].id,a]);
        const regular=async()=>data(await post('/carrito/cotizar',{items:[{id:a,cantidad:3}]}));
        const discount=await regular();
        assert.equal(discount.items[0].precio,'15.99');assert.equal(discount.subtotal,'47.97');assert.equal(discount.ahorro,'12.00');
        await owner.query("UPDATE cms.cms_promociones SET fin=now() WHERE id=$1",[promotion.rows[0].id]);
        assert.equal((await regular()).subtotal,'59.97');
    });

    await t.test('carrito aislado por usuario, stock y control de versión',async()=>{
        assert.equal((await call('/carrito',{user:null})).status,401);
        assert.equal((await post(url(a),{cantidad:1,id_usuario:2})).status,400);
        assert.equal((await post(url(b),{cantidad:1})).status,409);
        assert.equal((await post(url(c),{cantidad:1})).status,409);
        const initial=await data(await post(url(a),{cantidad:2}));
        assert.equal(initial.cantidad,2);
        assert.equal((await data(await call('/carrito',{user:'two'}))).cantidad,0);
        const change=(cantidad)=>call(url(a),{method:'PUT',body:{cantidad},version:initial.version});
        const race=await Promise.all([change(4),change(3)]);
        assert.deepEqual(race.map((r)=>r.status).sort(),[200,412]);
        const cart=await data(race.find((r)=>r.status===200));
        const cleared=await data(await call('/carrito',{method:'DELETE',version:cart.version}));
        assert.equal(cleared.cantidad,0);
        assert.equal((await owner.query('SELECT stock FROM public.productos WHERE id_producto=$1',[a])).rows[0].stock,5);
    });

    await t.test('favoritos idempotentes, retiro y separación',async()=>{
        const changes=await Promise.all([call(`/favoritos/${a}`,{method:'PUT'}),post('/favoritos/sincronizar',{ids:[a,b,c]})]);
        await Promise.all(changes.map((resp)=>data(resp)));
        const favorites=await data(await call('/favoritos'));
        assert.deepEqual(new Set(favorites.items.map((item)=>item.id)),new Set([a,b]));
        assert.equal((await data(await call('/favoritos',{user:'two'}))).items.length,0);
        assert.equal((await data(await call(`/favoritos/${a}`,{method:'DELETE'}))).items.length,1);
    });

    await t.test('lote invitado repetido, concurrente y sobreviviente al vaciado',async()=>{
        const batch={clave:randomUUID(),items:[{id:a,cantidad:4},{id:b,cantidad:1},{id:d,cantidad:2}]};
        assert.equal((await post('/carrito/sincronizar',batch)).status,503);
        assert.equal((await data(await call('/carrito'))).cantidad,0);
        // DDL de ensayo, únicamente en la base descartable fijada en el guard inicial.
        const {Pool}=pg;
        const socket=process.env.UNISHOP_CMS_TEST_MIGRATION_SOCKET;
        if (!socket?.startsWith('/tmp/unishop-3b.')) throw new Error('Socket descartable requerido');
        const migrator=new Pool({host:socket,port:55461,user:'daniel',database:'unishop_cms_nueva_test'});
        try {
            await migrator.query(await readFile(new URL('../../database/migrations/010_recibos_sincronizacion.sql',import.meta.url),'utf8'));
        } finally { await migrator.end(); }
        await data(await post(url(a),{cantidad:3}));
        const attempts=await Promise.all([post('/carrito/sincronizar',batch),post('/carrito/sincronizar',batch)]);
        const replies=await Promise.all(attempts.map((resp)=>data(resp)));
        assert.deepEqual(replies.map((r)=>r.repetida).sort(),[false,true]);
        assert.equal(replies[0].cantidad,7);
        assert.equal(replies[0].subtotal,'2500.85');
        assert.deepEqual([a,b].map((id)=>replies[0].ajustes.find((r)=>r.id===id).motivo),['CANTIDAD_LIMITADA','AGOTADO']);
        const outcomes=replies[0].confirmacionSincronizacion.items;
        assert.deepEqual(outcomes.map(({id,resultado,cantidadSolicitada,cantidadAplicada})=>
            [id,resultado,cantidadSolicitada,cantidadAplicada]),[[a,'AJUSTADO',4,2],[b,'EXCLUIDO',1,0],[d,'GUARDADO',2,2]]);
        assert.deepEqual(replies[0].confirmacionSincronizacion.items,replies[1].confirmacionSincronizacion.items);
        assert.equal((await post('/carrito/sincronizar',{...batch,items:[{id:a,cantidad:1}]})).status,409);
        const other=await data(await post('/carrito/sincronizar',batch,{user:'two'}));
        assert.equal(other.cantidad,6);
        const lost={clave:randomUUID(),items:[{id:d,cantidad:1}]};
        const first=await post('/carrito/sincronizar',lost);
        assert.equal(first.status,200);
        await first.body.cancel();
        const recovered=await data(await post('/carrito/sincronizar',lost));
        assert.equal(recovered.repetida,true);
        assert.equal(recovered.items.find((line)=>line.id===d).cantidad,3);
        assert.deepEqual(recovered.confirmacionSincronizacion.items,[{
            id:d,resultado:'GUARDADO',cantidadSolicitada:1,cantidadAplicada:1,cantidadFinal:3,motivo:null,
        }]);
        const latest=await data(await call('/carrito'));
        await data(await call('/carrito',{method:'DELETE',version:latest.version}));
        const retry=await data(await post('/carrito/sincronizar',batch));
        assert.equal(retry.repetida,true);
        assert.equal(retry.cantidad,0);
        assert.deepEqual(retry.confirmacionSincronizacion.items,outcomes);

        const lock=await owner.connect();
        await lock.query('BEGIN');
        await lock.query('UPDATE public.productos SET stock=0 WHERE id_producto=$1',[d]);
        const raceBatch={clave:randomUUID(),items:[{id:d,cantidad:1}]};
        let settled=false;
        const inFlight=post('/carrito/sincronizar',raceBatch).then((response)=>{settled=true;return response;});
        let waitingForProductLock=false;
        for(let attempt=0;attempt<80&&!settled;attempt++) {
            const {rows}=await owner.query(`SELECT count(*)::int AS count FROM pg_stat_activity
                WHERE datname=current_database() AND wait_event_type='Lock' AND pid<>pg_backend_pid()`);
            if(rows[0].count>0){waitingForProductLock=true;break;}
            await new Promise((resolve)=>setTimeout(resolve,10));
        }
        await lock.query('COMMIT');
        lock.release();
        assert.equal(waitingForProductLock,true,'la sincronización debe esperar la validación concurrente del producto');
        const raced=await data(await inFlight);
        assert.deepEqual(raced.confirmacionSincronizacion.items,[{
            id:d,resultado:'EXCLUIDO',cantidadSolicitada:1,cantidadAplicada:0,cantidadFinal:0,motivo:'AGOTADO',
        }]);

        await owner.query(`UPDATE public.carrito SET sincronizaciones=sincronizaciones ||
            (SELECT jsonb_object_agg(gen_random_uuid()::text, jsonb_build_object('fingerprint','sintético','ajustes','[]'::jsonb))
             FROM generate_series(1,510))
            WHERE id_usuario=(SELECT id_usuario FROM public.usuarios WHERE firebase_uid='purchase-one')`);
        const saturated=await post('/carrito/sincronizar',{...batch,clave:randomUUID()});
        assert.equal(saturated.status,409);
        assert.equal((await saturated.json()).error.code,'SYNC_RECEIPTS_LIMIT');
        const saved=await data(await post('/carrito/sincronizar',batch));
        assert.equal(saved.repetida,true);
        assert.equal(saved.cantidad,0);
        assert.deepEqual(saved.confirmacionSincronizacion.items,outcomes);
        assert.deepEqual(saved.confirmacionSincronizacion.items,outcomes);

        // Un recibo previo a la respuesta detallada también demuestra el resultado original.
        await owner.query(`UPDATE public.carrito SET sincronizaciones=jsonb_set(sincronizaciones,ARRAY[$1::text],
            (sincronizaciones->$1)-'resultados')
            WHERE id_usuario=(SELECT id_usuario FROM public.usuarios WHERE firebase_uid='purchase-one')`,[batch.clave]);
        const legacy=await data(await post('/carrito/sincronizar',batch));
        assert.equal(legacy.repetida,true);
        assert.deepEqual(legacy.confirmacionSincronizacion.items.map(({id,resultado,cantidadAplicada})=>
            [id,resultado,cantidadAplicada]),[[a,'AJUSTADO',2],[b,'EXCLUIDO',0],[d,'GUARDADO',2]]);
    });
});
