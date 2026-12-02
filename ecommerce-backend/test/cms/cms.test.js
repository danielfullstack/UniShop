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
    async function serve(cmsEnabled, cmsPublicationEnabled = false) {
        const server = createApp({ database, cmsEnabled, cmsPublicationEnabled, corsOrigin: 'http://127.0.0.1',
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
        await assert.rejects(database.query('SET ROLE cms_web_executor'),{code:'42501'});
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

});
