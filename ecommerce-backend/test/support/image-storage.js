import { createHash, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { HttpError } from '../../src/shared/httpError.js';

const unavailable = () => new HttpError(503, 'IMAGE_STORAGE_UNAVAILABLE', 'Almacenamiento de prueba indisponible.');

export const demoImageSecret = randomBytes(32).toString('hex');

export function simulatedImages(bucket = 'demo-unishop-auth.appspot.com') {
    const objects = new Map();
    let sequence = 9007199254741000n;
    const fault = { put: false, afterPut: false, stat: false, remove: false };
    const removed = [];
    return {
        bucket, objects, fault, removed,
        async put(key, bytes, { type, md5Hash, metadata }) {
            if (fault.put) throw unavailable();
            if (objects.has(key)) return null;
            if (createHash('md5').update(bytes).digest('base64') !== md5Hash) throw new Error('Hash inválido en fixture');
            const data = { name: key, bucket, generation: (++sequence).toString(), size: String(bytes.length),
                contentType: type, md5Hash, metadata, timeCreated: new Date().toISOString() };
            objects.set(key, { bytes, data });
            if (fault.afterPut) throw unavailable();
            return data;
        },
        async stat(key, generation) {
            if (fault.stat) throw unavailable();
            const entry = objects.get(key);
            return entry && (!generation || generation === entry.data.generation) ? entry.data : null;
        },
        async read(key, generation) {
            const object = objects.get(key);
            return object?.data.generation === generation ? object.bytes : null;
        },
        async remove(key, generation) {
            if (fault.remove) throw unavailable();
            if (objects.get(key)?.data.generation === generation) {
                objects.delete(key);
                removed.push(key);
            }
        },
        async list(prefix) {
            return { items: [...objects.values()].filter(({ data }) => data.name.startsWith(prefix)).map(({ data }) => data) };
        },
    };
}

export const tinyImage = (color, format = 'png', width = 16) =>
    sharp({ create: { width, height: 8, channels: 3, background: color } }).toFormat(format).toBuffer();
