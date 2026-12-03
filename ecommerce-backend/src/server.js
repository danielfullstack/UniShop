import { createServer } from 'node:http';
import { createApp } from './app.js';
import { ConfigurationError, readConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import { createFirebaseTokenVerifier } from './integrations/firebaseAuth.js';
import { createFirebaseImageStorage } from './integrations/firebaseImageStorage.js';
import { log } from './shared/log.js';

function start(config) {
    const verifyToken = createFirebaseTokenVerifier(config.firebase);
    const pool = createPool(config.db);
    const imageStorage = config.images.bucket ? createFirebaseImageStorage(config.images.bucket) : undefined;
    const app = createApp({
        database: pool, corsOrigin: config.corsOrigin, verifyToken,
        imageStorage, imageSecret: config.images.secret, imageLimit: config.images.limit, cmsEnabled: config.cmsEnabled,
        checkout: config.checkout,
        cmsPublicationEnabled: config.cmsPublicationEnabled, cmsCommercialEnabled: config.cmsCommercialEnabled,
    });
    const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, app);
    let stopping = false;

    async function stop() {
        if (stopping) return;
        stopping = true;
        const deadline = setTimeout(() => {
            log('error', 'shutdown_timeout');
            process.exit(1);
        }, 15000);
        deadline.unref();
        try {
            if (server.listening) {
                await new Promise((resolve, reject) => {
                    server.close((error) => error ? reject(error) : resolve());
                });
            }
            await pool.end();
            log('info', 'server_stopped');
        } catch {
            log('error', 'shutdown_failed');
            process.exitCode = 1;
        }
    }

    server.on('error', () => {
        log('error', 'http_server_error');
        process.exitCode = 1;
        void stop();
    });
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    server.listen(config.port, config.host, () => log('info', 'server_started'));
}

try {
    start(readConfig());
} catch (error) {
    if (error instanceof ConfigurationError) console.error(error.message);
    else log('error', 'startup_failed');
    process.exitCode = 1;
}
