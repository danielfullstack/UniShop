import { createHmac, timingSafeEqual } from 'node:crypto';
import { md5Base64 } from '../../shared/hash.js';
import { isImageType, maxImageBytes } from './image.limits.js';

export function createImageAttestation(bucket, secret) {
    const sign = (key, data) => createHmac('sha256', Buffer.from(secret, 'hex')).update(JSON.stringify([
        'unishop-image-v1', bucket, key, data.contentType, data.md5Hash,
        data.metadata.sha256, data.metadata.requestHash, data.metadata.width, data.metadata.height,
    ])).digest('hex');
    return {
        attest(key, image, contentHash, requestHash) {
            const data = {
                contentType: image.type, md5Hash: md5Base64(image.data),
                metadata: { sha256: contentHash, requestHash, width: String(image.width), height: String(image.height) },
            };
            data.metadata.signature = sign(key, data);
            return { type: image.type, md5Hash: data.md5Hash, metadata: data.metadata };
        },
        accepts(key, data) {
            if (!data || data.name !== key || data.bucket !== bucket || !/^[1-9]\d{0,19}$/.test(data.generation) ||
                !isImageType(data.contentType) || !/^[A-Za-z0-9+/]{22}==$/.test(data.md5Hash) ||
                !Number.isSafeInteger(Number(data.size)) || Number(data.size) <= 0 || Number(data.size) > maxImageBytes ||
                !/^[a-f0-9]{64}$/.test(data.metadata?.sha256) || !/^[a-f0-9]{64}$/.test(data.metadata?.requestHash) ||
                !/^[a-f0-9]{64}$/.test(data.metadata?.signature)) return false;
            return timingSafeEqual(Buffer.from(data.metadata.signature, 'hex'), Buffer.from(sign(key, data), 'hex'));
        },
    };
}
