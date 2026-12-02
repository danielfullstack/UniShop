import { Router } from 'express';
import { z } from 'zod';
import { authenticate, resolveActiveUser } from '../../middleware/auth.js';
import { HttpError } from '../../shared/httpError.js';
import { createUserRepository } from '../usuarios/usuario.repository.js';
import { createUserService } from '../usuarios/usuario.service.js';
import { createPurchaseService, maxCartItems, maxFavorites } from './compra.service.js';

const id=z.number().int().min(1).max(2147483647);
const pathId=z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
const cantidad=z.number().int().min(1).max(99);
const item=z.strictObject({id,cantidad});
const items=(max)=>z.array(item).max(max).refine((list)=>new Set(list.map((row)=>row.id)).size===list.length);
const favorites=z.array(id).max(maxFavorites).refine((list)=>new Set(list).size===list.length);

function parse(schema,input) {
    const result=schema.safeParse(input);
    if (!result.success) throw new HttpError(400,'INVALID_PURCHASE_INPUT','Revisa los productos o las cantidades.');
    return result.data;
}
function version(req) {
    const header=req.get('If-Match');
    if (!header) throw new HttpError(428,'CART_VERSION_REQUIRED','Recarga el carrito antes de modificarlo.');
    return parse(z.string().regex(/^\d{1,10}$/),/^"(\d+)"$/.exec(header)?.[1]);
}

export function purchaseRoutes(database,verifyToken,commercialEnabled) {
    const router=Router();
    const service=createPurchaseService(database,commercialEnabled);
    const auth=authenticate(verifyToken);
    const active=resolveActiveUser(createUserService(createUserRepository(database)));
    const user=(req)=>req.authUser.id_usuario;
    const send=(res,data)=>res.json({data});
    const sendCart=(res,data)=>send(res.set('ETag',`"${data.version}"`),data);
    router.use(['/carrito','/favoritos'],(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
    router.post('/carrito/cotizar',async (req,res)=>send(res,await service.quote(
        parse(z.strictObject({items:items(maxFavorites)}),req.body).items)));
    router.use(['/carrito','/favoritos'],auth,active);
    router.get('/carrito',async (req,res)=>sendCart(res,await service.cart(user(req))));
    const put=(increment)=>async (req,res)=>sendCart(res,await service.put(user(req),
        parse(pathId,req.params.id),parse(z.strictObject({cantidad}),req.body).cantidad,
        increment,increment ? undefined : version(req)));
    router.post('/carrito/items/:id',put(true));
    router.put('/carrito/items/:id',put(false));
    router.delete('/carrito/items/:id',async (req,res)=>sendCart(res,await service.remove(user(req),parse(pathId,req.params.id),version(req))));
    router.delete('/carrito',async (req,res)=>sendCart(res,await service.clear(user(req),version(req))));
    router.post('/carrito/sincronizar',async (req,res)=>{
        const body=parse(z.strictObject({clave:z.uuidv4(),items:items(maxCartItems).min(1)}),req.body);
        sendCart(res,await service.sync(user(req),body.clave.toLowerCase(),body.items));
    });
    router.get('/favoritos',async (req,res)=>send(res,{items:await service.favorites(user(req))}));
    router.put('/favoritos/:id',async (req,res)=>send(res,await service.putFavorites(user(req),[parse(pathId,req.params.id)])));
    router.post('/favoritos/sincronizar',async (req,res)=>send(res,await service.putFavorites(user(req),
        parse(z.strictObject({ids:favorites}),req.body).ids)));
    router.delete('/favoritos/:id',async (req,res)=>send(res,{items:await service.removeFavorite(user(req),parse(pathId,req.params.id))}));
    return router;
}
