import { z } from 'zod';

export const maxStock = 2147483647;
const queryNumber = (max) => z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().min(1).max(max));
export const pagination = z.strictObject({
    pagina: queryNumber(10000).prefault('1'),
    limite: queryNumber(100).prefault('20'),
});
export const filters = pagination.extend({
    producto: queryNumber(maxStock).optional(),
    q: z.string().trim().max(150).refine((value) => !value.includes('\0')).default(''),
    disponibilidad: z.enum(['AGOTADO', 'STOCK_BAJO', 'DISPONIBLE']).optional(),
});
export const movement = z.strictObject({
    tipo: z.enum(['ENTRADA', 'SALIDA', 'AJUSTE']),
    cantidad: z.number().int().min(0).max(maxStock),
    motivo: z.string().trim().min(1).max(1000).refine((value) => !value.includes('\0')),
    version: z.string().regex(/^\d{1,10}$/),
}).refine(({ tipo, cantidad }) => tipo === 'AJUSTE' || cantidad > 0, { path: ['cantidad'] });
