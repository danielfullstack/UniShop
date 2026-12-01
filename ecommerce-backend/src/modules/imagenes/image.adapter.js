import { assetPath, parseImageReference } from './image.reference.js';

export function toGallery(rows, productId, bucket, revision) {
    return {
        revision,
        imagenes: rows.map((row, index) => {
            const ref = parseImageReference(row.url);
            const managed = ref?.productId === productId && ref?.bucket === bucket;
            return {
                id: row.id_imagen, orden: row.orden, principal: index === 0, gestionada: managed,
                ...(managed && { archivo: '/admin' + assetPath(productId, row.id_imagen) }),
            };
        }),
    };
}
