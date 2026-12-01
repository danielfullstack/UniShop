import assert from 'node:assert/strict';
import test from 'node:test';
import { createFirebaseImageStorage } from '../../src/integrations/firebaseImageStorage.js';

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
    assert.equal((await storage.put(key, Buffer.from('bytes'), { type: 'image/png', md5Hash: 'hash-prueba', metadata: {} })).generation, generation);
    assert.equal((await storage.stat(key, generation)).generation, generation);
    assert.equal((await storage.read(key, generation)).toString(), 'bytes');
    await storage.remove(key, generation);
    assert.equal(calls[0][0].searchParams.get('ifGenerationMatch'), '0');
    assert.equal(calls[0][0].searchParams.get('uploadType'), 'multipart');
    assert.match(calls[0][1].body.toString(), /"name":"productos\/1\//);
    assert.equal(calls[3][0].searchParams.get('generation'), generation);
    assert.equal(calls[3][0].searchParams.get('ifGenerationMatch'), generation);
    assert.ok(calls.every(([url, init]) => url.origin === 'https://storage.googleapis.com' && init.redirect === 'error' && init.signal));
});
