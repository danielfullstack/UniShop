import { raw, Router } from 'express';
import { createImageController } from './image.controller.js';
import { isImageType, maxImageBytes } from './image.limits.js';

export function adminImageRoutes(service) {
    const router = Router();
    const images = createImageController(service);
    const gallery = '/productos/:id/imagenes';
    router.get(gallery, images.list);
    router.post(gallery, raw({ type: (req) => isImageType(req.get('Content-Type')), limit: maxImageBytes, inflate: false }), images.upload);
    router.get(gallery + '/cargas/:uploadId', images.status);
    router.get(gallery + '/reconciliacion', images.reconcile);
    router.delete(gallery + '/reconciliacion/:uploadId', images.cleanup);
    router.patch(gallery + '/orden', images.order);
    router.patch(gallery + '/:imageId/principal', images.main);
    router.get(gallery + '/:imageId/archivo', images.adminAsset);
    router.delete(gallery + '/:imageId', images.remove);
    return router;
}
