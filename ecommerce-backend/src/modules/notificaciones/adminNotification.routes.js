import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { parse,pageSchema } from '../informes/report.service.js';
import { createAdminNotificationRepository } from './adminNotification.repository.js';

const types=['PEDIDO_CONFIRMADO','PAGO_APROBADO','PAGO_RECHAZADO','ESTADO_PEDIDO','STOCK_BAJO','AGOTADO'];
const date=z.iso.date().refine((d)=>d>='2000-01-01'&&d<='2100-12-31');
const dateLima=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'});
const query=z.strictObject({ desde:date.optional(),hasta:date.optional(),tipo:z.enum(types).optional() });
const key=z.string().regex(/^(pedido|pago|estado|stock)-[1-9]\d{0,9}$/);
const day=(from,delta)=>new Date(Date.parse(from+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10);
function filter(input) {
    const f=parse(query,input);
    const end=f.hasta ?? (f.desde ? day(f.desde,29) : dateLima.format(new Date()));
    const start=f.desde ?? day(end,-29);
    if (start>end || Date.parse(end)-Date.parse(start)>365*86400000) {
        throw new HttpError(400,'REPORT_RANGE','El periodo debe tener hasta 366 días.');
    }
    return {desde:start,hasta:end,tipo:f.tipo};
}

export function adminNotificationRoutes(database) {
    const router=Router(), repo=createAdminNotificationRepository(database);
    const actor=(req)=>req.authUser.id_usuario;
    router.get('/',async (req,res)=>{
        const {pagina,leida,...fields}=req.query;
        const f=filter(fields), read=parse(z.enum(['true','false']).optional(),leida);
        res.json({data:{...await repo.list(actor(req),{...f,leida:read===undefined ? undefined : read==='true'},parse(pageSchema,pagina)),
            periodo:{desde:f.desde,hasta:f.hasta}}});
    });
    router.get('/contador',async (req,res)=>res.json({data:await repo.count(actor(req),filter(req.query))}));
    router.patch('/leidas',async (req,res)=>res.json({data:await repo.mark(actor(req),filter(req.query))}));
    router.patch('/:key/leida',async (req,res)=>{
        const result=await repo.mark(actor(req),filter(req.query),parse(key,req.params.key).replace("-",":"));
        if (!result.existe) throw new HttpError(404,'NOTICE_NOT_FOUND','La notificación no pertenece al periodo consultado.');
        res.json({data:{marcadas:result.marcadas}});
    });
    return router;
}
