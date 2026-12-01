import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { validateImage } from '../../src/modules/imagenes/image.validator.js';

test('rechaza APNG y WebP de dos cuadros antes de normalizarlos', async () => {
    const fixtures = [
        ['image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAAIAAAACAAAAAAAAAAAAGQD6AAAG0/pfwAAABJJREFUeJxj/M+AHTDhEB+kEgDNQQEP6EHibwAAABpmY1RMAAAAAQAAAAgAAAAIAAAAAAAAAAAAZAPoAACAPAOrAAAAGGZkQVQAAAACeJxjZGD4z4ANMGEVHbQSAMtDAQ+LnnysAAAAAElFTkSuQmCC'],
        ['image/webp', 'UklGRsQAAABXRUJQVlA4WAoAAAACAAAABwAABwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAcAAAcAAGQAAAJWUDggMgAAADABAJ0BKggACAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAAHAAAHAABkAAAAVlA4IC4AAAA0AQCdASoIAAgAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA'],
    ];
    for (const [type, fixture] of fixtures) {
        await assert.rejects(validateImage(Buffer.from(fixture, 'base64'), type),
            (error) => error.status === 422 && error.code === 'IMAGE_INVALID' && /animada/.test(error.message));
    }
});

test('JPEG estático aplica orientación y retira metadatos EXIF', async () => {
    const original = await sharp({ create: { width: 12, height: 8, channels: 3, background: 'red' } })
        .withMetadata({ orientation: 6 }).jpeg().toBuffer();
    assert.ok((await sharp(original).metadata()).exif);
    const image = await validateImage(original, 'image/jpeg');
    assert.deepEqual([image.width, image.height], [8, 12]);
    assert.equal((await sharp(image.data).metadata()).exif, undefined);
});
