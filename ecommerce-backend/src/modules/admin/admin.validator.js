import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';

const integer = (max) => z.number().int().min(1).max(max);
const queryInteger = (max) => z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(integer(max));
const id = integer(2147483647);
const queryId = queryInteger(2147483647);
const text = (length) => z.string().trim().max(length).refine((value) => !value.includes('\0'));
const optionalText = (length) => text(length).transform((value) => value || null).nullable();
export const sku = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/);
const price = z.union([z.string(), z.number().transform(String)])
    .pipe(z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0));
const version = z.string().regex(/^\d{1,10}$/);
const states = z.enum(['EN_EDICION', 'ACTIVO', 'INACTIVO']);
function validJson(value, depth = 0) {
    if (depth > 8) return false;
    if (value === null || typeof value === 'boolean') return true;
    if (typeof value === 'string') return !value.includes('\0');
    if (typeof value === 'number') return Number.isFinite(value);
    if (Array.isArray(value)) return value.every((item) => validJson(item, depth + 1));
    return typeof value === 'object' && Object.entries(value)
        .every(([key, item]) => !key.includes('\0') && validJson(item, depth + 1));
}

const specs = z.record(z.string(), z.unknown()).refine((value) =>
    !Object.keys(value).some((key) => key.startsWith('_')) && validJson(value));

const product = z.strictObject({
    nombre: text(150).refine(Boolean), sku, marca: optionalText(100).optional(),
    descripcion: optionalText(6000).optional(), caracteristicas: optionalText(6000).optional(),
    precio: price, precioAnterior: price.nullable().optional(), categoriaId: id,
    stockMinimo: id.optional(), especificacionesTecnicas: specs.optional(),
});
const category = z.strictObject({
    nombre: z.string().transform((value) => value.trim().replace(/\s+/gu, ' '))
        .pipe(text(100).refine(Boolean)),
    descripcion: optionalText(3000).optional(),
});
const update = (schema) => schema.partial().extend({ version }).refine((value) => Object.keys(value).length > 1);

export const schemas = {
    id: queryId,
    list: z.strictObject({
        q: text(150).optional(), categoria: queryId.optional(), estado: states.optional(),
        disponibilidad: z.enum(['disponible', 'agotado']).optional(),
        orden: z.enum(['recientes', 'nombre', 'precio_asc', 'precio_desc']).default('recientes'),
        pagina: queryInteger(10000).prefault('1'), limite: queryInteger(100).prefault('20'),
    }),
    product,
    productUpdate: update(product),
    state: z.strictObject({ version, estado: z.enum(['ACTIVO', 'INACTIVO']) }),
    category,
    categoryUpdate: update(category),
};

export function parseAdmin(schema, value) {
    const result = schema.safeParse(value);
    if (!result.success) {
        const key = result.error.issues[0]?.path[0];
        const field = typeof key === 'string' && /^[a-zA-Z]+$/.test(key) && Object.hasOwn(value ?? {}, key)
            ? ` Revisa el campo ${key}.` : '';
        throw new HttpError(400, 'INVALID_ADMIN_REQUEST', `Solicitud administrativa inválida.${field}`);
    }
    return result.data;
}
