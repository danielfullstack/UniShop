import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';

test('recomendaciones públicas, privadas y administrativas', async (t)=>{
    assert.equal(process.env.NODE_ENV,'test');
    const urls=[process.env.UNISHOP_CMS_TEST_OWNER_URL,process.env.UNISHOP_CMS_TEST_APP_URL];
    for (const value of urls) {
        const url=new URL(value);
        assert.equal(url.hostname,'127.0.0.1');
        assert.equal(url.port,'55461');
        assert.equal(url.pathname,'/unishop_cms_nueva_test');
    }
    const [owner,pool]=urls.map((connectionString)=>new pg.Pool({connectionString}));
    const server=createApp({database:pool,cmsCommercialEnabled:true,verifyToken:async (token)=>({uid:'reco-'+token.split('.')[0]}),
        logger:()=>{}}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async()=>{await new Promise((resolve)=>server.close(resolve));await Promise.all([owner.end(),pool.end()]);});
    const base=`http://127.0.0.1:${server.address().port}/api/v1`;
    async function call(path,{user,body,method=body?'POST':'GET',status=200}={}) {
        const response=await fetch(base+path,{method,headers:{...(user&&{Authorization:`Bearer ${user}.x.y`}),
            ...(body&&{'Content-Type':'application/json'})},body:body&&JSON.stringify(body)});
        assert.equal(response.status,status,response.status===status?'':await response.clone().text());
        return (await response.json()).data;
    }
    const {rows:users}=await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol)
        SELECT 'Fixture','reco-'||v.uid||'@example.invalid','reco-'||v.uid,r.id_rol
        FROM (VALUES('admin','ADMINISTRADOR'),('one','CLIENTE'),('two','CLIENTE'),('new','CLIENTE')) v(uid,rol)
        JOIN public.roles r ON r.nombre=v.rol RETURNING id_usuario,firebase_uid`);
    const account=(id)=>users.find((u)=>u.firebase_uid==='reco-'+id).id_usuario;
    const {rows:products}=await owner.query(`INSERT INTO public.productos
        (id_categoria,id_estado_producto,sku,nombre,marca,precio,stock,caracteristicas,especificaciones_tecnicas)
        SELECT cat,e.id_estado_producto,v.sku,v.sku,marca,precio,stock,'Memoria perfil económico','{"memoria":"16 GB"}'
        FROM (VALUES (1,'RECO-A','A','ACTIVO',100,5),(1,'RECO-B','A','ACTIVO',105,6),
                     (2,'RECO-C','B','ACTIVO',25,5),(1,'RECO-D','A','ACTIVO',80,0),
                     (1,'RECO-E','A','INACTIVO',80,5),(2,'RECO-F','B','ACTIVO',55,5))
        v(cat,sku,marca,estado,precio,stock) JOIN public.estados_producto e ON e.nombre=v.estado
        RETURNING id_producto,sku`);
    const [a,b,c,d,e,f]=['A','B','C','D','E','F'].map((id)=>products.find((p)=>p.sku==='RECO-'+id).id_producto);
    const codes=(items)=>items.map(({id})=>Number(id));
    const home=()=>call('/recomendaciones/inicio');
    const product=(id)=>call(`/recomendaciones/productos/${id}`);
    const own=(user)=>call('/recomendaciones/personales',{user});
    const view=(user,id)=>call('/recomendaciones/consultas',{user,body:{id}});
    const relations=`/admin/productos/${a}/relaciones`;

    assert.deepEqual((await home()).populares,[]);
    assert.ok(codes((await home()).destacados).includes(f));
    assert.deepEqual(await own('new'),{paraTi:[],recientes:[]});
    await call('/recomendaciones/personales',{status:401});
    await call(relations,{user:'one',status:403});
    await call('/recomendaciones/productos/'+e,{status:404});
    await call(relations,{user:'admin',body:{tipo:2,ids:[a]},status:400});
    await call(relations,{user:'admin',body:{tipo:2,ids:[c,c]},status:400});
    const added=await call(relations,{user:'admin',body:{tipo:2,ids:[c,d,e]}});
    assert.equal(added.length,3);
    assert.equal((await call(relations,{user:'admin',body:{tipo:2,ids:[c]}})).length,3);
    assert.deepEqual(codes((await product(a)).complementarios),[c]);
    assert.deepEqual(codes((await call('/recomendaciones/carrito',{body:{ids:[a]}})).complementarios),[c]);
    assert.equal((await call('/recomendaciones/carrito',{body:{ids:[a,c]}})).complementarios.length,0);
    const similar=codes((await product(a)).similares);
    assert.equal(similar[0],b);
    assert.ok(!similar.some((id)=>[a,d,e].includes(id)));
    const relation=added.find((entry)=>entry.producto===c).id;
    await call(relations+`/${relation}/desactivar`,{user:'admin',method:'PATCH'});
    assert.deepEqual((await product(a)).complementarios,[]);

    await Promise.all(Array.from({length:5},()=>view('one',a)));
    await view('two',c);
    await view('one',e);
    assert.deepEqual(codes((await own('one')).recientes),[a]);
    assert.deepEqual(codes((await own('two')).recientes),[c]);
    assert.deepEqual(codes((await call('/recomendaciones/recientes',{body:{ids:[c,a,e]}})).recientes),[c,a]);
    const {rows:[history]}=await owner.query('SELECT count(*)::int n FROM public.historial_consultas WHERE id_usuario=$1',[account('one')]);
    assert.equal(history.n,1);
    assert.deepEqual(new Set(codes((await home()).populares)),new Set([a,c]));
    await owner.query('INSERT INTO public.favoritos(id_usuario,id_producto) VALUES($1,$2)',[account('new'),a]);
    assert.equal(codes((await own('new')).paraTi)[0],b);

    const {rows:[promotion]}=await owner.query(`INSERT INTO cms.cms_promociones
        (nombre,tipo,porcentaje,inicio,fin,estado,creado_por,actualizado_por)
        VALUES('Prueba de precio','PORCENTAJE',10,now()-interval '1 hour',now()+interval '1 hour','HABILITADA',$1,$1)
        RETURNING id`,[account('admin')]);
    await owner.query('INSERT INTO cms.cms_promocion_productos VALUES($1,$2)',[promotion.id,b]);
    assert.equal((await product(a)).similares.find((item)=>Number(item.id)===b).precio,94.5);

    await owner.query(`INSERT INTO public.metodos_pago(nombre) VALUES('METODO_FIXTURE_VERIFICABLE')`);
    async function purchase(n,method,result) {
        const {rows:[order]}=await owner.query(`INSERT INTO public.pedidos(codigo,id_usuario,id_estado_pedido,id_tipo_entrega,
            nombre_envio,correo_contacto,telefono_envio,subtotal)
            SELECT $1,$2,e.id_estado_pedido,t.id_tipo_entrega,'Fixture','buyer@example.invalid','123456789',125
            FROM public.estados_pedido e CROSS JOIN public.tipos_entrega t WHERE e.nombre='PENDIENTE' AND t.nombre='RECOJO_EN_TIENDA'
            RETURNING id_pedido`,['RECO-'+n,account('one')]);
        await owner.query(`INSERT INTO public.pedido_detalle(id_pedido,id_producto,cantidad,precio_unitario,nombre_producto,sku_producto)
            SELECT $1,id_producto,1,precio,nombre,sku FROM public.productos WHERE id_producto=ANY($2::int[])`,[order.id_pedido,[a,c]]);
        await owner.query(`INSERT INTO public.pagos(id_pedido,id_metodo_pago,id_estado_pago,monto,clave_idempotencia)
            SELECT $1,m.id_metodo_pago,e.id_estado_pago,125,$2 FROM public.metodos_pago m CROSS JOIN public.estados_pago e
            WHERE m.nombre=$3 AND e.nombre=$4`,[order.id_pedido,'RECO-'+n,method,result]);
    }
    await purchase(1,'STRIPE_SIMULADO','APROBADO');
    await purchase(2,'METODO_FIXTURE_VERIFICABLE','RECHAZADO');
    assert.deepEqual((await home()).masVendidos,[]);
    await purchase(3,'METODO_FIXTURE_VERIFICABLE','APROBADO');
    assert.deepEqual((await product(a)).juntos,[]);
    await purchase(4,'METODO_FIXTURE_VERIFICABLE','APROBADO');
    assert.deepEqual(codes((await product(a)).juntos),[c]);
    assert.deepEqual(new Set(codes((await home()).masVendidos)),new Set([a,c]));
    if (process.env.UNISHOP_RECOMMENDATION_BENCH==='true') {
        await owner.query(`INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,marca,precio,stock,caracteristicas)
            SELECT 1+n%3,e.id_estado_producto,'BENCH-RECO-'||n,'Artículo de rendimiento '||n,
                'Marca '||(n%20),25+n%300,15,'Memoria de ensayo'
            FROM generate_series(1,2000) n CROSS JOIN public.estados_producto e WHERE e.nombre='ACTIVO'`);
        await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol)
            SELECT 'Cuenta de rendimiento','bench-reco-'||n||'@example.invalid','bench-reco-'||n,r.id_rol
            FROM generate_series(1,600) n CROSS JOIN public.roles r WHERE r.nombre='CLIENTE'`);
        await owner.query(`WITH actors AS (SELECT array_agg(id_usuario ORDER BY id_usuario) a FROM public.usuarios WHERE firebase_uid LIKE 'bench-reco-%')
            INSERT INTO public.pedidos(codigo,id_usuario,id_estado_pedido,id_tipo_entrega,nombre_envio,correo_contacto,telefono_envio,subtotal,fecha_pedido)
            SELECT 'BENCH-RECO-'||n,a[1+n%600],e.id_estado_pedido,t.id_tipo_entrega,'Fixture','buyer@example.invalid','123456789',
              100,now()-(n%30)*interval '1 day' FROM generate_series(1,8000) n CROSS JOIN actors
            CROSS JOIN public.estados_pedido e CROSS JOIN public.tipos_entrega t WHERE e.nombre='PAGADO' AND t.nombre='RECOJO_EN_TIENDA'`);
        await owner.query(`WITH items AS (SELECT array_agg(id_producto ORDER BY id_producto) p FROM public.productos WHERE sku LIKE 'BENCH-RECO-%')
            INSERT INTO public.pedido_detalle(id_pedido,id_producto,cantidad,precio_unitario,nombre_producto,sku_producto)
            SELECT o.id_pedido,p[1+(o.id_pedido+n)%2000],1,50,'Fixture','BENCH-RECO'
            FROM public.pedidos o CROSS JOIN items CROSS JOIN generate_series(1,2) n WHERE o.codigo LIKE 'BENCH-RECO-%'`);
        await owner.query(`INSERT INTO public.pagos(id_pedido,id_metodo_pago,id_estado_pago,monto,clave_idempotencia,fecha_pago)
            SELECT o.id_pedido,m.id_metodo_pago,e.id_estado_pago,100,o.codigo,o.fecha_pedido FROM public.pedidos o
            CROSS JOIN public.metodos_pago m CROSS JOIN public.estados_pago e
            WHERE o.codigo LIKE 'BENCH-RECO-%' AND m.nombre='METODO_FIXTURE_VERIFICABLE' AND e.nombre='APROBADO'`);
        await owner.query(`WITH a AS (SELECT array_agg(id_usuario ORDER BY id_usuario) ids FROM public.usuarios WHERE firebase_uid LIKE 'bench-reco-%'),
            p AS (SELECT array_agg(id_producto ORDER BY id_producto) ids FROM public.productos WHERE sku LIKE 'BENCH-RECO-%')
            INSERT INTO public.historial_consultas(id_usuario,id_producto,fecha_consulta) SELECT a.ids[1+n%600],p.ids[1+(n*13+n/600)%2000],
              now()-(n%30)*interval '1 day' FROM a CROSS JOIN p CROSS JOIN generate_series(1,40000) n`);
        await owner.query('ANALYZE');
        const now=new Date();
        const since=new Date(now.getTime()-30*86400000);
        const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'});
        const dashboard='/admin/dashboard?desde='+date.format(since)+'&hasta='+date.format(now);
        const cases={ inicio:home,ficha:()=>product(a),personal:()=>own('one'),dashboard:()=>call(dashboard,{user:'admin'}) };
        for (const [name,run] of Object.entries(cases)) {
            await run();
            const samples=[];
            for (let iteration=0;iteration<12;iteration++) {
                const started=performance.now();
                await run();
                samples.push(performance.now()-started);
            }
            samples.sort((x,y)=>x-y);
            t.diagnostic(`benchmark ${name}: mediana ${((samples[5]+samples[6])/2).toFixed(1)} ms, p95 ${samples[11].toFixed(1)} ms`);
        }
    }
});
