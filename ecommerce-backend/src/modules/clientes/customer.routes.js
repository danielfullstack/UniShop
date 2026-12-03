import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { withTransaction } from '../../db/transaction.js';
import { pageSchema,parse } from '../informes/report.service.js';
import { exporters } from '../informes/report.export.js';
import { createCustomerRepository } from './customer.repository.js';

const date=z.iso.date().refine((value)=>value>='2000-01-01' && value<='2100-12-31');
const directory=z.strictObject({
    q:z.string().trim().max(150).default(''),
    estado:z.enum(['ACTIVO','INACTIVO']).optional(),desde:date.optional(),hasta:date.optional(),
}).refine(({desde,hasta})=>!desde||!hasta||desde<=hasta);
const customerId=z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const state=z.strictObject({ version:z.string().regex(/^\d{1,10}$/),activo:z.boolean() });
const size=20;
const maxExport=2000;
const missing=()=>new HttpError(404,'CUSTOMER_NOT_FOUND','No se encontró un cliente con ese identificador.');
const limaDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'});
const dateRange=(filter)=>{
    const today=limaDate.format(new Date());
    const start=new Date(today+'T00:00:00Z');
    start.setUTCDate(start.getUTCDate()-29);
    return {desde:filter.desde ?? (filter.hasta && filter.hasta<start.toISOString().slice(0,10) ? filter.hasta : start.toISOString().slice(0,10)),
        hasta:filter.hasta ?? (filter.desde && filter.desde>today ? filter.desde : today)};
};
const pageData=(rows,page)=>({items:rows.slice(0,size),pagina:page,siguiente:rows.length>size});
const overviewColumns=[['id','ID cliente'],['nombre','Cliente'],['estado','Estado'],['registro','Registro en Lima']];
const detailColumns=[['codigo','Pedido'],['fecha','Fecha en Lima'],['estado','Estado'],['total','Total PEN'],
    ['aprobado','Aprobado PEN'],['origen','Clasificación del pago']];
const statusLabel=(active)=>active ? 'Activo' : 'Inactivo';
const timestamp=(date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit'}).format(date);

async function sendExport(res,format,name,report) {
    if (!Object.hasOwn(exporters,format)) throw new HttpError(404,'REPORT_FORMAT','Formato no disponible.');
    const {mime,write}=exporters[format];
    res.attachment(`unishop-${name}.${format}`).set('Content-Type',mime).send(await write(report));
}

export function customerRoutes(database) {
    const router=Router();
    const repo=createCustomerRepository(database);
    const read=(work)=>withTransaction(database,async (db)=>{
        await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        return work(createCustomerRepository(db));
    });
    const id=(req)=>parse(customerId,req.params.id);
    router.get('/',async (req,res)=>{
        const {pagina,...query}=req.query;
        const page=parse(pageSchema,pagina), filter=parse(directory,query), period=dateRange(filter);
        res.json({data:await read(async (store)=>({
            ...pageData(await store.list(filter,size+1,(page-1)*size),page), indicadores:await store.summary(period.desde,period.hasta),periodo:period,
        }))});
    });
    router.get('/exportar/:formato',async (req,res)=>{
        const filter=parse(directory,req.query);
        const period=dateRange(filter);
        const report=await read(async (store)=>{
            const rows=await store.list(filter,maxExport+1);
            if (rows.length>maxExport) throw new HttpError(422,'REPORT_TOO_LARGE','Reduce los filtros a 2000 clientes o menos.');
            const m=await store.summary(period.desde,period.hasta);
            return {titulo:'Directorio de clientes',
                context:[`Registro desde ${filter.desde ?? 'sin límite'} hasta ${filter.hasta ?? 'sin límite'} · Estado: ${filter.estado ?? 'Todos'}`,
                    `Resultados del filtro: ${rows.length} · ${filter.q ? 'Con búsqueda aplicada' : 'Sin búsqueda'}`,
                    `Periodo de altas: ${period.desde} a ${period.hasta}`],
                summary:[['Clientes totales',m.total],['Activos',m.activos],['Inactivos',m.inactivos],['Nuevos en el periodo',m.nuevos]],
                columns:overviewColumns.map(([key,label])=>({key,label})),
                rows:rows.map((c)=>({id:c.id,nombre:c.nombre,estado:statusLabel(c.activo),registro:timestamp(c.fecha_registro)})),
            };
        });
        return sendExport(res,req.params.formato,'clientes',report);
    });
    router.get('/:id/pedidos/exportar/:formato',async (req,res)=>{
        const customer=id(req);
        const report=await read(async (store)=>{
            if (!await store.find(customer)) throw missing();
            const rows=await store.orders(customer,maxExport+1);
            if (rows.length>maxExport) throw new HttpError(422,'REPORT_TOO_LARGE','El historial excede 2000 pedidos.');
            const m=await store.metrics(customer);
            return {titulo:'Historial de pedidos del cliente',
                context:[`Cliente #${customer} · Historial completo · PEN`],
                summary:[['Compras aprobadas',m.compras],['Importe acumulado PEN',m.acumulado],['Ticket promedio PEN',m.ticket],
                    ['Compras simuladas aprobadas',m.compras_simuladas],['Importe simulado PEN',m.importe_simulado]],
                columns:detailColumns.map(([key,label])=>({key,label})),
                rows:rows.map((o)=>({...o,fecha:timestamp(o.fecha_pedido),origen:o.simulado===null ? 'Sin pago aprobado' :
                    o.simulado ? 'Simulado' : 'Sin marca de simulación'})),
            };
        });
        return sendExport(res,req.params.formato,`cliente-${customer}-pedidos`,report);
    });
    router.get('/:id',async (req,res)=>{
        const customer=id(req), {pagina,...rest}=req.query;
        parse(z.strictObject({}),rest);
        const page=parse(pageSchema,pagina);
        res.json({data:await read(async (store)=>{
            const profile=await store.find(customer);
            if (!profile) throw missing();
            return {cliente:profile,estadisticas:await store.metrics(customer),
                pedidos:pageData(await store.orders(customer,size+1,(page-1)*size),page)};
        })});
    });
    router.patch('/:id/estado',async (req,res)=>{
        const customer=id(req), actor=req.authUser.id_usuario;
        if (customer===actor) throw new HttpError(403,'CUSTOMER_SELF','No puedes cambiar el estado de tu propia cuenta.');
        const {activo,version}=parse(state,req.body);
        const updated=await withTransaction(database,(db)=>
            createCustomerRepository(db).setActive(customer,actor,version,activo));
        if (!updated) {
            if (!await repo.find(customer)) throw missing();
            throw new HttpError(409,'STALE_VERSION','El cliente cambió. Recarga antes de cambiar su estado.');
        }
        res.json({data:updated});
    });
    return router;
}
