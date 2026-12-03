import { Router } from 'express';
import { z } from 'zod';
import { authenticate,resolveActiveUser } from '../../middleware/auth.js';
import { lockActiveAccount } from '../usuarios/activeAccount.js';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';
import { createUserRepository } from '../usuarios/usuario.repository.js';
import { createUserService } from '../usuarios/usuario.service.js';
import { createCatalogRepository } from '../catalogo/catalogo.repository.js';
import { toCatalogProduct } from '../catalogo/catalogo.adapter.js';
import { createRecommendationRepository } from './recommendation.repository.js';

export const productId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const bodyId = z.number().int().min(1).max(2147483647);
export const uniqueIds = (max)=>z.array(bodyId).max(max)
    .refine((ids)=>new Set(ids).size===ids.length);
export function parseRecommendation(schema,value) {
    const result=schema.safeParse(value);
    if (!result.success) throw new HttpError(400,'RECOMMENDATION_INVALID','Revisa los datos de la recomendación.');
    return result.data;
}

export function recommendationRoutes(pool, verifyToken, commercialEnabled) {
    const router=Router(), repo=createRecommendationRepository(pool);
    const catalog=createCatalogRepository(pool,{commercialEnabled});
    const auth=[authenticate(verifyToken),resolveActiveUser(createUserService(createUserRepository(pool)))];
    const user=(req)=>req.authUser.id_usuario;
    async function send(res,strategies) {
        const named=await Promise.all(Object.entries(strategies).map(async ([name,select])=>[name,await select()]));
        const rows=await catalog.byIds([...new Set(named.flatMap(([,ids])=>ids))]);
        const products=new Map(rows.map((row)=>[row.id_producto,toCatalogProduct(row)]));
        const sections=Object.fromEntries(named.map(([name,ids])=>[name,ids.map((id)=>products.get(id))
            .filter((product)=>product && (name==='recientes' || product.stock>0)).slice(0,4)]));
        res.json({data:sections});
    }
    const noStore=(_req,res,next)=>{res.set('Cache-Control','no-store');next();};
    router.get('/recomendaciones/inicio',noStore,(_req,res)=>send(res,{
        populares:repo.popular,masVendidos:repo.bestSellers,destacados:repo.featured,
    }));
    router.get('/recomendaciones/productos/:id',noStore,async (req,res)=>{
        const id=parseRecommendation(productId,req.params.id);
        if (!await repo.activeProduct(id)) throw new HttpError(404,'PRODUCT_NOT_FOUND','Producto no publicado.');
        return send(res,{similares:()=>repo.similar(id),complementarios:()=>repo.complementary([id]),juntos:()=>repo.together(id)});
    });
    router.post('/recomendaciones/carrito',noStore,(req,res)=>{
        const {ids}=parseRecommendation(z.strictObject({ids:uniqueIds(60)}),req.body);
        return send(res,{complementarios:()=>ids.length ? repo.complementary(ids) : []});
    });
    router.post('/recomendaciones/recientes',noStore,(req,res)=>{
        const {ids}=parseRecommendation(z.strictObject({ids:uniqueIds(12)}),req.body);
        return send(res,{recientes:()=>ids});
    });
    router.get('/recomendaciones/personales',noStore,...auth,(req,res)=>send(res,{
        paraTi:()=>repo.personal(user(req)),recientes:()=>repo.recent(user(req)),
    }));
    router.post('/recomendaciones/consultas',noStore,...auth,async (req,res)=>{
        const {id}=parseRecommendation(z.strictObject({id:bodyId}),req.body);
        await withTransaction(pool,async (db)=>{
            await lockActiveAccount(db,user(req));
            const history=createRecommendationRepository(db);
            if (await history.activeProduct(id)) await history.recordView(user(req),id);
        });
        res.json({data:null});
    });
    return router;
}
