import { Router } from 'express';
import { authenticate, requireRole, resolveActiveUser } from '../../middleware/auth.js';
import { HttpError } from '../../shared/httpError.js';
import { createUserRepository } from '../usuarios/usuario.repository.js';
import { createUserService } from '../usuarios/usuario.service.js';
import { createReportService, filter, pageSchema, parse, reports } from './report.service.js';
import { exporters } from './report.export.js';

export function reportRoutes(database,verifyToken) {
    const router=Router(), service=createReportService(database);
    router.use(['/dashboard','/informes'],(_req,res,next)=>{ res.set('Cache-Control','no-store'); next(); },
        authenticate(verifyToken),resolveActiveUser(createUserService(createUserRepository(database))),requireRole('ADMINISTRADOR'));
    router.get('/dashboard',async (req,res)=>res.json({data:await service.dashboard(filter(req.query))}));
    router.get('/informes',async (_req,res)=>res.json({data:{
        categorias:await service.categories(),tipos:Object.entries(reports).map(([id,{titulo}])=>({id,titulo})),
    }}));
    router.get('/informes/:tipo',async (req,res)=>{
        const { pagina,...query }=req.query;
        res.json({data:await service.report(filter(query),req.params.tipo,parse(pageSchema,pagina))});
    });
    router.get('/informes/:tipo/exportar/:formato',async (req,res)=>{
        const {tipo,formato}=req.params;
        if (!Object.hasOwn(exporters,formato)) throw new HttpError(404,'REPORT_FORMAT','Formato no disponible.');
        const report=await service.report(filter(req.query),tipo,null);
        const {write,mime}=exporters[formato];
        res.set('Content-Type',mime).attachment(`unishop-${tipo}.${formato}`).send(await write(report));
    });
    return router;
}
