import { Router } from 'express';
import { authenticate, resolveActiveUser } from '../../middleware/auth.js';
import { createUserController } from './usuario.controller.js';
import { createUserRepository } from './usuario.repository.js';
import { createUserService } from './usuario.service.js';

export function userRoutes(database, verifyToken) {
    const router = Router();
    const service = createUserService(createUserRepository(database));
    const controller = createUserController(service);
    const auth = authenticate(verifyToken);
    const active = resolveActiveUser(service);
    router.use(['/auth', '/users'], (_request, response, next) => {
        response.set('Cache-Control', 'no-store');
        next();
    });
    router.post('/auth/sync', auth, controller.sync);
    router.get('/auth/me', auth, active, controller.me);
    router.patch('/users/me', auth, active, controller.update);
    return router;
}
