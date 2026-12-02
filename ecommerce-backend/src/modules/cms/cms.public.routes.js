import { Router } from 'express';
import { commercialQuery } from './cms.commercial.js';
import { createCmsMedia } from './cms.media.js';
import { createCmsPublication } from './cms.publication.js';

export function cmsPublicRoutes(database, { enabled, commercialEnabled, storage, secret }) {
    const router = Router();
    const media = createCmsMedia(null, storage, secret);
    const publication = createCmsPublication(database, media);
    router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
    router.get('/', async (_req, res) => res.json({ data: enabled ? await publication.manifest() : null }));
    router.get('/secciones', async (_req,res) => res.json({ data: enabled && commercialEnabled
        ? await commercialQuery(database,'SELECT cms.web_portada() AS result') : null }));
    router.get('/logo/:id', async (req,res) => {
        if (!enabled || !commercialEnabled || !/^[1-9]\d{0,18}$/.test(req.params.id) ||
            BigInt(req.params.id)>9223372036854775807n) return res.sendStatus(404);
        const sql='SELECT cms.web_logo($1) AS result';
        const row=await commercialQuery(database,sql,[req.params.id]);
        if (!row) return res.sendStatus(404);
        const image=await media.verifiedImage(row);
        const current=await commercialQuery(database,sql,[req.params.id]);
        if (current?.generacion!==row.generacion) return res.sendStatus(404);
        res.set('Cross-Origin-Resource-Policy','cross-origin').type(image.mime).send(image.bytes);
    });
    router.get('/imagenes/:id', async (req, res) => {
        const id = req.params.id;
        if (!enabled || !/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) return res.sendStatus(404);
        const image = await publication.image(id);
        if (!image) return res.sendStatus(404);
        res.set('Cross-Origin-Resource-Policy', 'cross-origin').type(image.mime).send(image.bytes);
    });
    return router;
}
