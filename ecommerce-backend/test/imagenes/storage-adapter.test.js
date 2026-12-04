import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { createFirebaseImageStorage } from '../../src/integrations/firebaseImageStorage.js';
import { createImageAttestation } from '../../src/modules/imagenes/image.attestation.js';
import { sha256 } from '../../src/shared/hash.js';

test('adaptador GCS conserva la generación decimal y usa precondiciones y operaciones acotadas', async () => {
    const key = 'productos/1/3b793539-9d9d-493d-b283-db6396935e73';
    const generation = '9007199254741021';
    const calls = [];
    const storage = createFirebaseImageStorage('demo-unishop.example', {
        credential: { async getAccessToken() { return { access_token: 'sintetico' }; } },
        async request(url, init) {
            calls.push([new URL(url), init]);
            if (init.method === 'DELETE') return new Response(null, { status: 204 });
            if (init.method === 'POST') return new Response(JSON.stringify({ generation }), { status: 200 });
            const query = new URL(url).searchParams;
            return query.has('alt') ? new Response('bytes') : new Response(JSON.stringify({ generation }));
        },
    });
    assert.equal((await storage.put(key, Buffer.from('123456789'), { type: 'image/png', metadata: {} })).generation, generation);
    assert.equal((await storage.stat(key, generation)).generation, generation);
    assert.equal((await storage.read(key, generation)).toString(), 'bytes');
    await storage.remove(key, generation);
    assert.equal(calls[0][0].searchParams.get('ifGenerationMatch'), '0');
    assert.equal(calls[0][0].searchParams.get('uploadType'), 'multipart');
    assert.match(calls[0][1].body.toString(), /"name":"productos\/1\//);
    assert.match(calls[0][1].body.toString(), /"crc32c":"4waSgw=="/);
    assert.equal(calls[3][0].searchParams.get('generation'), generation);
    assert.equal(calls[3][0].searchParams.get('ifGenerationMatch'), generation);
    assert.ok(calls.every(([url, init]) => url.origin === 'https://storage.googleapis.com' && init.redirect === 'error' && init.signal));
});

test('atesta cargas nuevas con HMAC y conserva la lectura de imágenes firmadas en v1', () => {
    const secret = 'ab'.repeat(32), name = 'productos/1/legacy', bucket = 'test.example.invalid';
    const bytes = Buffer.from('123456789');
    const contentType = 'image/png', hash = sha256(bytes);
    const base = { name, bucket, generation: '123', size: String(bytes.length), contentType };
    const legacy = { ...base, md5Hash: 'JfnnlDI7RTiF9RgfG2JNCw==',
        metadata: { sha256: hash, requestHash: hash, width: '1', height: '1' } };
    legacy.metadata.signature = createHmac('sha256', Buffer.from(secret, 'hex')).update(JSON.stringify([
        'unishop-image-v1', bucket, name, contentType, legacy.md5Hash, hash, hash, '1', '1',
    ])).digest('hex');
    const attestation = createImageAttestation(bucket, secret);
    assert.equal(attestation.accepts(name, legacy), true);
    assert.equal(attestation.accepts(name, { ...legacy, md5Hash: undefined }), false);

    const { metadata } = attestation.attest(name, { type: contentType, data: bytes, width: 1, height: 1 }, hash, hash);
    const saved = { ...base, metadata };
    assert.equal(metadata.attestationVersion, '2');
    assert.equal(attestation.accepts(name, saved), true);
    assert.equal(attestation.accepts(name, { ...saved, size: '10' }), false);
    assert.equal(attestation.accepts(name, { ...saved, metadata: { ...metadata, sha256: 'ab'.repeat(32) } }), false);
    assert.equal(attestation.accepts(name, { ...saved, metadata: { ...metadata, attestationVersion: undefined } }), false);
});
