import { Router } from 'express';
import { createCmsMedia } from './cms.media.js';
import { createCmsPublication } from './cms.publication.js';

export function cmsPublicRoutes(database, { enabled, storage, secret }) {
    const router = Router();
    const publication = createCmsPublication(database, createCmsMedia(null, storage, secret));
    router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
    router.get('/', async (_req, res) => res.json({ data: enabled ? await publication.manifest() : null }));
    router.get('/imagenes/:id', async (req, res) => {
        const id = req.params.id;
        if (!enabled || !/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) return res.sendStatus(404);
        const image = await publication.image(id);
        if (!image) return res.sendStatus(404);
        res.set('Cross-Origin-Resource-Policy', 'cross-origin').type(image.mime).send(image.bytes);
    });
    return router;
}
