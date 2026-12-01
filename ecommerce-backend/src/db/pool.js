import pg from 'pg';
import { log } from '../shared/log.js';

export function createPool(config, logger = log) {
    const pool = new pg.Pool({
        ...config,
        connectionTimeoutMillis: 3000,
        idleTimeoutMillis: 15000,
        query_timeout: 5000,
        keepAlive: true,
    });
    pool.on('error', () => logger('error', 'postgres_idle_connection_error'));
    return pool;
}
