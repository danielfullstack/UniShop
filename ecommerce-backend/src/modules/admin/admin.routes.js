import { Router } from 'express';
import { authenticate, requireRole, resolveActiveUser } from '../../middleware/auth.js';
import { HttpError } from '../../shared/httpError.js';
import { createUserRepository } from '../usuarios/usuario.repository.js';
import { createUserService } from '../usuarios/usuario.service.js';
import { adminImageRoutes } from '../imagenes/image.routes.js';
import { registerInventoryRoutes } from '../inventario/inventory.controller.js';
import { customerRoutes } from '../clientes/customer.routes.js';
import { adminNotificationRoutes } from '../notificaciones/adminNotification.routes.js';
import { adminRoleRoutes } from '../roles/adminRole.routes.js';
import { couponRoutes } from '../cupones/coupon.routes.js';
import { relationRoutes } from '../recomendaciones/relation.routes.js';
import { cmsRoutes } from '../cms/cms.routes.js';
import { createAdminController } from './admin.controller.js';
import { createAdminRepository } from './admin.repository.js';
import { createAdminService } from './admin.service.js';
import { createProductImportService, productImportRows } from './productImport.service.js';

const transient = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', '57P01', '57P02', '57P03', '53300', '57014', '55P03']);
const isUnavailable = (error) => transient.has(error?.code) || /^08/.test(error?.code ?? '') ||
    /^(timeout exceeded when trying to connect|Connection terminated|Query read timeout)/.test(error?.message ?? '') ||
    (error instanceof AggregateError && error.errors.some(isUnavailable));

function adminErrors(error, _req, _res, next) {
    if (error?.code === '23505' && error.constraint === 'productos_sku_key') {
        return next(new HttpError(409, 'SKU_CONFLICT', 'Ya existe un producto con ese SKU.'));
    }
    if (error?.code === '23505' && error.constraint === 'categorias_nombre_key') {
        return next(new HttpError(409, 'CATEGORY_CONFLICT', 'Ya existe una categoría con ese nombre.'));
    }
    if (error?.code === '23503' && error.constraint === 'productos_id_categoria_fkey') {
        return next(new HttpError(400, 'CATEGORY_NOT_FOUND', 'La categoría seleccionada no existe.'));
    }
    if (isUnavailable(error)) return next(new HttpError(503, 'ADMIN_UNAVAILABLE', 'Administración temporalmente no disponible.'));
    return next(error);
}

export function adminRoutes(database, verifyToken, images, cms) {
    const router = Router();
    const users = createUserService(createUserRepository(database));
    const admin = createAdminController(createAdminService(database, createAdminRepository, images));
    const productImport = createProductImportService(database);
    const importRows = (req) => {
        const payload = req.body && Object.keys(req.body).length === 1 && Array.isArray(req.body.filas)
            ? productImportRows.safeParse(req.body.filas) : null;
        if (!payload?.success) throw new HttpError(400, 'PRODUCT_IMPORT_INVALID',
            'El archivo debe incluir entre 1 y 50 filas de productos válidas.');
        return payload.data;
    };

    router.use((_req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });
    router.use(authenticate(verifyToken), resolveActiveUser(users), requireRole('ADMINISTRADOR'));
    router.get('/productos', admin.listProducts);
    router.post('/productos/importacion/previsualizar', async (req, res) =>
        res.json({ data: await productImport.preview(importRows(req)) }));
    router.post('/productos/importacion', async (req, res) =>
        res.status(201).json({ data: await productImport.import(importRows(req), req.authUser.id_usuario) }));
    router.get('/productos/:id', admin.getProduct);
    router.post('/productos', admin.createProduct);
    router.patch('/productos/:id', admin.updateProduct);
    router.patch('/productos/:id/estado', admin.changeState);
    router.get('/categorias', admin.listCategories);
    router.post('/categorias', admin.createCategory);
    router.patch('/categorias/:id', admin.updateCategory);
    router.use('/clientes', customerRoutes(database));
    router.use('/notificaciones', adminNotificationRoutes(database));
    router.use('/roles-permisos', adminRoleRoutes(database));
    router.use('/cupones', couponRoutes(database));
    router.use('/productos/:id/relaciones', relationRoutes(database));
    router.use('/cms', cmsRoutes(database, cms));
    router.use(adminImageRoutes(images));
    registerInventoryRoutes(router, database);
    router.use(adminErrors);
    return router;
}
