import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { withTransaction } from '../../db/transaction.js';
import { parseRecommendation,productId,uniqueIds } from './recommendation.routes.js';

const selection=z.strictObject({ tipo:z.number().int().positive().max(2147483647),ids:uniqueIds(12) });
const missing=()=>new HttpError(404,'PRODUCT_NOT_FOUND','El producto no existe.');

async function relations(db,id) {
    const { rows }=await db.query(`SELECT r.id_relacion AS id,r.id_producto_relacionado AS producto,
        r.id_tipo_relacion AS tipo,p.nombre,p.sku,p.stock,e.nombre AS estado
        FROM public.productos_relacionados r JOIN public.productos p ON p.id_producto=r.id_producto_relacionado
        JOIN public.estados_producto e USING(id_estado_producto)
        WHERE r.id_producto=$1 AND r.activo ORDER BY r.id_tipo_relacion,p.nombre,r.id_relacion`,[id]);
    return rows;
}

export function relationRoutes(database) {
    const router=Router({mergeParams:true});
    const id=(req)=>parseRecommendation(productId,req.params.id);
    router.get('/',async (req,res)=>{
        const source=id(req);
        if (!(await database.query('SELECT 1 FROM public.productos WHERE id_producto=$1',[source])).rowCount) throw missing();
        const { rows:tipos }=await database.query('SELECT id_tipo_relacion AS id,nombre FROM public.tipos_relacion_producto ORDER BY id_tipo_relacion');
        res.json({data:{tipos,items:await relations(database,source)}});
    });
    router.post('/',async (req,res)=>{
        const source=id(req);
        const {tipo,ids}=parseRecommendation(selection,req.body);
        if (!ids.length || ids.includes(source)) throw new HttpError(400,'RELATION_TARGET','Selecciona otros productos.');
        const result=await withTransaction(database,async (db)=>{
            await db.query('SELECT pg_advisory_xact_lock(76392,$1)',[source]);
            const {rows:[check]}=await db.query(`SELECT
                EXISTS (SELECT 1 FROM public.productos WHERE id_producto=$1) AS origen,
                (SELECT count(*)::int FROM public.productos WHERE id_producto=ANY($2::int[])) AS destinos,
                EXISTS(SELECT 1 FROM public.tipos_relacion_producto WHERE id_tipo_relacion=$3) AS tipo,
                (SELECT count(*)::int FROM public.productos_relacionados WHERE id_producto=$1 AND id_tipo_relacion=$3
                    AND activo AND NOT id_producto_relacionado=ANY($2::int[])) AS existentes`,[source,ids,tipo]);
            if (!check.origen) throw missing();
            if (!check.tipo || check.destinos!==ids.length) throw new HttpError(400,'RELATION_TARGET','El tipo o producto relacionado no existe.');
            if (check.existentes+ids.length>24) throw new HttpError(409,'RELATION_LIMIT','Hay un máximo de 24 relaciones activas por tipo.');
            await db.query(`INSERT INTO public.productos_relacionados(id_producto,id_producto_relacionado,id_tipo_relacion)
                SELECT $1,id,$3 FROM unnest($2::int[]) t(id)
                ON CONFLICT(id_producto,id_producto_relacionado,id_tipo_relacion) DO UPDATE SET activo=true
                WHERE NOT productos_relacionados.activo`,[source,ids,tipo]);
            return relations(db,source);
        });
        res.json({data:result});
    });
    router.patch('/:relation/desactivar',async (req,res)=>{
        const source=id(req), relation=parseRecommendation(productId,req.params.relation);
        const result=await withTransaction(database,async (db)=>{
            await db.query('SELECT pg_advisory_xact_lock(76392,$1)',[source]);
            const updated=await db.query(`UPDATE public.productos_relacionados SET activo=false
                WHERE id_producto=$1 AND id_relacion=$2`,[source,relation]);
            if (!updated.rowCount) throw new HttpError(404,'RELATION_NOT_FOUND','La relación no existe.');
            return relations(db,source);
        });
        res.json({data:result});
    });
    return router;
}
