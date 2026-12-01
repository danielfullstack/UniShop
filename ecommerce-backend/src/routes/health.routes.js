import { Router } from 'express';

export function healthRoutes(database) {
    const router = Router();
    router.use((_request, response, next) => {
        response.set('Cache-Control', 'no-store');
        next();
    });
    router.get('/', (_request, response) => response.json({ data: { status: 'ok' } }));
    router.get('/ready', async (_request, response) => {
        try {
            await database.query('SELECT 1');
        } catch {
            return response.status(503).json({
                error: { code: 'SERVICE_UNAVAILABLE', message: 'Servicio temporalmente no disponible.' },
            });
        }
        return response.json({ data: { status: 'ready' } });
    });
    return router;
}
