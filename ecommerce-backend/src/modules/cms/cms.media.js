import { HttpError } from '../../shared/httpError.js';
import { sha256 } from '../../shared/hash.js';
import { createImageAttestation } from '../imagenes/image.attestation.js';
import { validateImage } from '../imagenes/image.validator.js';
import { maxDimension } from '../imagenes/image.limits.js';

const unavailable = () => new HttpError(503, 'CMS_STORAGE_UNAVAILABLE',
    'El almacenamiento no confirmó la imagen. Puedes reconciliar o reintentar la misma carga.');
const prefixFor = (purpose) => purpose === 'LOGO' ? 'cms/logos/' : 'cms/banners/';
const conflict = () => new HttpError(409, 'CMS_MEDIA_CONFLICT',
    'La imagen no coincide con la verificación de seguridad. Conservamos el recurso para revisión.');

const resourceDto = (row) => ({
    id: String(row.id), estado: row.estado, mime: row.mime,
    ancho: row.ancho, alto: row.alto, fecha: row.creado_en,
});

export function createCmsMedia(repository, storage, secret) {
    const attestation = storage && secret ? createImageAttestation(storage.bucket, secret) : null;
    const requireStorage = () => { if (!attestation) throw unavailable(); };

    async function check(row) {
        requireStorage();
        if (row.bucket !== storage.bucket || row.objeto !== `${prefixFor(row.proposito)}${row.clave_operacion}`) throw conflict();
        const object = await storage.stat(row.objeto, row.generacion ?? undefined);
        if (!object) {
            if (row.generacion) throw conflict();
            return null;
        }
        const metadata = object.metadata;
        const ancho = Number(metadata?.width);
        const alto = Number(metadata?.height);
        if (!attestation.accepts(row.objeto, object) || metadata.requestHash !== row.hash_entrada ||
            ![ancho, alto].every((n) => Number.isInteger(n) && n > 0 && n <= maxDimension) ||
            (row.generacion && (object.generation !== row.generacion || metadata.sha256 !== row.hash_contenido ||
                row.mime !== object.contentType || row.bytes !== Number(object.size) || row.ancho !== ancho || row.alto !== alto))) {
            throw conflict();
        }
        return { generacion: object.generation, mime: object.contentType, bytes: Number(object.size),
            ancho, alto, hash: metadata.sha256 };
    }

    async function checkedBytes(row, object) {
        const bytes = await storage.read(row.objeto, object.generacion);
        if (!Buffer.isBuffer(bytes) || bytes.length !== object.bytes || sha256(bytes) !== object.hash) throw conflict();
        return bytes;
    }

    async function reconcile(actor, row) {
        const object = await check(row);
        if (!object) return row;
        if (row.estado === 'LISTO') return row;
        await checkedBytes(row, object);
        return repository.resource(actor, 'confirmar', { id: row.id, ...object, proposito: row.proposito });
    }

    async function verifiedImage(row) {
        const object = await check(row);
        if (!object) throw conflict();
        return { bytes: await checkedBytes(row, object), mime: object.mime };
    }

    return {
        verifiedImage,
        async list(actor, proposito = 'BANNER') { return (await repository.resource(actor, 'listar', { proposito })).map(resourceDto); },
        async upload(actor, key, bytes, mime, proposito = 'BANNER') {
            requireStorage();
            const image = await validateImage(bytes, mime);
            if (proposito === 'LOGO' && (image.data.length > 1048576 || image.width > 1024 || image.height > 1024)) {
                throw new HttpError(422, 'CMS_INVALID', 'El logo admite hasta 1 MB y 1024 × 1024 píxeles.');
            }
            const requestHash = sha256(bytes);
            const contentHash = sha256(image.data);
            const row = await repository.resource(actor, 'reservar', { clave: key, bucket: storage.bucket, hash: requestHash, proposito });
            const previous = await reconcile(actor, row);
            if (previous.estado === 'LISTO') return resourceDto(previous);
            try {
                await storage.put(row.objeto, image.data, attestation.attest(row.objeto, image, contentHash, requestHash));
            } catch (failure) {
                // Una respuesta ambigua puede corresponder a un objeto ya escrito.
                const recovered = await reconcile(actor, row);
                if (recovered.estado !== 'LISTO') throw failure;
                return resourceDto(recovered);
            }
            const completed = await reconcile(actor, row);
            if (completed.estado !== 'LISTO') throw unavailable();
            return resourceDto(completed);
        },
        async reconcile(actor, id) {
            return resourceDto(await reconcile(actor, await repository.resource(actor, 'ver', { id })));
        },
        async preview(actor, id, proposito = 'BANNER') {
            const row = await repository.resource(actor, 'ver', { id, proposito });
            if (row.estado !== 'LISTO') throw new HttpError(409, 'CMS_MEDIA_PENDING', 'La imagen aún está pendiente.');
            return verifiedImage(row);
        },
    };
}
