import { createHmac, timingSafeEqual } from 'node:crypto';
import { isImageType, maxImageBytes } from './image.limits.js';

export function createImageAttestation(bucket, secret) {
    const signingKey = Buffer.from(secret, 'hex');
    function sign(key, data, legacy) {
        const fields = legacy
            ? ['unishop-image-v1', bucket, key, data.contentType, data.md5Hash]
            : ['unishop-image-v2', bucket, key, data.contentType, String(data.size)];
        const { sha256, requestHash, width, height } = data.metadata;
        return createHmac('sha256', signingKey)
            .update(JSON.stringify([...fields, sha256, requestHash, width, height])).digest('hex');
    }
    return {
        attest(key, image, contentHash, requestHash) {
            const data = {
                contentType: image.type, size: image.data.length,
                metadata: { attestationVersion: '2', sha256: contentHash, requestHash, width: String(image.width), height: String(image.height) },
            };
            data.metadata.signature = sign(key, data, false);
            return { type: image.type, metadata: data.metadata };
        },
        accepts(key, data) {
            if (!data || data.name !== key || data.bucket !== bucket || !/^[1-9]\d{0,19}$/.test(data.generation) ||
                !isImageType(data.contentType) ||
                !Number.isSafeInteger(Number(data.size)) || Number(data.size) <= 0 || Number(data.size) > maxImageBytes ||
                !/^[a-f0-9]{64}$/.test(data.metadata?.sha256) || !/^[a-f0-9]{64}$/.test(data.metadata?.requestHash) ||
                !/^[a-f0-9]{64}$/.test(data.metadata?.signature)) return false;
            const version = data.metadata.attestationVersion;
            const legacy = version === undefined;
            if (legacy ? !/^[A-Za-z0-9+/]{22}==$/.test(data.md5Hash) : version !== '2') return false;
            return timingSafeEqual(Buffer.from(data.metadata.signature, 'hex'), Buffer.from(sign(key, data, legacy), 'hex'));
        },
    };
}
