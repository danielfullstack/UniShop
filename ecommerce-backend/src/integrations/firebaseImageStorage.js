import { randomUUID } from 'node:crypto';
import { applicationDefault } from 'firebase-admin/app';
import { HttpError } from '../shared/httpError.js';
import { maxImageBytes } from '../modules/imagenes/image.limits.js';
import { crc32cBase64 } from './crc32c.js';

const endpoint = 'https://storage.googleapis.com';

export function createFirebaseImageStorage(bucket, { credential = applicationDefault(), request = fetch } = {}) {
    const objects = `${endpoint}/storage/v1/b/${encodeURIComponent(bucket)}/o`;
    const upload = `${endpoint}/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=multipart&ifGenerationMatch=0`;
    const itemUrl = (key, options = {}) => `${objects}/${encodeURIComponent(key)}?${new URLSearchParams(options)}`;

    async function send(url, init, decode, accepted = []) {
        try {
            const { access_token: token } = await credential.getAccessToken();
            const response = await request(url, {
                ...init, redirect: 'error', signal: AbortSignal.timeout(4500),
                headers: { Authorization: `Bearer ${token}`, ...init?.headers },
            });
            if (accepted.includes(response.status)) return null;
            if (!response.ok) throw new Error('Almacenamiento no disponible');
            return await decode(response);
        } catch {
            throw new HttpError(503, 'IMAGE_STORAGE_UNAVAILABLE', 'El almacenamiento de imágenes está temporalmente fuera de servicio.');
        }
    }

    return {
        bucket,
        stat(key, generation) {
            return send(itemUrl(key, generation ? { generation } : {}), undefined, (res) => res.json(), [404]);
        },
        put(key, bytes, { type, metadata }) {
            const boundary = `unishop-${randomUUID()}`;
            const object = { name: key, contentType: type, cacheControl: 'no-store', crc32c: crc32cBase64(bytes), metadata };
            const body = Buffer.concat([
                Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(object)}\r\n`),
                Buffer.from(`--${boundary}\r\nContent-Type: ${type}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`),
            ]);
            return send(upload, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body },
                (res) => res.json(), [412]);
        },
        read(key, generation) {
            return send(itemUrl(key, { generation, alt: 'media' }), undefined, async (res) => {
                let size = 0;
                const chunks = [];
                for await (const chunk of res.body) {
                    size += chunk.length;
                    if (size > maxImageBytes) throw new Error('Objeto fuera del límite.');
                    chunks.push(chunk);
                }
                return Buffer.concat(chunks, size);
            }, [404]);
        },
        remove(key, generation) {
            return send(itemUrl(key, { generation, ifGenerationMatch: generation }), { method: 'DELETE' }, () => true, [404]);
        },
        async list(prefix, pageToken) {
            const url = `${objects}?${new URLSearchParams({
                prefix, maxResults: '100', ...(pageToken && { pageToken }),
            })}`;
            const response = await send(url, undefined, (res) => res.json());
            return { items: response.items ?? [], nextPageToken: response.nextPageToken };
        },
    };
}
