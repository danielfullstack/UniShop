import { HttpError } from '../../shared/httpError.js';
import { email, name } from './usuario.validator.js';

function requireActive(user) {
    if (!user) throw new HttpError(403, 'PROFILE_REQUIRED', 'El perfil aún no está registrado.');
    if (!user.estado) throw new HttpError(403, 'ACCOUNT_DISABLED', 'Cuenta deshabilitada.');
    return user;
}

function requireMatchingEmail(user, verifiedEmail) {
    if (user.email !== verifiedEmail) {
        throw new HttpError(409, 'EMAIL_CHANGE_REQUIRED', 'El cambio de correo requiere un procedimiento separado.');
    }
    return user;
}

export function createUserService(repository) {
    return {
        async sync(identity, profile) {
            const existing = await repository.findByUid(identity.uid);
            if (existing) requireActive(existing);

            const verifiedEmail = email.safeParse(identity.email);
            if (!verifiedEmail.success || identity.emailVerified !== true) {
                throw new HttpError(403, 'VERIFIED_EMAIL_REQUIRED', 'Verifica tu correo en Firebase.');
            }
            if (existing) return { user: requireMatchingEmail(existing, verifiedEmail.data), created: false };

            const fullName = name.safeParse(profile.nombre_completo ?? identity.name);
            if (!fullName.success) {
                throw new HttpError(422, 'NAME_REQUIRED', 'Se requiere un nombre válido.');
            }

            let created;
            try {
                created = await repository.insert({ uid: identity.uid, email: verifiedEmail.data, name: fullName.data });
            } catch (error) {
                if (error?.code === '23505' && error.constraint === 'usuarios_email_key') {
                    throw new HttpError(409, 'EMAIL_CONFLICT', 'El correo no se puede vincular automáticamente.');
                }
                throw error;
            }

            // La lectura posterior también ve la fila si otra solicitud ganó el INSERT.
            const user = requireActive(await repository.findByUid(identity.uid));
            return { user: requireMatchingEmail(user, verifiedEmail.data), created };
        },

        async activeUser(uid) {
            return requireActive(await repository.findByUid(uid));
        },

        async updateProfile(uid, profile) {
            const user = await repository.updateProfile(uid, profile);
            if (!user) throw new HttpError(403, 'FORBIDDEN', 'Acceso denegado.');
            return user;
        },
    };
}
