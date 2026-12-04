import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import pg from 'pg';
import { createApp } from '../../src/app.js';

test('importación masiva valida filas y conserva catálogo e inventario en PostgreSQL descartable',async(t)=>{
    assert.equal(process.env.NODE_ENV,'test');
    const urls=[process.env.UNISHOP_CMS_TEST_OWNER_URL,process.env.UNISHOP_CMS_TEST_APP_URL];
    for(const value of urls){
        const uri=new URL(value);
        assert.equal(uri.hostname,'127.0.0.1');assert.equal(uri.port,'55461');
        assert.equal(uri.pathname,'/unishop_cms_nueva_test');
    }
    const [owner,pool]=urls.map((connectionString)=>new pg.Pool({connectionString}));
    const server=createApp({database:pool,
        verifyToken:async(token)=>({uid:token.split('.')[0]}),logger:()=>{},
    }).listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(async()=>{await new Promise((resolve)=>server.close(resolve));await Promise.all([pool.end(),owner.end()]);});
    const base=`http://127.0.0.1:${server.address().port}/api/v1/admin/productos/importacion`;
    async function request(path,rows,{user='import-admin',status=200}={}){
        const response=await fetch(base+path,{method:'POST',headers:{
            ...(user&&{Authorization:`Bearer ${user}.x.y`}),...(rows&&{'Content-Type':'application/json'}),
        },body:rows&&JSON.stringify({filas:rows})});
        assert.equal(response.status,status,response.status===status?'':await response.clone().text());
        return (await response.json()).data;
    }
    const {rows:[account]}=await owner.query(`INSERT INTO public.usuarios(nombre_completo,email,firebase_uid,id_rol)
        SELECT 'Administrador sintético','import-admin@example.invalid','import-admin',id_rol
        FROM public.roles WHERE nombre='ADMINISTRADOR' RETURNING id_usuario`);
    await owner.query(`INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock)
        SELECT 1,id_estado_producto,'IMPORT-EXISTING','Existente',20,3 FROM public.estados_producto WHERE nombre='EN_EDICION'`);
    const before=Number((await owner.query('SELECT count(*)::int AS value FROM public.productos')).rows[0].value);
    const rows=[
        {fila:2,sku:'NEW-ONE',nombre:'Nuevo de prueba',categoria:'Teclados',precio:'1,299.90',marca:'Marca sintética',stock:7,
            especificacionesTecnicas:'{"memoria":"16 GB"}'},
        {fila:3,sku:'IMPORT-EXISTING',nombre:'No debe sobrescribir',categoria:'Teclados',precio:'30',stock:9},
        {fila:4,sku:'BAD-CATEGORY',nombre:'Categoría ausente',categoria:'Categoría externa',precio:'10'},
        {fila:5,sku:'DUP-FILE',nombre:'Duplicado A',categoria:'Teclados',precio:'10'},
        {fila:6,sku:'dup-file',nombre:'Duplicado B',categoria:'Teclados',precio:'10'},
        {fila:7,sku:'BAD-STOCK',nombre:'Stock inválido',categoria:'Teclados',precio:'10',stock:-1},
    ];
    await request('/previsualizar',rows,{user:null,status:401});
    await request('/previsualizar',rows,{user:'customer',status:403});
    const preview=await request('/previsualizar',rows);
    assert.deepEqual([preview.total,preview.validas,preview.rechazadas],[6,1,5]);
    const byLine=new Map(preview.filas.map((row)=>[row.fila,row]));
    assert.ok(byLine.get(3).errores.some(({codigo})=>codigo==='SKU_YA_EXISTE'));
    assert.ok(byLine.get(4).errores.some(({codigo})=>codigo==='CATEGORIA_NO_EXISTE'));
    assert.ok(byLine.get(5).errores.some(({codigo})=>codigo==='SKU_DUPLICADO_ARCHIVO'));
    assert.ok(byLine.get(6).errores.some(({codigo})=>codigo==='SKU_DUPLICADO_ARCHIVO'));
    assert.ok(byLine.get(7).errores.some(({codigo})=>codigo==='STOCK_INVALIDO'));
    assert.equal(Number((await owner.query('SELECT count(*)::int AS value FROM public.productos')).rows[0].value),before);
    assert.equal(Number((await owner.query('SELECT count(*)::int AS value FROM public.movimientos_inventario')).rows[0].value),0);

    const imported=await request('',rows,{status:201});
    assert.deepEqual([imported.importados,imported.rechazadas],[1,5]);
    const [product]=imported.productos;
    assert.deepEqual([product.fila,product.sku,product.estado,product.stock],[2,'NEW-ONE','EN_EDICION',7]);
    const {rows:[saved]}=await owner.query(`SELECT p.stock,p.precio::text,e.nombre AS estado,p.especificaciones_tecnicas,
        m.tipo_movimiento,m.stock_anterior,m.stock_nuevo,m.id_usuario
        FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
        LEFT JOIN public.movimientos_inventario m USING(id_producto) WHERE p.sku='NEW-ONE'`);
    assert.deepEqual(saved,{stock:7,precio:'1299.90',estado:'EN_EDICION',
        especificaciones_tecnicas:{memoria:'16 GB'},tipo_movimiento:'REPOSICION',stock_anterior:0,stock_nuevo:7,id_usuario:account.id_usuario});
    assert.equal(Number((await owner.query("SELECT count(*)::int AS value FROM public.productos WHERE sku='IMPORT-EXISTING'")).rows[0].value),1);

    await owner.query(`INSERT INTO public.productos(id_categoria,id_estado_producto,sku,nombre,precio,stock)
        SELECT 1,id_estado_producto,'RACE-SKU','Carrera sintética',20,0 FROM public.estados_producto WHERE nombre='EN_EDICION'`);
    const raced=await request('',[{fila:2,sku:'RACE-SKU',nombre:'No reemplazar',categoria:'Teclados',precio:'1'}],{status:201});
    assert.equal(raced.importados,0);
    assert.ok(raced.filas[0].errores.some(({codigo})=>codigo==='SKU_YA_EXISTE'));
});
