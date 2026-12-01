import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { isImageType } from './image.limits.js';
import { imageSchemas, parseImageInput } from './image.validator.js';

const productId = (request) => parseImageInput(imageSchemas.id, request.params.id);
const imageId = (request) => parseImageInput(imageSchemas.id, request.params.imageId);
const send = (response, data, status = 200) => response.status(status).json({ data });
const cursorQuery = z.strictObject({ cursor: z.string().min(1).max(2000).optional() });

const serveFile = (response, { bytes, type }) => response
    .set({ 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'cross-origin' })
    .type(type).send(bytes);

export function createImageController(service) {
    return {
        list: async (req, res) => send(res, await service.list(productId(req))),
        upload: async (req, res) => {
            if (!isImageType(req.get('Content-Type'))) {
                throw new HttpError(415, 'IMAGE_TYPE', 'Selecciona un archivo JPEG, PNG o WebP.');
            }
            if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'IMAGE_EMPTY', 'Selecciona un archivo con contenido.');
            const { status, data } = await service.upload(productId(req),
                parseImageInput(imageSchemas.uploadId, req.get('Idempotency-Key')), req.body, req.get('Content-Type'));
            return send(res, data, status);
        },
        status: async (req, res) => send(res, await service.uploadStatus(productId(req),
            parseImageInput(imageSchemas.uploadId, req.params.uploadId))),
        order: async (req, res) => {
            const { revision, ids } = parseImageInput(imageSchemas.order, req.body);
            return send(res, await service.reorder(productId(req), revision, ids));
        },
        main: async (req, res) => {
            const { revision } = parseImageInput(imageSchemas.revision, req.body);
            return send(res, await service.reorder(productId(req), revision, undefined, imageId(req)));
        },
        remove: async (req, res) => {
            const { revision } = parseImageInput(imageSchemas.revision, req.body);
            return send(res, await service.remove(productId(req), imageId(req), revision));
        },
        adminAsset: async (req, res) => serveFile(res, await service.adminAsset(productId(req), imageId(req))),
        publicAsset: async (req, res) => serveFile(res, await service.publicAsset(productId(req), imageId(req))),
        reconcile: async (req, res) => send(res, await service.reconcile(productId(req), parseImageInput(cursorQuery, req.query).cursor)),
        cleanup: async (req, res) => send(res, await service.cleanup(productId(req),
            parseImageInput(imageSchemas.uploadId, req.params.uploadId), parseImageInput(imageSchemas.cleanup, req.body).generacion)),
    };
}
