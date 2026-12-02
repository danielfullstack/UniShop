import { imageUrl } from '../catalogo/catalogo.adapter.js';
import { assetPath, parseImageReference } from '../imagenes/image.reference.js';

function thumbnail(row) {
    if (!row.imagen_url) return null;
    const ref = parseImageReference(row.imagen_url);
    if (ref) return ref.productId === row.id_producto ? { archivo:'/admin'+assetPath(row.id_producto,row.imagen_id) } : null;
    const url=imageUrl(row.imagen_url);
    return url ? { url } : null;
}

export function toAdminProduct(row) {
    return {
        id: row.id_producto, nombre: row.nombre, sku: row.sku, marca: row.marca,
        precio: Number(row.precio), stock: row.stock, stockMinimo: row.stock_minimo, estado: row.estado,
        ...(row.imagen_id && { miniatura:thumbnail(row) }),
        categoriaId: row.id_categoria, categoria: row.categoria, version: row.version,
    };
}

export function toAdminProductDetail(row, publicationIssues) {
    const specs = Object.entries(row.especificaciones_tecnicas).filter(([key]) => !key.startsWith('_'));
    return {
        ...toAdminProduct(row),
        descripcion: row.descripcion, caracteristicas: row.caracteristicas,
        precioAnterior: row.precio_anterior === null ? null : Number(row.precio_anterior),
        especificacionesTecnicas: Object.fromEntries(specs), fechaActualizacion: row.fecha_actualizacion,
        requisitosPublicacionPendientes: publicationIssues,
    };
}

export function toAdminCategory(row) {
    return { id: row.id_categoria, nombre: row.nombre, descripcion: row.descripcion, version: row.version };
}
