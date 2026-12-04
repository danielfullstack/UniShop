import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';

const withoutNul = (value) => !value.includes(String.fromCodePoint(0));
export const name = z.string().trim().min(1).max(150).refine(withoutNul);
export const email = z.string().trim().toLowerCase().max(255).regex(/^[^\s@]+@[^\s@]+$/u).refine(withoutNul);
const phone = z.string().trim().min(1).max(15).refine(withoutNul).nullable();
const syncSchema = z.strictObject({ nombre_completo: name.optional() });
const patchSchema = z.strictObject({
    nombre_completo: name.optional(),
    telefono: phone.optional(),
}).refine((data) => Object.keys(data).length > 0);

function parse(schema, input) {
    const result = schema.safeParse(input);
    if (!result.success) throw new HttpError(400, 'INVALID_PROFILE', 'Campos de perfil inválidos.');
    return result.data;
}

export const validateSync = (body) => parse(syncSchema, body === undefined ? {} : body);
export const validatePatch = (body) => parse(patchSchema, body);
