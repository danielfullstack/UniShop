import { raw, Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { imageUploadIdPattern } from '../imagenes/image.reference.js';
import { isImageType, maxImageBytes } from '../imagenes/image.limits.js';
import { createCmsRepository } from './cms.repository.js';
import { createCmsPublication } from './cms.publication.js';
import { registerCmsCommercial, commercialQuery } from './cms.commercial.js';
import { createCmsMedia } from './cms.media.js';

const id = z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => value.length < 19 || value <= "9223372036854775807");
const tipo = z.enum(['CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO']);
const text = (max) => z.string().trim().min(1).max(max).refine((value) => !value.includes('\0'));
const opt = (max) => text(max).nullable();
const date = z.iso.datetime({ offset: true }).nullable();
const banner = z.strictObject({
    tipo, escritorio: id, movil: id, titulo: text(120), subtitulo: opt(250), rotulo: opt(45),
    altEscritorio: text(180), altMovil: text(180), boton: opt(45),
    destino: z.string().regex(/^\/catalogo(?:\/[1-9]\d{0,9})?$/).nullable(),
    habilitado: z.boolean(), inicio: date, fin: date,
}).refine((row) => Boolean(row.boton) === Boolean(row.destino) &&
    ((row.inicio === null && row.fin === null) || (row.inicio && row.fin && Date.parse(row.fin) > Date.parse(row.inicio))));

function parse(schema, value) {
    const result = schema.safeParse(value);
    if (!result.success) throw new HttpError(400, 'CMS_INVALID', 'Revisa los campos obligatorios, el destino o las fechas.');
    return result.data;
}

function version(req) {
    const header = req.get('If-Match');
    if (!header) throw new HttpError(428, 'CMS_PRECONDITION', 'Recarga el borrador antes de editar.');
    return parse(id, /^"([0-9]+)"$/.exec(header)?.[1]);
}

export function cmsRoutes(database, { enabled, publicationEnabled, commercialEnabled, storage, secret }) {
    const router = Router();
    const repository = createCmsRepository(database);
    const media = createCmsMedia(repository, storage, secret);
    const publication = createCmsPublication(database, media);
    const actor = (req) => req.authUser.id_usuario;
    const send = (res, data, status = 200) => res.status(status).json({ data });
    const sendDraft = (res, data, status) => send(res.set('ETag', `"${data.version}"`), data, status);
    const dataFor = (req) => ({ revision: parse(id, req.params.id), version: version(req) });
    router.use((_req, _res, next) => enabled ? next() :
        next(new HttpError(503, 'CMS_DISABLED', 'Contenido web aún no está habilitado en este entorno.')));
    registerCmsCommercial(router, { database, actor, media, enabled: commercialEnabled, parse, version, send });
    router.get('/publicacion', async (req, res) => send(res, publicationEnabled
        ? await publication.status(actor(req)) : { habilitada: false }));
    router.post('/borradores/:id/publicar', async (req, res) => {
        if (!publicationEnabled) throw publication.disabled();
        const { versionPortada } = parse(z.strictObject({ versionPortada: id }), req.body);
        const revision = parse(id, req.params.id);
        const expected = version(req);
        const draft = await repository.editor(actor(req), 'ver', { revision });
        if (draft.version !== expected) throw publication.conflict();
        const permanent = draft.banners.some((b) => b.tipo === 'CARRUSEL' && b.habilitado &&
            !b.inicio && (!b.destino || b.destino === '/catalogo'));
        if (!permanent) throw new HttpError(422, 'CMS_PUBLICATION_INVALID',
            'El carrusel necesita una diapositiva activa sin fechas y con destino al catálogo o sin botón.');
        const mediaIds = [...new Set(draft.banners.flatMap((b) => [b.escritorio, b.movil]))];
        // Limita solicitudes simultáneas y valida los bytes antes del cambio transaccional del puntero.
        for (let offset = 0; offset < mediaIds.length; offset += 4) {
            await Promise.all(mediaIds.slice(offset, offset + 4).map((resource) => media.preview(actor(req), resource)));
        }
        if (commercialEnabled) {
            const options = await commercialQuery(database, 'SELECT cms.web_configuracion($1,$2,NULL,NULL) AS result',
                [actor(req),revision]);
            if (options?.logoId) await media.preview(actor(req),options.logoId,'LOGO');
        }
        send(res, await publication.publish(actor(req), revision, expected, versionPortada));
    });
    router.post('/historial/:id/recuperar', async (req, res) => {
        if (!publicationEnabled) throw publication.disabled();
        parse(z.strictObject({}), req.body ?? {});
        const revision = await publication.restore(actor(req), parse(id, req.params.id));
        sendDraft(res, await repository.editor(actor(req), 'ver', { revision }), 201);
    });
    router.get('/borradores', async (req, res) => send(res, await repository.editor(actor(req), 'listar')));
    router.post('/borradores', async (req, res) => {
        parse(z.strictObject({}), req.body ?? {});
        return sendDraft(res, await repository.editor(actor(req), 'crear'), 201);
    });
    router.get('/borradores/:id', async (req, res) => sendDraft(res,
        await repository.editor(actor(req), 'ver', { revision: parse(id, req.params.id) })));
    router.post('/borradores/:id/banners', async (req, res) => sendDraft(res, await repository.editor(actor(req), 'guardar',
        { ...dataFor(req), ...parse(banner, req.body) }), 201));
    router.patch('/borradores/:id/banners/:banner', async (req, res) => sendDraft(res, await repository.editor(actor(req), 'guardar',
        { ...dataFor(req), ...parse(banner, req.body), banner: parse(id, req.params.banner) })));
    router.delete('/borradores/:id/banners/:banner', async (req, res) => sendDraft(res, await repository.editor(actor(req), 'retirar',
        { ...dataFor(req), banner: parse(id, req.params.banner) })));
    router.patch('/borradores/:id/orden', async (req, res) => sendDraft(res, await repository.editor(actor(req), 'orden',
        { ...dataFor(req), ...parse(z.strictObject({ tipo, ids: z.array(id).min(1).max(5) }), req.body) })));

    router.get('/recursos', async (req, res) => send(res, await media.list(actor(req))));
    router.post('/recursos', raw({ type: (req) => isImageType(req.get('Content-Type')), limit: maxImageBytes, inflate: false }),
        async (req, res) => send(res, await media.upload(actor(req),
            parse(z.string().regex(imageUploadIdPattern), req.get('Idempotency-Key')), req.body, req.get('Content-Type')), 200));
    router.post('/recursos/:id/reconciliacion', async (req, res) => {
        parse(z.strictObject({}), req.body ?? {});
        return send(res, await media.reconcile(actor(req), parse(id, req.params.id)));
    });
    router.get('/recursos/:id/archivo', async (req, res) => {
        const resource = await media.preview(actor(req), parse(id, req.params.id));
        res.set('Cross-Origin-Resource-Policy', 'cross-origin').type(resource.mime).send(resource.bytes);
    });
    return router;
}
