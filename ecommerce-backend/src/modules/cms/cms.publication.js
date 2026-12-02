import { HttpError } from '../../shared/httpError.js';

export function createCmsPublication(database, media) {
    const disabled = () => new HttpError(503, 'CMS_PUBLICATION_DISABLED', 'La publicación aún no está habilitada.');
    const conflict = () => new HttpError(412, 'CMS_CONFLICT',
        'El borrador o la portada pública cambió. Revisa los cambios antes de publicar.');
    async function run(sql, params) {
        try {
            const { rows } = await database.query(sql, params);
            return rows[0].result;
        } catch (error) {
            if (['42501', '42883', '3F000'].includes(error.code)) throw disabled();
            if (['40001', '55000'].includes(error.code)) throw conflict();
            if (error.code === '23514') throw new HttpError(422, 'CMS_PUBLICATION_INVALID',
                'Revisa las imágenes, los destinos activos y la diapositiva permanente del carrusel.');
            if (error.code === 'P0002') throw new HttpError(404, 'CMS_NOT_FOUND', 'La versión solicitada no está disponible.');
            throw error;
        }
    }
    const action = (actor, command, revision = null, expected = null, cover = null) =>
        run('SELECT cms.web_publicacion($1,$2,$3,$4,$5) AS result', [actor, command, revision, expected, cover]);
    return {
        disabled, conflict,
        async status(actor) { return { habilitada: true, ...await action(actor, 'estado') }; },
        publish: (actor, revision, expected, cover) => action(actor, 'publicar', revision, expected, cover),
        restore: (actor, revision) => run('SELECT cms.web_recuperar($1,$2) AS result', [actor, revision]),
        manifest: () => run('SELECT cms.web_inicio(NULL) AS result', []),
        async image(id) {
            const row = await run('SELECT cms.web_inicio($1) AS result', [id]);
            if (!row) return null;
            const image = await media.verifiedImage(row);
            const current = await run('SELECT cms.web_inicio($1) AS result', [id]);
            return current?.generacion === row.generacion && current?.hash_contenido === row.hash_contenido
                ? image : null;
        },
    };
}
