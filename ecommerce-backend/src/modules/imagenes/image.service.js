import { md5Base64, sha256 } from '../../shared/hash.js';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';
import { toGallery } from './image.adapter.js';
import { createImageAttestation } from './image.attestation.js';
import { createImageRepository, galleryRevision } from './image.repository.js';
import { imageKey, imageReference, imageUploadIdPattern, mayReferenceImage, parseImageReference } from './image.reference.js';
import { validateImage } from './image.validator.js';

const missingProduct = () => new HttpError(404, 'ADMIN_NOT_FOUND', 'Producto no encontrado.');
const missingImage = () => new HttpError(404, 'IMAGE_NOT_FOUND', 'Imagen no encontrada.');
const ageForCleanup = 60 * 60 * 1000;
const oldEnough = (value) => Date.now() - Date.parse(value) >= ageForCleanup;
const stale = () => new HttpError(409, 'GALLERY_STALE', 'La galería cambió. Actualízala antes de continuar.');

export function createImageService({
    database, storage, secret, limit = 8, logger = () => {}, makeRepository = createImageRepository,
}) {
    const repo = makeRepository(database);
    const attestation = storage && createImageAttestation(storage.bucket, secret);
    const asGallery = (rows, id) => ({
        ...toGallery(rows, id, storage?.bucket, galleryRevision(rows)),
        almacenamientoHabilitado: Boolean(storage), limite: limit,
    });
    const transaction = (work) => withTransaction(database, (client) => work(makeRepository(client),client));

    function requireStorage() {
        if (!storage) throw new HttpError(503, 'IMAGE_STORAGE_DISABLED', 'El almacenamiento de imágenes aún no está habilitado.');
    }

    async function product(repository, id, lock = false) {
        const row = await repository.getProduct(id, lock);
        if (!row) throw missingProduct();
        return row;
    }

    function managed(id, url) {
        const ref = parseImageReference(url);
        return ref && ref.productId === id && ref.bucket === storage?.bucket ? ref : null;
    }

    async function trusted(key, generation) {
        const data = await storage.stat(key, generation);
        return attestation.accepts(key, data) && (!generation || data.generation === generation) ? data : null;
    }

    async function isApproved(id, url) {
        const ref = managed(id, url);
        return Boolean(ref && await trusted(ref.key, ref.generation));
    }

    async function protectPrimary(item, rows) {
        if (item.estado === 'ACTIVO' && !await isApproved(item.id_producto, rows[0]?.url)) {
            throw new HttpError(409, 'ACTIVE_IMAGE_REQUIRED', 'Un producto activo debe conservar una imagen principal aprobada.');
        }
    }

    function assertVersion(rows, revision) {
        if (galleryRevision(rows) !== revision) throw stale();
    }

    const retirementKey = (key) => `retiros/${key}`;

    async function retire(key) {
        const marker = retirementKey(key);
        if (await storage.stat(marker)) return;
        const bytes = Buffer.from('retirado');
        await storage.put(marker, bytes, {
            type: 'application/octet-stream', md5Hash: md5Base64(bytes),
            metadata: { retired: '1' },
        });
    }

    function assertSameRequest(data, hash, type) {
        if (!data || data.metadata.requestHash !== hash || data.contentType !== type) {
            throw new HttpError(409, 'IMAGE_UPLOAD_CONFLICT', 'Esta clave de carga ya está reservada para otro archivo.');
        }
    }

    function referenced(urls, key, generation) {
        return urls.some((url) => mayReferenceImage(url, storage.bucket, key, generation));
    }

    // Tras un COMMIT ambiguo se vuelve a verificar desde otra transacción.
    async function reap(id, key, generation, expectedHash) {
        try {
            return await transaction(async (repository) => {
                const data = await trusted(key, generation);
                if (!data || (expectedHash && data.metadata.requestHash !== expectedHash)) return false;
                await repository.getProduct(id, true);
                await repository.lockReferences();
                if (referenced(await repository.references(), key, data.generation)) return false;
                await storage.remove(key, data.generation);
                return false;
            });
        } catch {
            logger('error', 'gallery_cleanup_pending');
            return true;
        }
    }

    async function readAsset(id, row) {
        const ref = row && managed(id, row.url);
        if (!ref) throw missingImage();
        const data = await trusted(ref.key, ref.generation);
        if (!data) throw missingImage();
        const bytes = await storage.read(ref.key, ref.generation);
        if (!bytes || bytes.length !== Number(data.size) || sha256(bytes) !== data.metadata.sha256) throw missingImage();
        return { bytes, type: data.contentType };
    }

    return {
        isApproved,
        async list(id) {
            await product(repo, id);
            return asGallery(await repo.list(id), id);
        },
        async upload(id, uploadId, input, type) {
            requireStorage();
            await product(repo, id);
            const requestHash = sha256(input);
            const image = await validateImage(input, type);
            const contentHash = sha256(image.data);
            const key = imageKey(id, uploadId);
            let attemptedWrite = false;
            let uploadedGeneration;

            try {
                return await transaction(async (repository) => {
                    await product(repository,id,true);
                    const rows = await repository.list(id);
                    const links = rows.map((row) => ({ row, ref: managed(id, row.url) })).filter(({ ref }) => ref);
                    const match = links.find(({ ref }) => ref.key === key);
                    if (match) {
                        assertSameRequest(await trusted(key, match.ref.generation), requestHash, type);
                        return { status: 200, data: { id: match.row.id_imagen, ...asGallery(rows, id) } };
                    }
                    if (await storage.stat(retirementKey(key))) {
                        throw new HttpError(409, 'IMAGE_UPLOAD_RETIRED', 'La carga fue retirada. Selecciona el archivo de nuevo para iniciar otra.');
                    }
                    if (rows.length >= limit) throw new HttpError(409, 'GALLERY_LIMIT', `La galería admite hasta ${limit} imágenes.`);
                    const files = await Promise.all(links.map(({ ref }) => trusted(ref.key, ref.generation)));
                    if (files.some((data) => data?.metadata.sha256 === contentHash || data?.metadata.requestHash === requestHash)) {
                        throw new HttpError(409, 'IMAGE_DUPLICATE', 'La misma imagen ya está vinculada al producto.');
                    }
                    let data = await storage.stat(key);
                    if (!data) {
                        attemptedWrite = true;
                        data = await storage.put(key, image.data, attestation.attest(key, image, contentHash, requestHash));
                        data ??= await storage.stat(key);
                    }
                    assertSameRequest(attestation.accepts(key, data) ? data : null, requestHash, type);
                    uploadedGeneration = data.generation;
                    const lastOrder = rows.at(-1)?.orden ?? 0;
                    if (lastOrder === 2147483647) {
                        await repository.reorder(id, rows, rows.map((row) => row.id_imagen));
                    }
                    const order = lastOrder === 2147483647 ? rows.length + 1 : lastOrder + 1;
                    const row = await repository.insert(id, imageReference(storage.bucket, key, data.generation), order);
                    return { status: 201, data: { id: row.id_imagen, ...asGallery(await repository.list(id), id) } };
                });
            } catch (error) {
                if (attemptedWrite) await reap(id, key, uploadedGeneration, requestHash);
                throw error;
            }
        },
        async uploadStatus(id, uploadId) {
            requireStorage();
            await product(repo, id);
            const key = imageKey(id, uploadId);
            const match = (await repo.list(id)).find((row) => managed(id, row.url)?.key === key);
            if (!match && await storage.stat(retirementKey(key))) return { estado: 'RETIRADA' };
            const verified = await trusted(key, match && managed(id, match.url).generation);
            if (match) return { estado: verified ? 'VINCULADA' : 'NO_DISPONIBLE', idImagen: match.id_imagen };
            return { estado: verified ? 'PENDIENTE' : 'SIN_REGISTRO' };
        },
        reorder(id, revision, ids, mainId) {
            return transaction(async (repository) => {
                const item = await product(repository, id, true);
                const rows = await repository.list(id);
                assertVersion(rows, revision);
                const current = new Map(rows.map((row) => [row.id_imagen, row]));
                if (mainId !== undefined) {
                    if (!current.has(mainId)) throw missingImage();
                    ids = [mainId, ...current.keys()].filter((value, index) => index === 0 || value !== mainId);
                }
                if (ids.length !== rows.length || new Set(ids).size !== ids.length || !ids.every((imageId) => current.has(imageId))) {
                    throw new HttpError(400, 'INVALID_GALLERY_ORDER', 'Envía una vez cada imagen de este producto.');
                }
                await protectPrimary(item, ids.map((imageId) => current.get(imageId)));
                await repository.reorder(id, rows, ids);
                return asGallery(await repository.list(id), id);
            });
        },
        async remove(id, imageId, revision) {
            const { ref, gallery } = await transaction(async (repository) => {
                const item = await product(repository, id, true);
                const rows = await repository.list(id);
                const row = rows.find((image) => image.id_imagen === imageId);
                if (!row) throw missingImage();
                assertVersion(rows, revision);
                const remaining = rows.filter((image) => image !== row);
                await protectPrimary(item, remaining);
                const ref = managed(id, row.url);
                if (parseImageReference(row.url) && !ref) {
                    throw new HttpError(409, 'IMAGE_BUCKET_MISMATCH', 'La referencia pertenece a otra configuración de almacenamiento.');
                }
                if (ref) await retire(ref.key);
                await repository.detach(id, imageId);
                if (remaining.length) await repository.reorder(id, remaining, remaining.map((image) => image.id_imagen));
                return { ref, gallery: asGallery(await repository.list(id), id) };
            });
            const limpiezaPendiente = ref ? await reap(id, ref.key, ref.generation) : false;
            return { ...gallery, limpiezaPendiente };
        },
        async adminAsset(id, imageId) {
            await product(repo, id);
            return readAsset(id, (await repo.list(id)).find((row) => row.id_imagen === imageId));
        },
        async publicAsset(id, imageId) {
            return readAsset(id, await repo.forPublic(id, imageId));
        },
        async reconcile(id, cursor) {
            requireStorage();
            await product(repo, id);
            const prefix = `productos/${id}/`;
            const page = await storage.list(prefix, cursor);
            const references = await repo.references();
            const candidatos = [];
            let noVerificados = 0;
            for (const item of page.items) {
                const key = typeof item.name === 'string' && item.name.startsWith(prefix) ? item.name : '';
                const uploadId = key.slice(prefix.length);
                if (!imageUploadIdPattern.test(uploadId) || !attestation.accepts(key, item)) {
                    noVerificados += 1;
                    continue;
                }
                if (oldEnough(item.timeCreated) && !referenced(references, key, item.generation)) {
                    candidatos.push({ cargaId: uploadId, generacion: item.generation, creadoEn: item.timeCreated });
                }
            }
            return { soloLectura: true, candidatos, noVerificados, siguiente: page.nextPageToken ?? null };
        },
        cleanup(id, uploadId, generation) {
            requireStorage();
            return transaction(async (repository) => {
                await product(repository, id, true);
                const key = imageKey(id, uploadId);
                await repository.lockReferences();
                if (referenced(await repository.references(), key, generation)) {
                    throw new HttpError(409, 'IMAGE_REFERENCED', 'El objeto sigue vinculado en PostgreSQL.');
                }
                const data = await storage.stat(key, generation);
                if (!data) return { estado: 'SIN_ARCHIVO' };
                if (!attestation.accepts(key, data) || data.generation !== generation || !oldEnough(data.timeCreated)) {
                    throw new HttpError(409, 'IMAGE_NOT_RECONCILABLE', 'El objeto aún no reúne los requisitos de reconciliación.');
                }
                await retire(key);
                await storage.remove(key, generation);
                return { estado: 'ELIMINADO' };
            });
        },
    };
}
