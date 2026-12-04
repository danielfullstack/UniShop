import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';
import { toAdminCategory, toAdminProduct, toAdminProductDetail } from './admin.adapter.js';
import { createInventoryRepository } from '../inventario/inventory.repository.js';
import { recordInventoryMovementInTransaction } from '../inventario/inventory.service.js';
import { sku } from './admin.validator.js';

const transitions = {
    EN_EDICION: 'ACTIVO',
    ACTIVO: 'INACTIVO',
    INACTIVO: 'ACTIVO',
};

function current(row, version, resource) {
    if (!row) throw new HttpError(404, 'ADMIN_NOT_FOUND', `${resource} no encontrado.`);
    if (version !== undefined && row.version !== version) {
        throw new HttpError(409, 'STALE_VERSION', 'Otro cambio se guardó antes. Recarga el registro y vuelve a editar.');
    }
    return row;
}

export async function createProductInTransaction(repository, client, input, { initialStock = 0, actorId, reason } = {}) {
    if (!await repository.getCategory(input.categoriaId)) {
        throw new HttpError(400, 'CATEGORY_NOT_FOUND', 'La categoría seleccionada no existe.');
    }
    if (await repository.reserveSku(input.sku)) {
        throw new HttpError(409, 'SKU_CONFLICT', 'Ya existe un producto con ese SKU.');
    }
    const inserted = await repository.createProduct(input);
    if (!inserted) throw new HttpError(503, 'ADMIN_UNAVAILABLE', 'Estado de creación no disponible.');
    let product = await repository.getProduct(inserted.id_producto);
    if (initialStock > 0) {
        await recordInventoryMovementInTransaction(client, product.id_producto, actorId, {
            tipo: 'ENTRADA', cantidad: initialStock, motivo: reason, version: product.version,
        });
    } else {
        await createInventoryRepository(client).reconcileAlert(product.id_producto, product.stock, product.stock_minimo);
    }
    product = await repository.getProduct(product.id_producto);
    return product;
}

export function createAdminService(database, makeRepository, images) {
    const repo = makeRepository(database);
    const transaction = (work) => withTransaction(database, (client) => work(makeRepository(client), client));

    const publicationIssues = async (row, strict = false) => {
        const issues = [];
        if (!row.nombre.trim() || !row.descripcion?.trim() || !sku.safeParse(row.sku).success ||
            !row.id_categoria || !(Number(row.precio) > 0) || !Number.isInteger(row.stock) || row.stock < 0) {
            issues.push('Completa nombre, descripción, SKU, categoría y precio. Verifica las existencias.');
        }
        try {
            if (!await images.isApproved(row.id_producto, row.imagen_principal)) {
                issues.push('Se requiere una imagen principal aprobada para este producto.');
            }
        } catch (error) {
            if (strict || error.code !== 'IMAGE_STORAGE_UNAVAILABLE') throw error;
            issues.push('No se pudo verificar la imagen principal en el almacenamiento.');
        }
        return issues;
    };
    const detail = async (row, issues) => toAdminProductDetail(row, issues ?? await publicationIssues(row));

    async function checkProductFields(repository, input, row) {
        if (row?.estado === 'ACTIVO' && ((input.sku !== undefined && input.sku !== row.sku) ||
            input.descripcion === null)) {
            throw new HttpError(409, 'ACTIVE_PRODUCT_FIELDS', 'Desactiva el producto antes de cambiar su SKU o quitar la descripción.');
        }
        if (input.categoriaId !== undefined && !await repository.getCategory(input.categoriaId)) {
            throw new HttpError(400, 'CATEGORY_NOT_FOUND', 'La categoría seleccionada no existe.');
        }
        if (input.sku !== undefined && input.sku !== row?.sku && await repository.reserveSku(input.sku, row?.id_producto)) {
            throw new HttpError(409, 'SKU_CONFLICT', 'Ya existe un producto con ese SKU.');
        }
    }

    return {
        async listProducts(filters) {
            const { total, rows } = await repo.listProducts(filters);
            return { data: rows.map(toAdminProduct), meta: {
                pagina: filters.pagina, limite: filters.limite, total, paginas: Math.ceil(total / filters.limite),
            } };
        },
        async getProduct(id) {
            return detail(current(await repo.getProduct(id), undefined, 'Producto'));
        },
        createProduct(input) {
            return transaction(async (repository, client) => {
                const product = await createProductInTransaction(repository, client, input);
                return detail(product);
            });
        },
        updateProduct(id, { version, ...input }) {
            return transaction(async (repository, client) => {
                const row = current(await repository.getProduct(id, true), version, 'Producto');
                await checkProductFields(repository, input, row);
                await repository.updateProduct(id, input);
                if (input.stockMinimo !== undefined && input.stockMinimo !== row.stock_minimo) {
                    await createInventoryRepository(client).reconcileAlert(id, row.stock, input.stockMinimo);
                }
                return detail(await repository.getProduct(id));
            });
        },
        changeState(id, { version, estado }) {
            return transaction(async (repository,client) => {
                const product = current(await repository.getProduct(id, true), version, 'Producto');
                if (transitions[product.estado] !== estado) {
                    throw new HttpError(409, 'INVALID_PRODUCT_TRANSITION', 'Ese cambio de estado no está permitido.');
                }
                const issues = estado === 'ACTIVO' ? await publicationIssues(product, true) : undefined;
                if (issues?.length) {
                    throw new HttpError(409, 'PUBLICATION_REQUIREMENTS', 'Completa los requisitos de publicación del producto.');
                }
                if (!await repository.setProductState(id, estado)) {
                    throw new HttpError(503, 'ADMIN_UNAVAILABLE', 'Estado de publicación no disponible.');
                }
                return detail(await repository.getProduct(id), issues);
            });
        },
        async listCategories() {
            return (await repo.listCategories()).map(toAdminCategory);
        },
        createCategory(input) {
            return transaction(async (repository,client) => {
                if (await repository.reserveCategory(input.nombre)) {
                    throw new HttpError(409, 'CATEGORY_CONFLICT', 'Ya existe una categoría con ese nombre.');
                }
                return toAdminCategory(await repository.createCategory(input));
            });
        },
        updateCategory(id, { version, ...input }) {
            return transaction(async (repository,client) => {
                current(await repository.getCategory(id, true), version, 'Registro de categoría');
                if (input.nombre !== undefined && await repository.reserveCategory(input.nombre, id)) {
                    throw new HttpError(409, 'CATEGORY_CONFLICT', 'Ya existe una categoría con ese nombre.');
                }
                return toAdminCategory(await repository.updateCategory(id, input));
            });
        },
    };
}
