import { createHash } from 'node:crypto';
import { HttpError } from '../../shared/httpError.js';

export const methods = ['STRIPE_SIMULADO', 'PAYPAL_SIMULADO', 'YAPE_SIMULADO'];
export const states = ['PENDIENTE', 'PAGADO', 'PREPARANDO', 'ENVIADO', 'LISTO_PARA_RECOJO', 'ENTREGADO', 'CANCELADO'];
export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('base64url');
export const conflict = (code, message) => new HttpError(409, code, message);
export const marker = 'CHECKOUT_SIM_V1:';
export const encodeOrder = (data) => marker + JSON.stringify(data);

export function orderMetadata(value) {
    return value?.startsWith(marker) ? JSON.parse(value.slice(marker.length)) : null;
}

export function allowedTransitions(state, delivery, admin) {
    if (state === 'PENDIENTE') return ['CANCELADO'];
    if (!admin) return [];
    if (state === 'PAGADO') return ['PREPARANDO'];
    if (state === 'PREPARANDO') return [delivery === 'DELIVERY' ? 'ENVIADO' : 'LISTO_PARA_RECOJO'];
    if (state === 'ENVIADO' || state === 'LISTO_PARA_RECOJO') return ['ENTREGADO'];
    return [];
}
