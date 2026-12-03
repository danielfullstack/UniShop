import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { ConfigurationError } from '../config/env.js';
import { HttpError } from '../shared/httpError.js';

const tokenErrors = new Map([
    ['auth/argument-error', 'INVALID_TOKEN'],
    ['auth/invalid-argument', 'INVALID_TOKEN'],
    ['auth/invalid-id-token', 'INVALID_TOKEN'],
    ['auth/id-token-expired', 'TOKEN_EXPIRED'],
    ['auth/id-token-revoked', 'TOKEN_REVOKED'],
    ['auth/user-not-found', 'INVALID_TOKEN'],
]);

export function createFirebaseTokenVerifier({ projectId, emulatorHost }) {
    // El SDK selecciona el emulador leyendo el entorno del proceso.
    if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== emulatorHost ||
        (emulatorHost && (process.env.NODE_ENV !== 'test' || !projectId?.startsWith('demo-') ||
            !/^(127\.0\.0\.1|localhost):\d+$/.test(emulatorHost)))) {
        throw new ConfigurationError('Configuración insegura de Firebase Auth Emulator.');
    }
    if (!projectId) return undefined;
    const name = 'unishop-auth';
    const existing = getApps().find((app) => app.name === name);
    if (existing && existing.options.projectId !== projectId) {
        throw new ConfigurationError('Firebase Auth ya se inicializó con otro proyecto.');
    }
    const app = existing ?? initializeApp({ projectId, credential: applicationDefault() }, name);
    const auth = getAuth(app);

    return async (token) => {
        let claims;
        try {
            // Comprueba revocación y cuenta deshabilitada en cada petición protegida.
            claims = await auth.verifyIdToken(token, true);
        } catch (error) {
            if (error?.code === 'auth/user-disabled') {
                throw new HttpError(403, 'ACCOUNT_DISABLED', 'Cuenta deshabilitada.');
            }
            const code = tokenErrors.get(error?.code);
            if (code) throw new HttpError(401, code, 'Token de autenticación no válido.');
            throw new HttpError(503, 'AUTH_UNAVAILABLE', 'Autenticación temporalmente no disponible.');
        }
        return { authTime: claims.auth_time, uid: claims.uid, email: claims.email, emailVerified: claims.email_verified, name: claims.name };
    };
}
