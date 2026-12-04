import assert from 'node:assert/strict';
import test from 'node:test';
import { ConfigurationError, readConfig } from '../../src/config/env.js';

test('valida los valores locales y exige la contraseña', () => {
    const config = readConfig({ DB_PASSWORD: 'solo-prueba' });
    assert.equal(config.port, 3000);
    assert.equal(config.db.port, 5432);
    assert.equal(config.db.max, 5);
    assert.equal(config.db.database, 'unishop_dev');
    assert.equal(config.db.user, 'unishop_dev_app');
    assert.equal(config.db.ssl, false);
    assert.equal(config.host, '127.0.0.1');
    assert.throws(() => readConfig({}), ConfigurationError);
    assert.throws(() => readConfig({ PORT: '0', DB_PASSWORD: 'solo-prueba' }), /PORT/);
    assert.throws(() => readConfig({ CORS_ORIGIN: 'https://demo.invalid/otro' }), /CORS_ORIGIN/);
});

test('impide unishop, superusuario y sustitución del destino mediante parámetros', () => {
    assert.throws(() => readConfig({ DB_PASSWORD: 'solo-prueba', DB_NAME: 'unishop' }), /protegido/);
    assert.throws(() => readConfig({ DB_PASSWORD: 'solo-prueba', DB_USER: 'postgres' }), /administrativo/);
    assert.throws(() => readConfig({ DATABASE_URL: 'postgres://app:prueba@127.0.0.1/%75nishop' }), /protegido/);
    assert.throws(() => readConfig({ DATABASE_URL: 'postgres://app:prueba@localhost/dev?dbname=unishop' }), /Opciones/);
});

test('traduce la URL del pooler de Neon a opciones pg con TLS verificado', () => {
    const { db } = readConfig({
        NODE_ENV: 'production',
        FIREBASE_PROJECT_ID: 'unishop-production',
        CORS_ORIGIN: 'https://tienda.example.invalid',
        DATABASE_URL: 'postgresql://app:a%40b@ep-demo-pooler.example.invalid/neondb?sslmode=require&channel_binding=require',
        DB_POOL_MAX: '4',
    });
    assert.deepEqual(db, {
        host: 'ep-demo-pooler.example.invalid', port: 5432, user: 'app', password: 'a@b',
        database: 'neondb', ssl: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
        enableChannelBinding: true, max: 4,
    });
    assert.equal(readConfig({
        NODE_ENV: 'production', FIREBASE_PROJECT_ID: 'unishop-production',
        CORS_ORIGIN: 'https://tienda.example.invalid',
        DATABASE_URL: 'postgresql://app:clave@ep-demo-pooler.example.invalid/neondb?sslmode=require',
    }).host, '0.0.0.0');
});

test('rechaza TLS desactivado fuera del equipo y omite secretos en errores', () => {
    assert.throws(() => readConfig({ NODE_ENV: 'production', DB_PASSWORD: 'solo-prueba' }), /obligatoria/);
    const url = 'postgres://app:secreto-ficticio@remote.example.invalid/dev?sslmode=disable';
    assert.throws(() => readConfig({ DATABASE_URL: url }), (error) =>
        error instanceof ConfigurationError && /TLS/.test(error.message) && !error.message.includes('secreto-ficticio'));
});

test('reserva Firebase Auth Emulator para un proyecto demo local en pruebas', () => {
    const local = { DB_PASSWORD: 'solo-prueba', FIREBASE_PROJECT_ID: 'demo-unishop-auth' };
    const FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    assert.throws(() => readConfig({ ...local, FIREBASE_AUTH_EMULATOR_HOST }), /Emulator/);
    assert.throws(() => readConfig({
        ...local, NODE_ENV: 'test', FIREBASE_PROJECT_ID: 'unishop-produccion', FIREBASE_AUTH_EMULATOR_HOST,
    }), /Emulator/);
    assert.throws(() => readConfig({
        ...local, NODE_ENV: 'test', FIREBASE_AUTH_EMULATOR_HOST: 'example.invalid:9099',
    }), /Emulator/);
    const production = {
        NODE_ENV: 'production', DATABASE_URL: 'postgres://app:prueba@db.example.invalid/dev',
        CORS_ORIGIN: 'https://tienda.example.invalid',
    };
    assert.throws(() => readConfig(production), /FIREBASE_PROJECT_ID/);
    assert.throws(() => readConfig({
        ...production, FIREBASE_PROJECT_ID: 'demo-unishop-auth', FIREBASE_AUTH_EMULATOR_HOST,
    }), /Emulator/);
    assert.equal(readConfig({ ...local, NODE_ENV: 'test', FIREBASE_AUTH_EMULATOR_HOST }).firebase.emulatorHost,
        FIREBASE_AUTH_EMULATOR_HOST);
});
