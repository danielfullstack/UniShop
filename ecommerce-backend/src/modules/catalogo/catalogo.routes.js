import { Router } from 'express';
import { createImageController } from '../imagenes/image.controller.js';
import { createCatalogController } from './catalogo.controller.js';
import { createCatalogRepository } from './catalogo.repository.js';
import { createCatalogService } from './catalogo.service.js';

export function catalogRoutes(database, images, options) {
    const router = Router();
    const controller = createCatalogController(createCatalogService(createCatalogRepository(database, options)));
    router.get('/productos', controller.list);
    router.get('/productos/:id', controller.get);
    router.get('/productos/:id/imagenes/:imageId/archivo', createImageController(images).publicAsset);
    router.get('/marcas', controller.brands);
    router.get('/categorias', controller.categories);
    return router;
}
