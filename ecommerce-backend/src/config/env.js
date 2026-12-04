import { z } from 'zod';
import { imageBucketPattern } from '../modules/imagenes/image.reference.js';

const port = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(65535));
const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
const isLoopback = (host) => localHosts.has(host);
const origin = z.string().refine((value) => {
    try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
    } catch {
        return false;
    }
});

const environment = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).optional(),
    PORT: port.prefault('3000'),
    CORS_ORIGIN: origin.default('http://localhost:5173'),
    DB_POOL_MAX: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(20)).prefault('5'),
    DATABASE_URL: z.string().optional(),
    FIREBASE_PROJECT_ID: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/).optional(),
    FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
    CHECKOUT_SIMULATION_ENABLED: z.enum(['true', 'false']).default('false'),
    CHECKOUT_PRODUCTION_DEMO_ENABLED: z.enum(['true', 'false']).default('false'),
    CHECKOUT_SIMULATION_DELIVERY_FEE: z.string().regex(/^\d{1,6}\.\d{2}$/).optional(),
    CMS_COMMERCIAL_ENABLED: z.enum(['true', 'false']).default('false'),
    CMS_PUBLICATION_ENABLED: z.enum(['true', 'false']).default('false'),
    CMS_WEB_ENABLED: z.enum(['true', 'false']).default('false'),
    IMAGE_STORAGE_BUCKET: z.string().regex(imageBucketPattern).optional(),
    IMAGE_STORAGE_ATTESTATION_KEY: z.string().regex(/^[a-fA-F0-9]{64}$/).optional(),
    IMAGE_STORAGE_MAX_PER_PRODUCT: z.string().regex(/^\d{1,2}$/).transform(Number).pipe(z.number().int().min(1).max(30)).prefault('8'),
});

const localDatabase = z.object({
    DB_HOST: z.string().refine(isLoopback).default('127.0.0.1'),
    DB_PORT: port.prefault('5432'),
    DB_NAME: z.string().min(1).default('unishop_dev'),
    DB_USER: z.string().min(1).default('unishop_dev_app'),
    DB_PASSWORD: z.string().min(1),
});

export class ConfigurationError extends Error {}

function databaseFromUrl(value, nodeEnv) {
    let url;
    let user;
    let password;
    let database;
    try {
        url = new URL(value);
        user = decodeURIComponent(url.username);
        password = decodeURIComponent(url.password);
        database = decodeURIComponent(url.pathname.slice(1));
    } catch {
        throw new ConfigurationError('DATABASE_URL inválida.');
    }
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hash ||
        !host || !user || !password || !database || database.includes('/')) {
        throw new ConfigurationError('DATABASE_URL inválida.');
    }

    const options = url.searchParams;
    const keys = [...options.keys()];
    const sslmode = options.get('sslmode');
    const channelBinding = options.get('channel_binding');
    if (keys.some((key) => !['sslmode', 'channel_binding'].includes(key)) ||
        new Set(keys).size !== keys.length ||
        ![null, 'disable', 'require', 'verify-full'].includes(sslmode) ||
        ![null, 'require', 'prefer'].includes(channelBinding)) {
        throw new ConfigurationError('Opciones de DATABASE_URL no admitidas.');
    }

    const local = isLoopback(host);
    if (sslmode === 'disable' && (!local || nodeEnv === 'production' || channelBinding)) {
        throw new ConfigurationError('TLS es obligatorio para esta conexión PostgreSQL.');
    }
    const useTls = !local || nodeEnv === 'production' ||
        ['require', 'verify-full'].includes(sslmode) || channelBinding !== null;
    const parsedPort = port.safeParse(url.port || '5432');
    if (!parsedPort.success) throw new ConfigurationError('Puerto de PostgreSQL inválido.');

    return {
        host, port: parsedPort.data, user, password, database,
        ssl: useTls ? { rejectUnauthorized: true, minVersion: 'TLSv1.2' } : false,
        enableChannelBinding: useTls,
    };
}

