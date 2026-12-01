import { Router } from 'express';
import { createCatalogController } from './catalogo.controller.js';
import { createCatalogRepository } from './catalogo.repository.js';
import { createCatalogService } from './catalogo.service.js';

export function catalogRoutes(database) {
    const router = Router();
    const controller = createCatalogController(createCatalogService(createCatalogRepository(database)));
    router.get('/productos', controller.list);
    router.get('/productos/:id', controller.get);
    router.get('/categorias', controller.categories);
    return router;
}
