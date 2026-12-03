import assert from 'node:assert/strict';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';
import { csvCell } from '../../src/modules/informes/report.export.js';

test('CSV escapes formula prefixes and preserves negative numbers', () => {
    for (const value of ['=2+2', ' +2', '@test', '\tfoo', '-cmd', '\rtext']) assert.match(csvCell(value),/^"'/);
    assert.equal(csvCell('-123.45'),'"-123.45"');
    assert.equal(csvCell('“Ok”, "prueba"'),'"“Ok”, ""prueba"""');
});

test('reportes HTTP sobre la base descartable de checkout', { skip: !process.env.REPORT_TEST_SOCKET }, async (t) => {
    const socket=process.env.REPORT_TEST_SOCKET;
    assert.match(socket,/^\/tmp\/unishop-3b\.[A-Za-z0-9]+$/);
    const config={host:socket,port:55461,database:'unishop_cms_nueva_test',user:'daniel'};
    const owner=new pg.Pool(config);
    const appPool=new pg.Pool({...config, options:'-c role=unishop_cms_nueva_test_app -c default_transaction_read_only=on'});
    t.after(()=>Promise.all([owner.end(),appPool.end()]));
    const {rows:[runtime]}=await appPool.query(`SELECT current_user,current_database(),current_setting('port') AS port`);
    assert.deepEqual(runtime,{current_user:'unishop_cms_nueva_test_app',current_database:config.database,port:'55461'});
    const {rows:actors}=await owner.query(`SELECT firebase_uid,r.nombre FROM public.usuarios JOIN public.roles r USING(id_rol)
        WHERE email IN ('cliente-sintetico@example.invalid','administrador-sintetico@example.invalid')`);
    const tokens=Object.fromEntries(actors.map(({nombre,firebase_uid})=>[nombre,firebase_uid]));
    assert.ok(tokens.ADMINISTRADOR && tokens.CLIENTE);
    const server=createApp({database:appPool,verifyToken:async (token)=>({uid:tokens[token.split('.')[0]]}),logger:()=>{}}).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>new Promise((resolve)=>server.close(resolve)));
    const base=`http://127.0.0.1:${server.address().port}/api/v1/admin`;
    const baseDay=(await owner.query(`SELECT to_char(min(fecha_pago) AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS dia FROM public.pagos`)).rows[0].dia;
    const query=`desde=${baseDay}&hasta=${baseDay}`;
    async function get(path, admin='ADMINISTRADOR', status=200) {
        const response=await fetch(base+path,{headers:admin ? {Authorization:`Bearer ${admin}.x.y`} : {}});
        assert.equal(response.status,status,response.status===status ? '' : await response.clone().text());
        return response;
    }
    const dashboard=async (args=query)=>(await (await get('/dashboard?'+args)).json()).data;
    await get('/dashboard?'+query,null,401);
    await get('/dashboard?'+query,'CLIENTE',403);
    await get('/dashboard?desde=2024-05-01&hasta=2026-05-01','ADMINISTRADOR',400);
    await get('/dashboard?desde=2026-12-02&hasta=2026-11-30','ADMINISTRADOR',400);
    const started=performance.now();
    const result=await dashboard();
    t.diagnostic(`Dashboard HTTP en fixture local: ${(performance.now()-started).toFixed(1)} ms`);
    const {rows:[expected]}=await owner.query(`SELECT sum(g.monto)::text AS total,round(avg(g.monto),2)::text AS ticket,count(*)::text AS cantidad
        FROM public.pagos g JOIN public.estados_pago e USING(id_estado_pago)
        WHERE (g.fecha_pago AT TIME ZONE 'America/Lima')::date=$1 AND e.nombre='APROBADO'`,[baseDay]);
    assert.equal(result.metrics.aprobado,expected.total);
    assert.equal(result.metrics.ticket,expected.ticket);
    assert.equal(result.metrics.pagados,expected.cantidad);
    assert.equal(result.metrics.simulado,expected.total);
    assert.equal(Number(result.metrics.real),0);
    assert.ok(result.series.productos.length);
    assert.equal(Number((await dashboard('desde=2001-01-01&hasta=2001-01-01')).metrics.aprobado),0);
    for (const type of ['ventas','pedidos','productos','categorias','inventario','movimientos','clientes','pagos','cupones','resumen']) {
        const {data}=await (await get(`/informes/${type}?${query}&pagina=1`)).json();
        assert.deepEqual(data.totals,result.metrics);
        assert.equal(data.page,1);
    }
    for (const format of ['csv','xlsx','pdf']) {
        const response=await get(`/informes/ventas/exportar/${format}?${query}`);
        const file=Buffer.from(await response.arrayBuffer());
        assert.match(response.headers.get('content-disposition'),new RegExp(`unishop-ventas\\.${format}`));
        if (format==='csv') assert.ok(file.toString().includes(expected.total));
        if (format==='xlsx') assert.equal(file.subarray(0,2).toString(),'PK');
        if (format==='pdf') assert.equal(file.subarray(0,5).toString(),'%PDF-');
        if (process.env.REPORT_ARTIFACT_DIR) await writeFile(`${process.env.REPORT_ARTIFACT_DIR}/ventas.${format}`,file);
    }
});
