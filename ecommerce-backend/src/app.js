import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { healthRoutes } from './routes/health.routes.js';
import { orderRoutes } from './modules/pedidos/order.routes.js';
import { recommendationRoutes } from './modules/recomendaciones/recommendation.routes.js';
import { reportRoutes } from './modules/informes/report.routes.js';
import { purchaseRoutes } from './modules/compra/compra.routes.js';
import { userRoutes } from './modules/usuarios/usuario.routes.js';
import { catalogRoutes } from './modules/catalogo/catalogo.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { createImageService } from './modules/imagenes/image.service.js';
import { cmsPublicRoutes } from './modules/cms/cms.public.routes.js';
import { log } from './shared/log.js';

export function createApp({ database, corsOrigin, verifyToken, imageStorage, imageSecret, imageLimit, cmsEnabled = false, cmsPublicationEnabled = false, cmsCommercialEnabled = false, checkout = {}, logger = log }) {
    const app = express();
    const images = createImageService({ database, storage: imageStorage, secret: imageSecret, limit: imageLimit, logger });
    app.disable('x-powered-by');
    app.use(helmet());
    app.use(cors({
        origin: (origin, callback) => callback(null, origin === corsOrigin),
        methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }));
    app.use(express.json({ limit: '32kb', inflate: false }));
    app.use('/api/v1/health', healthRoutes(database));
    app.use('/api/v1', userRoutes(database, verifyToken));
    app.use('/api/v1', recommendationRoutes(database, verifyToken, cmsCommercialEnabled));
    app.use('/api/v1', orderRoutes(database, verifyToken, cmsCommercialEnabled, checkout));
    app.use('/api/v1', purchaseRoutes(database, verifyToken, cmsCommercialEnabled));
    app.use('/api/v1', catalogRoutes(database, images, { commercialEnabled: cmsCommercialEnabled }));
    app.use('/api/v1/inicio', cmsPublicRoutes(database, { enabled: cmsEnabled && cmsPublicationEnabled, commercialEnabled: cmsCommercialEnabled, storage: imageStorage, secret: imageSecret }));
    app.use('/api/v1/admin', reportRoutes(database, verifyToken));
    app.use('/api/v1/admin', adminRoutes(database, verifyToken, images, { enabled: cmsEnabled, publicationEnabled: cmsPublicationEnabled, commercialEnabled: cmsCommercialEnabled, storage: imageStorage, secret: imageSecret }));
    app.use(notFound);
    app.use(errorHandler(logger));
    return app;
}
