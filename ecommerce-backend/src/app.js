import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { healthRoutes } from './routes/health.routes.js';
import { userRoutes } from './modules/usuarios/usuario.routes.js';
import { catalogRoutes } from './modules/catalogo/catalogo.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { log } from './shared/log.js';

export function createApp({ database, corsOrigin, verifyToken, approvedImages, logger = log }) {
    const app = express();
    app.disable('x-powered-by');
    app.use(helmet());
    app.use(cors({
        origin: (origin, callback) => callback(null, origin === corsOrigin),
        methods: ['GET', 'HEAD', 'POST', 'PATCH', 'OPTIONS'],
    }));
    app.use(express.json({ limit: '32kb', inflate: false }));
    app.use('/api/v1/health', healthRoutes(database));
    app.use('/api/v1', userRoutes(database, verifyToken));
    app.use('/api/v1', catalogRoutes(database));
    app.use('/api/v1/admin', adminRoutes(database, verifyToken, approvedImages));
    app.use(notFound);
    app.use(errorHandler(logger));
    return app;
}
