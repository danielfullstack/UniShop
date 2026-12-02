import { assetPath, isManagedStorageAlias, parseImageReference } from '../imagenes/image.reference.js';

const privateKey = /^(?:token|accesstoken|signature|generation|generacion|hmac|attestation|atestacion|privatekey|credential|credentials)$/i;
const signatureParameter = /^(?:token|access_token|signature|generation|hmac|x-goog-|x-amz-)/i;

export function imageUrl(reference) {
    try {
        const url = new URL(reference);
        if (isManagedStorageAlias(reference)) return null;
        if (url.protocol === 'https:' && !url.username && !url.password && !url.hash &&
            ![...url.searchParams.keys()].some((key) => signatureParameter.test(key))) {
            return reference;
        }
        if (url.protocol === 'gs:' && !url.hash && !url.search && /^[\w.-]+$/.test(url.hostname) && url.pathname.length > 1) {
            const object = encodeURIComponent(decodeURIComponent(url.pathname.slice(1)));
            return `https://firebasestorage.googleapis.com/v0/b/${url.hostname}/o/${object}?alt=media`;
        }
    } catch {
        // Omite referencias no aptas para renderizar en el catálogo web.
    }
    return null;
}

function publicSpecs(value) {
    if (Array.isArray(value)) return value.map(publicSpecs);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value)
            .filter(([key]) => !key.startsWith('_') && !privateKey.test(key.replace(/[-_\s]/g, '')))
            .map(([key, item]) => [key, publicSpecs(item)]));
    }
    if (typeof value === 'string') {
        const text = value.trim();
        if (/^gs:\/\//i.test(text) || (/^https:\/\//i.test(text) && !imageUrl(text))) return null;
    }
    return value;
}

export function toCatalogProduct(row) {
    const images = row.imagenes.map(({ id, url }) => {
        const ref = parseImageReference(url);
        if (ref) return ref.productId === row.id_producto ? assetPath(row.id_producto, id) : null;
        return imageUrl(url);
    }).filter(Boolean);
    const specs = publicSpecs(row.especificaciones_tecnicas ?? {});
    return {
        id: String(row.id_producto),
        nombre: row.nombre,
        sku: row.sku,
        marca: row.marca,
        descripcion: row.descripcion ?? '',
        caracteristicas: row.caracteristicas ?? '',
        precio: Number(row.precio),
        precioAnterior: row.precio_anterior == null ? null : Number(row.precio_anterior),
        stock: row.stock,
        categoria: row.categoria,
        categoriaId: row.id_categoria,
        imagen: images[0] ?? '',
        imagenes: images,
        etiquetas: Array.isArray(specs.etiquetas) ? specs.etiquetas.filter((tag) => typeof tag === 'string') : [],
        especificacionesTecnicas: specs,
        fechaCreacion: row.fecha_creacion,
    };
}
