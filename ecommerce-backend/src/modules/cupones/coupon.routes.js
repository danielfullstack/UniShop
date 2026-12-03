import { withTransaction } from '../../db/transaction.js';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { createCouponRepository } from './coupon.repository.js';

const types = ['PORCENTAJE','MONTO_FIJO','ENVIO_GRATIS'];
const statuses = ['ACTIVO','INACTIVO','PROGRAMADO','VENCIDO'];
const amount = z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
const date = z.iso.datetime({ offset:true }).refine((date)=>Number.isFinite(Date.parse(date)));
const id = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const version = z.string().regex(/^\d{1,10}$/);
const config = z.strictObject({
    codigo:z.string().trim().toUpperCase().min(1).max(50).regex(/^[^\p{Cc}]+$/u),
    nombre:z.string().trim().min(1).max(100),
    descripcion:z.string().trim().max(2000).nullable(),
    tipo_descuento:z.enum(types),
    valor:amount, compra_minima:amount,
    fecha_inicio:date, fecha_fin:date.nullable(), activo:z.boolean(),
});
const validDiscount = ({ tipo_descuento,valor }) => tipo_descuento==='ENVIO_GRATIS' ? Number(valor)===0 :
    Number(valor)>0 && (tipo_descuento!=='PORCENTAJE' || Number(valor)<=100);
const checks = (schema) => schema.refine(validDiscount,'COUPON_VALUE').refine(
    ({ fecha_inicio,fecha_fin })=>fecha_fin===null || Date.parse(fecha_fin)>Date.parse(fecha_inicio),'COUPON_DATES');
const list = z.strictObject({
    q:z.string().trim().max(100).default(''),
    estado:z.enum(statuses).optional(), tipo:z.enum(types).optional(),
    pagina:z.string().regex(/^[1-9]\d{0,3}$/).default('1').transform(Number),
});

function parse(schema,value) {
    const result=schema.safeParse(value);
    if (result.success) return result.data;
    const code=result.error.issues.find(({message})=>['COUPON_VALUE','COUPON_DATES'].includes(message))?.message ?? 'COUPON_INVALID';
    throw new HttpError(400,code,'Revisa la configuración del cupón.');
}

export function couponRoutes(database) {
    const router=Router();
    const repo=createCouponRepository(database);
    const write=(_req,work)=>withTransaction(database,(db)=>work(createCouponRepository(db)));
    router.get('/',async (req,res)=>res.json({data:await repo.list(parse(list,req.query))}));
    router.post('/',async (req,res)=>res.status(201).json({data:await write(req,(store)=>store.create(parse(checks(config),req.body)))}));
    router.patch('/:id',async (req,res)=>{
        const {version:expected,...body}=parse(checks(config.extend({version})),req.body);
        res.json({data:await write(req,(store)=>store.update(parse(id,req.params.id),expected,body))});
    });
    router.patch('/:id/estado',async (req,res)=>{
        const {version:expected,activo}=parse(z.strictObject({version,activo:z.boolean()}),req.body);
        res.json({data:await write(req,(store)=>store.update(parse(id,req.params.id),expected,{activo}))});
    });
    router.use((error,_req,_res,next)=>{
        if (error.code==='23505' && error.constraint==='cupones_codigo_key') {
            return next(new HttpError(409,'COUPON_CODE_CONFLICT','Ya existe un cupón con ese código.'));
        }
        if (error.code==='23503' && error.constraint==='fk_pedidos_cupon') {
            return next(new HttpError(409,'COUPON_CODE_IN_USE','El código está asociado a pedidos y debe conservarse.'));
        }
        return next(error);
    });
    return router;
}
