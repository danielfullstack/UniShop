import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';

const integer = (max) => z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(max));
const price = z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).transform(Number);
const id = integer(2147483647);
const tag = z.string().trim().min(1).max(100);
const filters = z.strictObject({
    q: z.string().trim().max(150).optional(),
    ids: z.string().regex(/^[1-9]\d*(?:,[1-9]\d*){0,23}$/).transform((value) => value.split(",").map(Number))
        .pipe(z.array(z.number().int().max(2147483647))).optional(),
    categoria: id.optional(),
    marca: z.string().trim().min(1).max(100).optional(),
    oferta: z.literal('true').optional(),
    precioMin: price.optional(),
    precioMax: price.optional(),
    disponibilidad: z.enum(['disponible', 'agotado']).optional(),
    orden: z.enum(['recientes', 'precio_asc', 'precio_desc', 'nombre']).default('recientes'),
    pagina: integer(10000).prefault('1'),
    limite: integer(100).prefault('24'),
    etiqueta: z.union([tag.transform((value) => [value]), z.array(tag).max(12)]).optional(),
}).refine(({ precioMin, precioMax }) => precioMin === undefined || precioMax === undefined || precioMin <= precioMax);

function parse(schema, input) {
    const result = schema.safeParse(input);
    if (!result.success) throw new HttpError(400, 'INVALID_CATALOG_QUERY', 'Revisa los filtros o el identificador del producto.');
    return result.data;
}

export const parseCatalogFilters = (query) => parse(filters, query);
export const parseProductId = (value) => parse(id, value);