export function readConfig(source = process.env) {
    const parsed = environment.safeParse(source);
    if (!parsed.success) {
        const variables = [...new Set(parsed.error.issues.map(({ path }) => path[0]))];
        throw new ConfigurationError(`Variables inválidas: ${variables.join(', ')}.`);
    }
    const env = parsed.data;
    let db;
    if (env.DATABASE_URL !== undefined) {
        db = databaseFromUrl(env.DATABASE_URL, env.NODE_ENV);
    } else {
        if (env.NODE_ENV === 'production') throw new ConfigurationError('DATABASE_URL es obligatoria en producción.');
        const result = localDatabase.safeParse(source);
        if (!result.success) {
            const variables = [...new Set(result.error.issues.map(({ path }) => path[0]))];
            throw new ConfigurationError(`Variables PostgreSQL inválidas: ${variables.join(', ')}.`);
        }
        const local = result.data;
        db = {
            host: local.DB_HOST, port: local.DB_PORT, database: local.DB_NAME,
            user: local.DB_USER, password: local.DB_PASSWORD, ssl: false,
        };
    }
    if (db.database.toLowerCase() === 'unishop' || db.user.toLowerCase() === 'postgres') {
        throw new ConfigurationError('Destino PostgreSQL protegido o usuario administrativo.');
    }
    if (env.NODE_ENV === 'production' && !env.CORS_ORIGIN.startsWith('https://')) {
        throw new ConfigurationError('CORS_ORIGIN requiere HTTPS en producción.');
    }
    const checkoutEnabled = env.CHECKOUT_SIMULATION_ENABLED === 'true' &&
        (env.NODE_ENV !== 'production' || env.CHECKOUT_PRODUCTION_DEMO_ENABLED === 'true');
    const projectId = env.FIREBASE_PROJECT_ID;
    const emulatorHost = env.FIREBASE_AUTH_EMULATOR_HOST;
    if (env.NODE_ENV === 'production' && !projectId) {
        throw new ConfigurationError('FIREBASE_PROJECT_ID es obligatorio en producción.');
    }
    if (emulatorHost !== undefined) {
        const emulatorPort = /^(?:127\.0\.0\.1|localhost):(\d+)$/.exec(emulatorHost)?.[1];
        if (env.NODE_ENV !== 'test' || !projectId?.startsWith('demo-') || !port.safeParse(emulatorPort).success) {
            throw new ConfigurationError('Firebase Auth Emulator exige NODE_ENV=test, proyecto demo y loopback.');
        }
    }
    const bucket = env.IMAGE_STORAGE_BUCKET;
    const secret = env.IMAGE_STORAGE_ATTESTATION_KEY;
    if (Boolean(bucket) !== Boolean(secret) || (bucket && (!projectId || emulatorHost ||
        source.FIREBASE_STORAGE_EMULATOR_HOST || source.STORAGE_EMULATOR_HOST))) {
        throw new ConfigurationError('Storage requiere bucket, clave de validación y proyecto Firebase real. Las pruebas inyectan un adaptador aislado.');
    }
    return {
        host: env.HOST ?? (env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
        port: env.PORT, corsOrigin: env.CORS_ORIGIN, db: { ...db, max: env.DB_POOL_MAX },
        firebase: { projectId, emulatorHost },
        checkout: { enabled: checkoutEnabled, deliveryFee: env.CHECKOUT_SIMULATION_DELIVERY_FEE },
        cmsCommercialEnabled: env.CMS_COMMERCIAL_ENABLED === 'true',
        cmsPublicationEnabled: env.CMS_PUBLICATION_ENABLED === 'true',
        cmsEnabled: env.CMS_WEB_ENABLED === 'true',
        images: { bucket, secret, limit: env.IMAGE_STORAGE_MAX_PER_PRODUCT },
    };
}
