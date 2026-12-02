const bucket = '[a-z0-9][a-z0-9.-]{1,220}[a-z0-9]';
const uuid = '[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';
const key = `productos/([1-9]\\d{0,9})/(${uuid})`;
const reference = new RegExp(`^gs://(${bucket})/(${key})#([1-9]\\d{0,19})$`);
export const imageBucketPattern = new RegExp(`^${bucket}$`);
export const imageUploadIdPattern = new RegExp(`^${uuid}$`);
export const imageKey = (productId, uploadId) => `productos/${productId}/${uploadId}`;
export const imageReference = (bucketName, objectName, generation) => `gs://${bucketName}/${objectName}#${generation}`;
export const assetPath = (productId, imageId) => `/productos/${productId}/imagenes/${imageId}/archivo`;

export function parseImageReference(value) {
    const match = reference.exec(value);
    if (!match) return null;
    return { bucket: match[1], key: match[2], productId: Number(match[3]), uploadId: match[4], generation: match[5] };
}

const jsonObjectPath = /^\/(?:download\/)?storage\/v1\/b\/([^/]+)\/o\/(.+)$/;
const firebaseObjectPath = /^\/(?:v0\/)?b\/([^/]+)\/o\/(.+)$/;
const bucketPath = /^\/([^/]+)\/(.+)$/;

function decodePath(value) {
    try {
        const decoded = decodeURIComponent(value);
        return /[\\\x00-\x1f\x7f]/.test(decoded) ? null : decoded;
    } catch {
        return null;
    }
}

function parseStorageAlias(value, normalizePath = false) {
    if (typeof value !== 'string') return null;
    // Mantiene la ruta original. URL normalizaría barras o segmentos de punto antes de comparar.
    const match = /^(gs|https):\/\/([a-z0-9.-]+(?::443)?)(\/[^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec(value.trim());
    if (!match) return null;
    const [, protocol, authority, rawPath, query, fragment] = match;
    if (protocol.toLowerCase() === 'gs' && authority.includes(':')) return null;
    const path = normalizePath && protocol.toLowerCase() === 'https'
        ? new URL(`https://${authority}${rawPath}`).pathname : rawPath;
    const host = authority.toLowerCase().replace(/:443$/, '').replace(/\.$/, '');
    let parts;
    if (protocol.toLowerCase() === 'gs') {
        parts = [null, authority, path.slice(1)];
    } else if (host === 'firebasestorage.googleapis.com') {
        parts = firebaseObjectPath.exec(path);
    } else if (host === 'storage.googleapis.com') {
        parts = jsonObjectPath.exec(path) ?? bucketPath.exec(path);
    } else if (host === 'www.googleapis.com') {
        parts = jsonObjectPath.exec(path);
    } else if (host === 'storage.cloud.google.com') {
        parts = bucketPath.exec(path);
    } else if (host.endsWith('.storage.googleapis.com')) {
        parts = [null, host.slice(0, -'.storage.googleapis.com'.length), path.slice(1)];
    }
    if (!parts) return null;
    const name = decodePath(parts[1]);
    const object = decodePath(parts[2]);
    if (!name || !imageBucketPattern.test(name) || !object) return null;
    const generations = ['firebasestorage.googleapis.com', 'storage.cloud.google.com'].includes(host)
        ? [] : new URLSearchParams(query).getAll('generation');
    if (protocol.toLowerCase() === 'gs' && fragment !== undefined) generations.push(fragment);
    const normalized = generations.map((entry) => /^\d{1,20}$/.test(entry) ? entry.replace(/^0+/, '') : '');
    const generation = normalized[0] && normalized.every((entry) => entry === normalized[0]) ? normalized[0] : null;
    return { bucket: name, key: object, generation };
}

const managedKey = new RegExp(`^${key}$`);

export function isManagedStorageAlias(value) {
    return [parseStorageAlias(value), parseStorageAlias(value, true)].some((ref) => ref && managedKey.test(ref.key));
}

export function mayReferenceImage(value, bucketName, objectName, generation) {
    const matches = (ref) => ref?.bucket === bucketName && ref.key === objectName &&
        (ref.generation === null || ref.generation === generation);
    if (matches(parseStorageAlias(value))) return true;
    if (typeof value !== 'string' || !/\/(?:\.|%2e){1,2}(?:[/?#]|$)/i.test(value)) return false;
    try {
        return matches(parseStorageAlias(value, true));
    } catch {
        return false;
    }
}
