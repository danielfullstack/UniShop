import sharp from 'sharp';
import { z } from 'zod';
import { HttpError } from '../../shared/httpError.js';
import { formats, isImageType, maxDimension, maxImageBytes, maxPixels } from './image.limits.js';
import { imageUploadIdPattern } from './image.reference.js';

const id = z.number().int().min(1).max(2147483647);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const imageSchemas = {
    id: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id),
    uploadId: z.string().regex(imageUploadIdPattern),
    order: z.strictObject({ revision, ids: z.array(id).min(1).max(100) }),
    revision: z.strictObject({ revision }),
    cleanup: z.strictObject({ generacion: z.string().regex(/^[1-9]\d{0,19}$/) }),
};

export function parseImageInput(schema, input) {
    const result = schema.safeParse(input);
    if (!result.success) throw new HttpError(400, 'INVALID_GALLERY_REQUEST', 'Revisa los identificadores y la versión de la galería.');
    return result.data;
}

function hasAnimation(input, format) {
    if (format === 'jpeg') return false;
    const png = format === 'png';
    const end = png ? input.length : Math.min(input.length, 8 + input.readUInt32LE(4));
    for (let offset = png ? 8 : 12; offset + 8 <= end;) {
        const start = offset + 8;
        const length = png ? input.readUInt32BE(offset) : input.readUInt32LE(offset + 4);
        const nameOffset = png ? offset + 4 : offset;
        const type = input.toString('ascii', nameOffset, nameOffset + 4);
        if (png && ['acTL', 'fcTL', 'fdAT'].includes(type)) return true;
        if (!png && (type === 'ANIM' || type === 'ANMF' ||
            (type === 'VP8X' && length > 0 && start < end && (input[start] & 2)))) return true;
        offset = start + length + (png ? 4 : length % 2);
    }
    return false;
}

const animated = () => new HttpError(422, 'IMAGE_INVALID', 'La imagen está animada. Exporta un solo cuadro como JPEG, PNG o WebP.');

let activeDecodes = 0;

export async function validateImage(input, mime) {
    if (!isImageType(mime)) throw new HttpError(415, 'IMAGE_TYPE', 'Selecciona un archivo JPEG, PNG o WebP.');
    if (!Buffer.isBuffer(input) || !input.length) throw new HttpError(400, 'IMAGE_EMPTY', 'Selecciona un archivo con contenido.');
    if (input.length > maxImageBytes) throw new HttpError(413, 'IMAGE_TOO_LARGE', 'El límite por imagen es 5 MiB.');
    const format = input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff ? 'jpeg'
        : input.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'png'
        : input.toString('ascii', 0, 4) === 'RIFF' && input.toString('ascii', 8, 12) === 'WEBP' ? 'webp' : null;
    if (!format || formats[format] !== mime) {
        throw new HttpError(415, 'IMAGE_TYPE', 'El contenido del archivo no coincide con el formato declarado.');
    }
    if (hasAnimation(input, format)) throw animated();
    if (activeDecodes >= 2) throw new HttpError(503, 'IMAGE_BUSY', 'Hay otras imágenes procesándose. Reintenta en unos segundos.');
    activeDecodes += 1;
    try {
        // La lectura de cabecera se separa de la decodificación limitada.
        const info = await sharp(input, { limitInputPixels: false, failOn: 'warning' }).metadata();
        if ((info.pages ?? 1) > 1) throw animated();
        if (info.format !== format || !info.width || !info.height) {
            throw new HttpError(422, 'IMAGE_INVALID', 'La imagen debe ser estática y tener una cabecera válida.');
        }
        if (info.width > maxDimension || info.height > maxDimension || info.width * info.height > maxPixels) {
            throw new HttpError(422, 'IMAGE_DIMENSIONS', 'La imagen debe medir hasta 4096 × 4096 píxeles.');
        }
        const output = sharp(input, { limitInputPixels: maxPixels, failOn: 'warning' }).autoOrient();
        const encoder = format === 'png' ? output.png() : output.toFormat(format, { quality: 90 });
        const { data, info: sanitized } = await encoder.toBuffer({ resolveWithObject: true });
        if (data.length > maxImageBytes) throw new HttpError(413, 'IMAGE_TOO_LARGE', 'La imagen procesada supera 5 MiB.');
        return { data, type: mime, width: sanitized.width, height: sanitized.height };
    } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(422, 'IMAGE_INVALID', 'No se pudo decodificar la imagen.');
    } finally {
        activeDecodes -= 1;
    }
}
