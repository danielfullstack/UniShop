import { HttpError } from '../../shared/httpError.js';

export function createCmsRepository(database) {
    async function query(domain, actor, action, data = {}) {
        const statement = domain === 'editor' ? 'SELECT cms.web_editor($1,$2,$3) AS result'
            : 'SELECT cms.web_recurso($1,$2,$3) AS result';
        try {
            const { rows } = await database.query(statement, [actor, action, data]);
            return rows[0].result;
        } catch (error) {
            if (error.code === '55000' || error.code === '40001') {
                throw new HttpError(domain === 'editor' ? 412 : 409, 'CMS_CONFLICT',
                    'El contenido cambió o la clave de carga ya corresponde a otra imagen.');
            }
            if (error.code === 'P0002') throw new HttpError(404, 'CMS_NOT_FOUND', 'El elemento ya no está disponible.');
            if (['23502', '23503', '23505', '23514', '22023', '22001', '22P02', '22003'].includes(error.code)) {
                throw new HttpError(422, 'CMS_INVALID', 'Revisa los recursos, el contenido, el orden o el límite de la sección.');
            }
            if (['42501', '42883', '3F000'].includes(error.code)) {
                throw new HttpError(503, 'CMS_DISABLED', 'Contenido web aún no está habilitado en este entorno.');
            }
            throw error;
        }
    }
    return {
        editor: (actor, action, data) => query('editor', actor, action, data),
        resource: (actor, action, data) => query('resource', actor, action, data),
    };
}
