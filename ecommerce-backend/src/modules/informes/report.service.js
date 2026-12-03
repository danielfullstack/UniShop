import { z } from 'zod';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';
import { methods, states } from '../pedidos/order-policy.js';
import { createReportRepository } from './report.repository.js';

const date = z.iso.date().refine((value) => value >= '2000-01-01' && value <= '2100-12-31');
export const filterSchema = z.strictObject({
    desde:date, hasta:date, categoria:z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647)).optional(),
    estado:z.enum(states).optional(), metodo:z.enum(methods).optional(),
});
export const pageSchema = z.string().regex(/^[1-9]\d{0,3}$/).default('1').transform(Number);
export function parse(schema, value) {
    const result = schema.safeParse(value);
    if (!result.success) throw new HttpError(400,'REPORT_FILTER','Revisa el periodo y filtros.');
    return result.data;
}
export function filter(query) {
    const value = parse(filterSchema,query);
    if (value.hasta < value.desde || Date.parse(value.hasta)-Date.parse(value.desde)>365*86400000) {
        throw new HttpError(400,'REPORT_RANGE','Selecciona un periodo de hasta 366 días.');
    }
    return value;
}

export const labels = {
    aprobado:'Pagos aprobados',simulado:'Aprobado simulado',real:'Aprobado sin marca de simulación',
    pedidos:'Pedidos creados',pagados:'Pedidos con pago aprobado',pendientes:'Pendientes',cancelados:'Cancelados',
    productos:'Productos',activos:'Productos activos',clientes:'Clientes registrados',ticket:'Ticket promedio',
    agotados:'Agotados',bajo:'Stock bajo',unidades:'Unidades',alertas:'Productos con alerta activa',descuentos:'Descuento de cupón',ahorro_productos:'Ahorro de promociones registrado',
    periodo:'Periodo',codigo:'Código',cupones:'Descuento de cupón',envio:'Envío',estado:'Estado',fecha:'Fecha en Lima',
    total:'Total',producto:'Producto',sku:'SKU',importe:'Importe',categoria:'Categoría',metodo:'Método de pago',
    pagos:'Pagos',estado_producto:'Publicación',stock:'Stock',stock_minimo:'Stock mínimo',
    disponibilidad:'Disponibilidad',alerta:'Alerta activa',tipo:'Movimiento',stock_anterior:'Stock anterior',
    stock_nuevo:'Stock nuevo',cliente:'Cliente',compras:'Compras',resultado:'Resultado',monto:'Monto',
    origen:'Origen',usos:'Usos',descuento:'Descuento',indicador:'Indicador',valor:'Valor',
};
export const money = new Set(['aprobado','simulado','real','ticket','descuentos','ahorro_productos','cupones','envio','total','importe','monto','descuento']);
export const reports = {
    ventas:{sum:'aprobado',titulo:'Ventas',fields:['periodo','pagados','aprobado','simulado','real','cupones','envio'],bar:'aprobado'},
    pedidos:{sum:'total',titulo:'Pedidos',fields:['codigo','estado','fecha','total']},
    productos:{sum:'unidades',titulo:'Productos más vendidos',fields:['producto','sku','unidades','importe'],bar:'unidades'},
    categorias:{sum:'importe',titulo:'Ventas por categoría',fields:['categoria','unidades','importe'],bar:'importe'},
    inventario:{sum:'stock',titulo:'Inventario',fields:['sku','producto','categoria','estado_producto','stock','stock_minimo','disponibilidad','alerta']},
    movimientos:{sum:'unidades',titulo:'Movimientos de inventario',fields:['sku','producto','tipo','stock_anterior','stock_nuevo','unidades','fecha']},
    clientes:{sum:'compras',titulo:'Clientes frecuentes',fields:['cliente','compras','importe'],bar:'compras'},
    pagos:{sum:'monto',titulo:'Pagos',fields:['codigo','metodo','resultado','monto','origen','fecha']},
    cupones:{sum:'descuento',titulo:'Rendimiento de cupones',fields:['codigo','usos','descuento','aprobado'],bar:'usos'},
    resumen:{titulo:'Resumen general',fields:['indicador','valor']},
};
const charts = { dias:60,meses:13,productos:10,categorias:10,metodos:10,estados:10,clientes:10,cupones:10 };
const pageSize = 20;
const maxExport = 2000;

async function snapshot(pool, work) {
    return withTransaction(pool, async (client) => {
        await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        await client.query("SET LOCAL statement_timeout='5s'");
        return work(createReportRepository(client));
    });
}

function normalize(row) {
    return Object.fromEntries(Object.entries(row).map(([name,value])=>[name,value ?? (money.has(name) ? '0.00' : '0')]));
}

export function createReportService(pool) {
    return {
        categories: () => createReportRepository(pool).categories(),
        dashboard: (filters) => snapshot(pool, async (repo) => {
            const metrics = normalize(await repo.metrics(filters));
            const series = {};
            for (const [name,limit] of Object.entries(charts)) {
                series[name] = await repo.listing(filters,name,limit);
            }
            series.dias.reverse();
            return { metrics,series };
        }),
        report: (filters,type,page) => snapshot(pool, async (repo) => {
            if (!Object.hasOwn(reports,type)) throw new HttpError(404,'REPORT_NOT_FOUND','Informe desconocido.');
            const spec=reports[type], exporting=page===null, limit=exporting ? maxExport : pageSize;
            const totals=normalize(await repo.metrics(filters));
            const rows=type==='resumen' ? Object.entries(totals).map(([name,value])=>({
                indicador: labels[name], valor: money.has(name) ? `PEN ${value}` : value,
            })) : await repo.listing(filters,type,limit+1,exporting ? 0 : (page-1)*pageSize);
            const columnTotal=spec.sum ? { key:spec.sum,label:labels[spec.sum],
                money:money.has(spec.sum), value:await repo.total(filters,type,spec.sum) } : null;
            if (exporting && rows.length>maxExport) throw new HttpError(422,'REPORT_TOO_LARGE','Reduce el periodo a 2000 filas o menos.');
            return { titulo:spec.titulo,bar:spec.bar,columns:spec.fields.map((key)=>({ key,label:labels[key],money:money.has(key) })),
                rows:rows.slice(0,limit),totals,columnTotal,page,next:rows.length>limit,filters };
        }),
    };
}
