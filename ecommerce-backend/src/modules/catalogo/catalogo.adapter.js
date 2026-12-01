function imageUrl(reference) {
    try {
        const url = new URL(reference);
        if (url.protocol === 'https:' && !url.username && !url.password) return reference;
        if (url.protocol === 'gs:' && /^[\w.-]+$/.test(url.hostname) && url.pathname.length > 1) {
            const object = encodeURIComponent(decodeURIComponent(url.pathname.slice(1)));
            return `https://firebasestorage.googleapis.com/v0/b/${url.hostname}/o/${object}?alt=media`;
        }
    } catch {
        // Omite referencias no aptas para renderizar en el catálogo web.
    }
    return null;
}

export function toCatalogProduct(row) {
    const images = row.imagenes.map(imageUrl).filter(Boolean);
    const specs = Object.fromEntries(Object.entries(row.especificaciones_tecnicas).filter(([key]) => key !== '_origen_catalogo'));
    return {
        id: String(row.id_producto),
        nombre: row.nombre,
        sku: row.sku,
        marca: row.marca,
        descripcion: row.descripcion ?? '',
        caracteristicas: row.caracteristicas ?? '',
        precio: Number(row.precio),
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
