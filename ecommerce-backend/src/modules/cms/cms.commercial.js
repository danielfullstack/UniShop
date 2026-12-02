import { raw } from 'express';
import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { imageUploadIdPattern } from '../imagenes/image.reference.js';
import { isImageType } from '../imagenes/image.limits.js';

const id = z.string().regex(/^[1-9]\d{0,18}$/).refine((v) => BigInt(v) <= 9223372036854775807n);
const text = (max) => z.string().trim().min(1).max(max).refine((v) => !v.includes('\0'));
const productId = z.number().int().min(1).max(2147483647);
const date = z.iso.datetime({ offset: true });
const section = z.strictObject({
    tipo: z.enum(['CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO','CATEGORIAS','OFERTAS','DESTACADOS','MARCAS','NUEVOS']),
    visible: z.boolean(), titulo: text(120).nullable(), limite: z.number().int().min(1).max(12),
    items: z.array(text(100)).max(12),
}).refine(({ tipo, items, limite }) => items.length <= limite && new Set(items).size === items.length &&
    (['CATEGORIAS','DESTACADOS'].includes(tipo) ? items.every((item) => /^[1-9]\d{0,9}$/.test(item)) :
        tipo === 'MARCAS' || items.length === 0));
const config = z.strictObject({
    nombre: text(100), logoId: id.nullable(), footer: text(500).nullable(),
    email: z.email().max(254).nullable(), telefono: z.string().regex(/^[+\d ()-]{4,24}$/).nullable(),
    secciones: z.array(section).min(1).max(8),
    enlaces: z.array(z.strictObject({
        tipo: z.enum(['AYUDA','POLITICA','RED','BENEFICIO']),etiqueta:text(100),
        descripcion:text(250).nullable(),destino:text(512).nullable(),
    })).max(20),
});
const trade = z.strictObject({
    nombre: text(120), inicio: date, fin: date, estado: z.enum(['BORRADOR','HABILITADA','DESACTIVADA']),
    productos: z.array(productId).min(1).max(100),
});
const campaigns = trade.extend({ descripcion: text(500).nullable() })
    .refine((v) => Date.parse(v.fin) > Date.parse(v.inicio));
const promotions = trade.extend({
    campana:id.nullable(), tipo:z.enum(['PORCENTAJE','PRECIO_FIJO']),
    porcentaje:z.number().min(.01).max(99.99).nullable(), precio_fijo:z.number().min(.01).max(99999999.99).nullable(),
    prioridad:z.number().int().min(0).max(100),
}).refine((v) => Date.parse(v.fin) > Date.parse(v.inicio) &&
    (v.tipo === 'PORCENTAJE' ? v.porcentaje !== null && v.precio_fijo === null : v.precio_fijo !== null && v.porcentaje === null));

export async function commercialQuery(database, sql, values = []) {
    try {
        const {rows:[row]} = await database.query(sql, values);
        return row.result;
    } catch (err) {
        if (['42501','42883'].includes(err.code)) throw new HttpError(503,'CMS_DISABLED','El CMS comercial no está disponible.');
        if (err.code === '55000' || err.code === '40001') throw new HttpError(412,'CMS_CONFLICT','Recarga la versión del CMS antes de guardar.');
        if (/^(22|23)/.test(err.code ?? '')) throw new HttpError(422,'CMS_INVALID','Revisa secciones, productos, enlaces, importes y vigencias.');
        throw err;
    }
}

export function registerCmsCommercial(router, { database, actor, media, enabled, parse, version, send }) {
    const query = (sql, args) => commercialQuery(database, sql, args);
    router.get('/comercial/estado', (_req,res) => send(res,{ habilitado:Boolean(enabled) }));
    router.use(['/comercial','/borradores/:id/configuracion','/borradores/:id/vista-comercial'], (_req,_res,next) => {
        if (enabled) return next();
        return next(new HttpError(503,'CMS_DISABLED','El CMS comercial no está disponible.'));
    });
    const configure = async (req,res,dato) => {
        const result = await query('SELECT cms.web_configuracion($1,$2,$3,$4) AS result',
            [actor(req),parse(id,req.params.id),dato ? version(req) : null,dato]);
        if (!result) throw new HttpError(404,'CMS_NOT_FOUND','Borrador no disponible.');
        send(res,result);
    };
    router.get('/borradores/:id/configuracion',(req,res) => configure(req,res,null));
    router.patch('/borradores/:id/configuracion',(req,res) => configure(req,res,parse(config,req.body)));
    router.get('/borradores/:id/vista-comercial',async (req,res) => send(res,await query(
        'SELECT cms.web_portada($1,$2) AS result',[actor(req),parse(id,req.params.id)])));
    router.get('/comercial',async (req,res) => send(res,await query(
        'SELECT cms.web_comercio($1,NULL,NULL,NULL,NULL) AS result',[actor(req)])));
    const saveTrade = async (req,res) => {
        const clase=parse(z.enum(['campanas','promociones']),req.params.clase);
        const clave=req.params.id ? parse(id,req.params.id) : null;
        const body=parse(clase==='campanas' ? campaigns : promotions,req.body);
        send(res,await query('SELECT cms.web_comercio($1,$2,$3,$4,$5) AS result',
            [actor(req),clase,clave,clave ? version(req) : null,body]),clave ? 200 : 201);
    };
    router.post('/comercial/operaciones/:clase',saveTrade);
    router.patch('/comercial/operaciones/:clase/:id',saveTrade);
    router.get('/comercial/logos',async (req,res) => send(res,await media.list(actor(req),'LOGO')));
    router.post('/comercial/logos',raw({type:(req)=>isImageType(req.get('Content-Type')),limit:'1mb',inflate:false}),
        async (req,res)=>send(res,await media.upload(actor(req),
            parse(z.string().regex(imageUploadIdPattern),req.get('Idempotency-Key')),req.body,req.get('Content-Type'),'LOGO')));
    router.get('/comercial/logos/:id',async (req,res) => {
        const image=await media.preview(actor(req),parse(id,req.params.id),'LOGO');
        res.set('Cross-Origin-Resource-Policy','cross-origin').type(image.mime).send(image.bytes);
    });
}
