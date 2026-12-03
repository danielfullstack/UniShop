import { HttpError } from '../../shared/httpError.js';

// Lock the account before any commercial write. Admin status changes take a
// conflicting row lock, so a request cannot write after deactivation commits.
export async function lockActiveAccount(db,id) {
    const {rows:[account]}=await db.query('SELECT estado FROM public.usuarios WHERE id_usuario=$1 FOR SHARE',[id]);
    if (!account?.estado) throw new HttpError(403,'ACCOUNT_DISABLED','Cuenta deshabilitada.');
}
