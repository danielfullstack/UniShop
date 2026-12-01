import { HttpError } from '../shared/httpError.js';

export function errorHandler(logger) {
    return (error, _request, response, _next) => {
        if (response.headersSent) return response.destroy();
        if (error instanceof HttpError) {
            if (error.status === 401) response.set('WWW-Authenticate', 'Bearer');
            if (error.status >= 500) logger('error', 'http_dependency_unavailable');
            return response.status(error.status).json({ error: { code: error.code, message: error.message } });
        }
        switch (error?.type) {
            case 'entity.too.large':
                return response.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Cuerpo demasiado grande.' } });
            case 'entity.parse.failed':
                return response.status(400).json({ error: { code: 'INVALID_JSON', message: 'JSON inválido.' } });
            case 'encoding.unsupported':
            case 'charset.unsupported':
                return response.status(415).json({ error: { code: 'UNSUPPORTED_ENCODING', message: 'Codificación no admitida.' } });
            default:
                logger('error', 'http_request_error');
                return response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Error interno.' } });
        }
    };
}
