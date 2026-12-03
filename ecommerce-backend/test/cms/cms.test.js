import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';
import { createImageAttestation } from '../../src/modules/imagenes/image.attestation.js';
import { validateImage } from '../../src/modules/imagenes/image.validator.js';
import { sha256 } from '../../src/shared/hash.js';
import { demoImageSecret, simulatedImages, tinyImage } from '../support/image-storage.js';

test('CMS privado en PostgreSQL descartable y Storage simulado', async (t) => {
    const ownerUrl = new URL(process.env.UNISHOP_CMS_TEST_OWNER_URL);
    const appUrl = new URL(process.env.UNISHOP_CMS_TEST_APP_URL);
    for (const url of [ownerUrl, appUrl]) {
        assert.equal(url.hostname, '127.0.0.1');
        assert.equal(url.port, '55461');
        assert.equal(url.pathname, '/unishop_cms_nueva_test');
    }
    assert.equal(process.env.NODE_ENV, 'test');
    const database = new pg.Pool({ connectionString: appUrl.href });
    const owner = new pg.Pool({ connectionString: ownerUrl.href });
    t.after(async () => { await database.end(); await owner.end(); });
    const admin = 'cms-api-admin', customer = 'cms-api-customer', other = 'cms-api-other', inactive = 'cms-api-inactive';
    await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol,estado)
        SELECT 'Perfil sintético',v.uid||'@example.invalid',v.uid,r.id_rol,v.activo
        FROM (VALUES ($1::text,'ADMINISTRADOR',true),($2,'CLIENTE',true),
            ($3,'ADMINISTRADOR',true),($4,'ADMINISTRADOR',false)) v(uid,rol,activo)
        JOIN public.roles r ON r.nombre=v.rol`, [admin,customer,other,inactive]);
    const tokens = { admin, cliente: customer, otro: other, inactivo: inactive };
    const storage = simulatedImages();
    async function serve(cmsEnabled, cmsPublicationEnabled = false, cmsCommercialEnabled = false) {
        const server = createApp({ database, cmsEnabled, cmsPublicationEnabled, cmsCommercialEnabled, corsOrigin: 'http://127.0.0.1',
            imageStorage: storage, imageSecret: demoImageSecret, logger: () => {},
            verifyToken: async (token) => ({ uid: tokens[token.split('.')[0]] }) }).listen(0,'127.0.0.1');
        await once(server,'listening');
        t.after(() => new Promise((resolve) => server.close(resolve)));
        return server;
    }
    const server = await serve(true);
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    async function req(path, { token = 'admin.x.y', body, file, key, version, method = 'GET' } = {}) {
        const headers = {};
        if (token) headers.Authorization = 'Bearer ' + token;
        if (body) headers['Content-Type'] = 'application/json';
        if (file) headers['Content-Type'] = 'image/png';
        if (key) headers['Idempotency-Key'] = key;
        if (version) headers['If-Match'] = `"${version}"`;
        return fetch(base + '/admin/cms' + path, { method, headers, body: file ?? (body && JSON.stringify(body)) });
    }
    const uploaded = async (file, key = randomUUID()) => req('/recursos', { method:'POST',file,key });
    async function json(response, status) {
        assert.equal(response.status,status, response.status === status ? undefined : await response.clone().text());
        return (await response.json()).data;
    }

    await t.test('autorización HTTP y rol SQL acotado', async () => {
        assert.equal((await req('/borradores',{ token:null })).status,401);
        assert.equal((await req('/borradores',{ token:'cliente.x.y' })).status,403);
        assert.equal((await req('/borradores',{ token:'inactivo.x.y' })).status,403);
        assert.deepEqual(await json(await req('/borradores'),200),[]);
        assert.equal((await req('/borradores/invalid')).status,400);
        const { rows:[priv] } = await database.query(`SELECT
            has_table_privilege(current_user,'cms.cms_banners','SELECT,INSERT,UPDATE,DELETE') dml,
            has_function_privilege(current_user,'cms.publicar(bigint,bigint,bigint,int,uuid)','EXECUTE') publicar,
            has_schema_privilege(current_user,'cms','CREATE') ddl`);
        assert.deepEqual(priv,{ dml:false, publicar:false, ddl:false });
        assert.equal(await json(await fetch(base + '/inicio'),200),null);
    });

    await t.test('actor exclusivo de la sesión y flag cerrado', async () => {
        const disabled = await serve(false);
        const result = await fetch(`http://127.0.0.1:${disabled.address().port}/api/v1/admin/cms/borradores`, {
            method: 'POST', headers: { Authorization: 'Bearer admin.x.y' },
        });
        assert.equal(result.status,503);
        assert.equal((await req('/borradores',{method:'POST',body:{actor:1}})).status,400);
        const draft = await json(await req('/borradores',{method:'POST'}),201);
        const { rows:[row] } = await owner.query(`SELECT u.firebase_uid FROM cms.cms_revisiones r
            JOIN public.usuarios u ON u.id_usuario=r.creado_por WHERE r.id=$1`,[draft.id]);
        assert.equal(row.firebase_uid,admin);
        assert.equal((await req('/recursos/1/reconciliacion',{method:'POST',body:{generacion:'1',hash:'fake'}})).status,400);
        assert.equal((await req('/recursos',{method:'POST',key:randomUUID(),body:{bucket:'other',objeto:'arbitrario'}})).status,415);
        await assert.rejects(database.query('SET ROLE unishop_dev_cms_web_exec'),{code:'42501'});
        await assert.rejects(database.query('UPDATE cms.cms_eventos SET fecha=fecha'),{code:'42501'});
        await assert.rejects(database.query('SELECT cms.publicar(1,1,1,1,gen_random_uuid())'),{code:'42501'});
        const actorId = (await owner.query('SELECT id_usuario FROM public.usuarios WHERE firebase_uid=$1',[admin])).rows[0].id_usuario;
        for (const data of [{ revision:draft.id }, { revision:draft.id,version:'0' }, { revision:' 1',version:'1' }]) {
            await assert.rejects(database.query('SELECT cms.web_editor($1,$2,$3)',[actorId,'orden',data]),{code:'22023'});
        }
    });

    let image;
    await t.test('formatos, idempotencia, generación y verificación HMAC', async () => {
        const bytes = await tinyImage('blue'), key = randomUUID();
        assert.equal((await uploaded(Buffer.from('not an image'))).status,415);
        image = await json(await uploaded(bytes,key),200);
        assert.equal(image.estado,'LISTO');
        assert.deepEqual(await json(await uploaded(bytes,key),200),image);
        assert.equal(storage.objects.size,1);
        assert.equal((await uploaded(await tinyImage('red'),key)).status,409);
        const preview = await req(`/recursos/${image.id}/archivo`);
        assert.equal(preview.status,200);
        assert.equal(preview.headers.get('cache-control'),'no-store');
        assert.equal((await req(`/recursos/${image.id}/archivo`,{token:null})).status,401);
        const entry = storage.objects.values().next().value;
        const generation = entry.data.generation;
        entry.data.generation = '123';
        assert.equal((await req(`/recursos/${image.id}/archivo`)).status,409);
        entry.data.generation = generation;
        const signature = entry.data.metadata.signature;
        entry.data.metadata.signature = 'a'.repeat(64);
        assert.equal((await req(`/recursos/${image.id}/archivo`)).status,409);
        entry.data.metadata.signature = signature;
        assert.equal((await req(`/recursos/${image.id}/archivo`)).status,200);
    });

    await t.test('ambigüedad, fallos de Storage y reconciliación', async () => {
        const bytes = await tinyImage('red'), key = randomUUID();
        storage.fault.afterPut = true;
        try { assert.equal((await json(await uploaded(bytes,key),200)).estado,'LISTO'); }
        finally { storage.fault.afterPut = false; }
        storage.fault.put = true;
        const pendingKey = randomUUID();
        try { assert.equal((await uploaded(bytes,pendingKey)).status,503); }
        finally { storage.fault.put = false; }
        const pending = (await json(await req('/recursos'),200)).find((resource) => resource.estado==='RESERVADO');
        assert.equal((await json(await req(`/recursos/${pending.id}/reconciliacion`,{method:'POST'}),200)).estado,'RESERVADO');
        assert.equal((await json(await uploaded(bytes,pendingKey),200)).id,pending.id);
        assert.equal(storage.removed.length,0);
    });

    await t.test('otro administrador reconcilia bytes verificados y queda auditado', async () => {
        const bytes = await tinyImage('green'), key = randomUUID();
        storage.fault.put = true;
        try { assert.equal((await uploaded(bytes,key)).status,503); }
        finally { storage.fault.put = false; }
        const pending = (await json(await req('/recursos'),200)).find((resource) => resource.estado==='RESERVADO');
        const prepared = await validateImage(bytes,'image/png');
        const name = `cms/banners/${key}`;
        const signed = createImageAttestation(storage.bucket,demoImageSecret)
            .attest(name,prepared,sha256(prepared.data),sha256(bytes));
        await storage.put(name,prepared.data,signed);
        const entry = storage.objects.get(name);
        entry.bytes = Buffer.from(prepared.data);
        entry.bytes[0] ^= 1;
        const endpoint = `/recursos/${pending.id}/reconciliacion`;
        assert.equal((await req(endpoint,{method:'POST',token:'otro.x.y'})).status,409);
        assert.equal((await owner.query('SELECT estado FROM cms.cms_recursos WHERE id=$1',[pending.id])).rows[0].estado,'RESERVADO');
        entry.bytes = prepared.data;
        const confirmed = await json(await req(endpoint,{method:'POST',token:'otro.x.y'}),200);
        assert.equal(confirmed.estado,'LISTO');
        for (const field of ['bucket','objeto','generacion','hash_entrada','hash_contenido','signature']) {
            assert.equal(Object.hasOwn(confirmed,field),false);
        }
        const { rows:[trail] } = await owner.query(`SELECT u.firebase_uid AS reserva,a.firebase_uid AS confirma
            FROM cms.cms_recursos r JOIN public.usuarios u ON u.id_usuario=r.creado_por
            JOIN cms.cms_eventos e ON e.recurso_id=r.id JOIN public.usuarios a ON a.id_usuario=e.actor_id WHERE r.id=$1`,[pending.id]);
        assert.deepEqual(trail,{reserva:admin,confirma:other});
    });

    await t.test('borrador, conflictos, orden, edición y conservación de recursos compartidos', async () => {
        let draft = await json(await req('/borradores',{method:'POST'}),201);
        const path = `/borradores/${draft.id}`;
        const body = { tipo:'CARRUSEL',escritorio:image.id,movil:image.id,titulo:'Inicio sintético',
            subtitulo:null,rotulo:null,altEscritorio:'Imagen de escritorio',altMovil:'Imagen móvil',
            boton:'Explorar',destino:'/catalogo',habilitado:true,inicio:null,fin:null };
        assert.equal((await req(path+'/banners',{method:'POST',body})).status,428);
        assert.equal((await req(path+'/banners',{method:'POST',version:draft.version,body:{...body,destino:'//example.invalid'}})).status,400);
        const concurrent = await Promise.all(['Uno','Dos'].map((titulo) =>
            req(path+'/banners',{method:'POST',version:draft.version,body:{...body,titulo}})));
        assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,412]);
        draft = await json(concurrent.find(r=>r.status===201),201);
        draft = await json(await req(path+'/banners',{method:'POST',version:draft.version,body}),201);
        const ids = draft.banners.map(b=>b.id).reverse();
        for (const invalid of [[ids[0]],[ids[0],ids[0]]]) {
            assert.equal((await req(path+'/orden',{method:'PATCH',version:draft.version,body:{tipo:'CARRUSEL',ids:invalid}})).status,422);
        }
        const another = await json(await req('/borradores',{method:'POST'}),201);
        assert.equal((await req('/borradores/'+another.id+'/banners/'+ids[0],
            {method:'PATCH',version:another.version,body})).status,422);
        assert.equal((await req(path+'/banners/'+ids[0],
            {method:'PATCH',version:draft.version,body:{...body,tipo:'BANNERS_SECUNDARIOS'}})).status,422);
        draft = await json(await req(path+'/orden',{method:'PATCH',version:draft.version,body:{tipo:'CARRUSEL',ids}}),200);
        assert.deepEqual(draft.banners.map(b=>b.id),ids);
        draft = await json(await req(path+'/banners/'+ids[0],{method:'PATCH',version:draft.version,
            body:{...body,titulo:'Trabajo editado',habilitado:false}}),200);
        assert.equal(draft.banners[0].habilitado,false);
        draft = await json(await req(path+'/banners/'+ids[0],{method:'DELETE',version:draft.version}),200);
        assert.equal(draft.banners.length,1);
        assert.equal(draft.banners[0].escritorio,image.id);
        assert.equal((await req(`/recursos/${image.id}/archivo`)).status,200);
        const intermediate = {...body,tipo:'BANNER_INTERMEDIO'};
        draft = await json(await req(path+'/banners',{method:'POST',version:draft.version,body:intermediate}),201);
        assert.equal((await req(path+'/banners',{method:'POST',version:draft.version,body:intermediate})).status,422);
        // Sellado de una fila sintética sin tocar el puntero público.
        await owner.query(`UPDATE cms.cms_revisiones SET estado='SELLADA',sellado_por=creado_por,sellado_en=now() WHERE id=$1`,[draft.id]);
        assert.equal((await req(path+'/banners',{method:'POST',version:draft.version,body})).status,412);
        await assert.rejects(owner.query(`UPDATE cms.cms_banners SET titulo='cambio'
            WHERE seccion_id IN (SELECT id FROM cms.cms_secciones WHERE revision_id=$1)`,[draft.id]),{code:'55000'});
        assert.equal(storage.removed.length,0);
        assert.equal((await owner.query('SELECT revision_publica_id FROM cms.cms_portadas')).rows[0].revision_publica_id,null);
        assert.equal(await json(await fetch(base + '/inicio'),200),null);
    });
    if (process.env.UNISHOP_TEST_CMS_PUBLICATION === 'true') {
        await t.test('publicación, acceso a medios vigentes, nuevo borrador y recuperación', async () => {
            const live = await serve(true,true);
            const root = `http://127.0.0.1:${live.address().port}/api/v1`;
            const call = (path, {method='GET',body,version,token='admin.x.y'} = {}) => fetch(root+path,{
                method, headers: { Authorization:'Bearer '+token,'Content-Type':'application/json',
                    ...(version && {'If-Match':`"${version}"`}) }, body:body && JSON.stringify(body),
            });
            const draftPath = '/admin/cms/borradores';
            const initial = await json(await call('/admin/cms/publicacion'),200);
            assert.equal(initial.publicada,null);
            assert.equal((await call('/admin/cms/publicacion',{token:'cliente.x.y'})).status,403);
            assert.equal((await req('/publicacion')).status,200);
            assert.equal(await json(await fetch(root+'/inicio'),200),null);
            assert.equal((await fetch(root+'/inicio/imagenes/'+image.id)).status,404);
            const mobile = await json(await uploaded(await tinyImage('green')),200);
            const unused = await json(await uploaded(await tinyImage('yellow')),200);
            const draft = await json(await call(draftPath,{method:'POST'}),201);
            const path = draftPath+'/'+draft.id;
            const publish = (version, versionPortada = initial.versionPortada) =>
                call(path+'/publicar',{method:'POST',version,body:{versionPortada}});
            assert.equal((await publish(draft.version)).status,422);
            const body = { tipo:'CARRUSEL', escritorio:image.id, movil:mobile.id, titulo:'Portada de prueba',
                subtitulo:null,rotulo:null,altEscritorio:'Escritorio',altMovil:'Móvil',boton:'Explorar',
                destino:'/catalogo',habilitado:true,inicio:null,fin:null };
            const edited = await json(await call(path+'/banners',{method:'POST',version:draft.version,body}),201);
            const scheduled = await json(await call(path+'/banners',{method:'POST',version:edited.version,
                body:{...body,escritorio:unused.id,inicio:'2099-01-01T00:00:00Z',fin:'2099-02-01T00:00:00Z'}}),201);
            const invalid = await json(await call(path+'/banners',{method:'POST',version:scheduled.version,
                body:{...body,tipo:'BANNERS_SECUNDARIOS',destino:'/catalogo/999999999'}}),201);
            assert.equal((await publish(invalid.version)).status,422);
            const clean = await json(await call(path+'/banners/'+invalid.banners.at(-1).id,
                {method:'DELETE',version:invalid.version}),200);
            assert.equal((await publish(draft.version)).status,412);
            assert.equal((await publish(clean.version,'999')).status,412);
            const stored = [...storage.objects.values()].find(({data}) => data.metadata.sha256 === sha256(
                storage.objects.values().next().value.bytes));
            const savedSignature = stored.data.metadata.signature;
            stored.data.metadata.signature = '0'.repeat(64);
            assert.equal((await publish(clean.version)).status,409);
            stored.data.metadata.signature = savedSignature;
            assert.equal(await json(await fetch(root+'/inicio'),200),null);
            const race = await Promise.all([publish(clean.version),publish(clean.version)]);
            assert.deepEqual(race.map((r)=>r.status).sort(),[200,412]);
            const manifest = await json(await fetch(root+'/inicio'),200);
            assert.deepEqual(manifest.map((b)=>[b.escritorio,b.movil]),[[image.id,mobile.id]]);
            assert(!JSON.stringify(manifest).includes('generacion'));
            for (const resource of [image,mobile]) {
                const response = await fetch(root+'/inicio/imagenes/'+resource.id);
                assert.equal(response.status,200);
                assert.equal(response.headers.get('cache-control'),'no-store');
                assert((await response.arrayBuffer()).byteLength>0);
            }
            assert.equal((await fetch(root+'/inicio/imagenes/'+unused.id)).status,404);
            const next = await json(await call(draftPath,{method:'POST'}),201);
            assert.equal(next.banners[0].titulo,manifest[0].titulo);
            const firstStatus = await json(await call('/admin/cms/publicacion'),200);
            assert.deepEqual(firstStatus.historial.map(({id}) => id),[draft.id]);
            await json(await call(draftPath+'/'+next.id+'/publicar',{
                method:'POST',version:next.version,body:{versionPortada:firstStatus.versionPortada},
            }),200);
            const recovery = await json(await call('/admin/cms/historial/'+draft.id+'/recuperar',{method:'POST'}),201);
            assert.notEqual(recovery.id,next.id);
            assert.equal(recovery.banners[0].escritorio,image.id);
            const status = await json(await call('/admin/cms/publicacion'),200);
            assert.equal(status.publicada,next.id);
            assert.deepEqual(status.historial.map(({id}) => id),[next.id,draft.id]);
            await assert.rejects(database.query('SET ROLE cms_publication_test'),{code:'42501'});
            await assert.rejects(database.query('UPDATE cms.cms_portadas SET revision_publica_id=NULL'),{code:'42501'});
            const {rows:[count]} = await owner.query("SELECT count(*)::int FROM pg_tables WHERE schemaname IN ('public','cms')");
            assert.equal(count.count,39);
            assert.equal(storage.removed.length,0);
        });
    }

    if (process.env.UNISHOP_TEST_CMS_COMMERCIAL === 'true') {
        await t.test('009: portada, logo, campañas, promociones, filtros y recuperación del precio', async () => {
            const live=await serve(true,true,true);
            const root=`http://127.0.0.1:${live.address().port}/api/v1`;
            const api=(path,{method='GET',body,version,token='admin.x.y',file}={})=>fetch(root+path,{
                method,headers:{Authorization:'Bearer '+token,'Content-Type':file?'image/png':'application/json',
                    ...(file && {'Idempotency-Key':randomUUID()}),...(version && {'If-Match':`"${version}"`})},
                body:file ?? (body && JSON.stringify(body)),
            });
            const ns='/admin/cms';
            assert.equal((await api(ns+'/comercial',{token:'cliente.x.y'})).status,403);
            const {rows:[product,otherProduct]}=await owner.query(`INSERT INTO public.productos
                (id_categoria,id_estado_producto,sku,nombre,precio,stock,marca)
                SELECT 1,id_estado_producto,v.sku,v.nombre,v.precio,3,'Marca sintética'
                FROM public.estados_producto CROSS JOIN (VALUES('CMS-T1','Sintético uno',100),('CMS-T2','Sintético dos',70)) v(sku,nombre,precio)
                WHERE estados_producto.nombre='ACTIVO' RETURNING id_producto`);
            const id=product.id_producto;
            const quote={productos:[id],tipo:'PORCENTAJE',valor:'12.55'};
            assert.equal((await api(ns+'/comercial/cotizar',{method:'POST',token:'cliente.x.y',body:quote})).status,403);
            const proposed=await json(await api(ns+'/comercial/cotizar',{method:'POST',body:quote}),200);
            assert.deepEqual(proposed.map(({base,vigente,propuesto,descuento})=>[base,vigente,propuesto,descuento]),
                [['100.00','100.00','87.45','12.55']]);
            assert.equal((await api(ns+'/comercial/cotizar',{method:'POST',body:{...quote,valor:'100'}})).status,400);
            const publication=await json(await api(ns+'/publicacion'),200);
            let draft=await json(await api(ns+'/borradores',{method:'POST'}),201);
            const draftPath=ns+'/borradores/'+draft.id;
            if (!draft.banners.length) {
                const body={tipo:'CARRUSEL',escritorio:image.id,movil:image.id,titulo:'Prueba comercial',
                    subtitulo:null,rotulo:null,altEscritorio:'Escritorio',altMovil:'Móvil',boton:null,
                    destino:null,habilitado:true,inicio:null,fin:null};
                draft=await json(await api(draftPath+'/banners',{method:'POST',body,version:draft.version}),201);
            }
            const logo=await json(await api(ns+'/comercial/logos',{method:'POST',file:await tinyImage('purple')}),200);
            assert.equal((await fetch(root+'/inicio/logo/'+logo.id)).status,404);
            const layout={nombre:'Comercio sintético',logoId:logo.id,footer:'Texto de pruebas',email:null,telefono:null,enlaces:[],
                secciones:[{tipo:'NUEVOS',titulo:null,visible:true,limite:4,items:[]},
                    {tipo:'CARRUSEL',titulo:null,visible:true,limite:5,items:[]},
                    {tipo:'DESTACADOS',titulo:null,visible:true,limite:4,items:[String(id)]},
                    {tipo:'CATEGORIAS',titulo:null,visible:true,limite:8,items:['1']},
                    {tipo:'MARCAS',titulo:null,visible:true,limite:6,items:['marca sintética']},
                    {tipo:'OFERTAS',titulo:null,visible:true,limite:4,items:[]}]};
            const configured=await json(await api(draftPath+'/configuracion',{method:'PATCH',body:layout,version:draft.version}),200);
            assert.deepEqual(configured.secciones.slice(0,3).map((s)=>s.tipo),['NUEVOS','CARRUSEL','DESTACADOS']);
            assert.equal((await api(draftPath+'/configuracion',{method:'PATCH',body:layout,version:draft.version})).status,412);
            const preview=await json(await api(draftPath+'/vista-comercial'),200);
            assert.equal(preview.identidad.nombre,layout.nombre);
            assert.equal(preview.secciones.find((s)=>s.tipo==='DESTACADOS').items[0].productoId,id);
            await json(await api(draftPath+'/publicar',{method:'POST',version:configured.version,
                body:{versionPortada:publication.versionPortada}}),200);
            assert.equal((await json(await fetch(root+'/inicio/secciones'),200)).identidad.nombre,layout.nombre);
            assert.equal((await fetch(root+'/inicio/logo/'+logo.id)).status,200);
            assert.equal((await api(draftPath+'/configuracion',{method:'PATCH',body:layout,version:configured.version})).status,412);

            const dates={inicio:new Date(Date.now()-3600000).toISOString(),fin:new Date(Date.now()+3600000).toISOString()};
            const campaign={nombre:'Campaña sintética',descripcion:null,estado:'HABILITADA',productos:[id],...dates};
            const campaignPath=ns+'/comercial/operaciones/campanas';
            const created=await json(await api(campaignPath,{method:'POST',body:campaign}),201);
            await json(await api(campaignPath+'/'+created.id,{method:'PATCH',body:campaign,version:created.version}),200);
            const promoPath=ns+'/comercial/operaciones/promociones';
            const percent={nombre:'Porcentaje sintético',campana:created.id,tipo:'PORCENTAJE',porcentaje:25,
                precio_fijo:null,prioridad:0,estado:'HABILITADA',productos:[id],...dates};
            const fixed={...percent,nombre:'Precio sintético',tipo:'PRECIO_FIJO',porcentaje:null,precio_fijo:60};
            const item=async ()=>json(await fetch(root+'/productos/'+id),200);
            const percentage=await json(await api(promoPath,{method:'POST',body:percent}),201);
            assert.equal((await item()).precio,100);
            const enabled=await json(await api(promoPath+'/'+percentage.id,{method:'PATCH',body:percent,version:percentage.version}),200);
            assert.equal((await item()).precio,75);
            const price=await json(await api(promoPath,{method:'POST',body:fixed}),201);
            const fixedEnabled=await json(await api(promoPath+'/'+price.id,{method:'PATCH',body:fixed,version:price.version}),200);
            assert.equal((await item()).precio,60);
            assert.equal((await item()).precioAnterior,100);
            const atEnd = await owner.query('SELECT precio_efectivo::float8 AS precio FROM cms.resolver_precios(ARRAY[$1]::int[],$2)',
                [id,dates.fin]);
            assert.equal(atEnd.rows[0].precio,100);
            const atStart = await owner.query('SELECT precio_efectivo::float8 AS precio FROM cms.resolver_precios(ARRAY[$1]::int[],$2)',
                [id,dates.inicio]);
            assert.equal(atStart.rows[0].precio,60);
            const page=await json(await fetch(root+`/productos?ids=${id},${otherProduct.id_producto}&orden=precio_asc`),200);
            assert.equal(page[0].id,String(id));
            assert.equal(page[0].precio,60);
            assert.equal((await json(await fetch(root+'/productos?precioMax=65&oferta=true'),200))[0].id,String(id));
            assert.equal((await json(await fetch(root+'/inicio/secciones'),200)).secciones
                .find((s)=>s.tipo==='OFERTAS').items[0].precioEfectivo,'60.00');
            await json(await api(promoPath+'/'+price.id,{method:'PATCH',body:{...fixed,estado:'DESACTIVADA'},version:fixedEnabled.version}),200);
            assert.equal((await item()).precio,75);
            const expired={...percent,campana:null,inicio:new Date(Date.now()-7200000).toISOString(),fin:new Date(Date.now()-3600000).toISOString()};
            await json(await api(promoPath+'/'+percentage.id,{method:'PATCH',body:expired,version:enabled.version}),200);
            assert.equal((await item()).precio,100);
            assert.equal((await json(await api(ns+'/comercial'),200)).promociones.length,2);
            await assert.rejects(database.query('SELECT * FROM cms.cms_promociones'),{code:'42501'});
            assert.equal(storage.removed.length,0);
        });
    }

});
