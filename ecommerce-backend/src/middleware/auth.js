import { HttpError } from '../shared/httpError.js';

export function authenticate(verifyToken) {
    return async (request, _response, next) => {
        const header = request.get('Authorization');
        const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)$/i.exec(header ?? '');
        if (!match) throw new HttpError(401, 'AUTH_REQUIRED', 'Se requiere un ID token de Firebase.');
        if (!verifyToken) throw new HttpError(503, 'AUTH_UNAVAILABLE', 'Autenticación temporalmente no disponible.');
        request.identity = await verifyToken(match[1]);
        next();
    };
}

export function resolveActiveUser(service) {
    return async (request, _response, next) => {
        request.authUser = await service.activeUser(request.identity.uid);
        next();
    };
}

export function requireRole(...roles) {
    return (request, _response, next) => {
        if (!roles.includes(request.authUser?.rol)) {
            throw new HttpError(403, 'FORBIDDEN', 'Acceso denegado.');
        }
        next();
    };
}

export function requireOwner(resolveOwnerId) {
    return async (request, _response, next) => {
        if (!request.authUser || await resolveOwnerId(request) !== request.authUser.id_usuario) {
            throw new HttpError(403, 'FORBIDDEN', 'Acceso denegado.');
        }
        next();
    };
}
