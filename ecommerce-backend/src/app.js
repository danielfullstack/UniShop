import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { healthRoutes } from './routes/health.routes.js';
import { userRoutes } from './modules/usuarios/usuario.routes.js';
import { catalogRoutes } from './modules/catalogo/catalogo.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { createImageService } from './modules/imagenes/image.service.js';
import { log } from './shared/log.js';

export function createApp({ database, corsOrigin, verifyToken, imageStorage, imageSecret, imageLimit, logger = log }) {
    const app = express();
    const images = createImageService({ database, storage: imageStorage, secret: imageSecret, limit: imageLimit, logger });
    app.disable('x-powered-by');
    app.use(helmet());
    app.use(cors({
        origin: (origin, callback) => callback(null, origin === corsOrigin),
        methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    }));
    app.use(express.json({ limit: '32kb', inflate: false }));
    app.use('/api/v1/health', healthRoutes(database));
    app.use('/api/v1', userRoutes(database, verifyToken));
    app.use('/api/v1', catalogRoutes(database, images));
    app.use('/api/v1/admin', adminRoutes(database, verifyToken, images));
    app.use(notFound);
    app.use(errorHandler(logger));
    return app;
}
