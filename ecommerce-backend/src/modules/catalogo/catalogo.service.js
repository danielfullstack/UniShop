import { HttpError } from '../../shared/httpError.js';
import { toCatalogProduct } from './catalogo.adapter.js';

const transientErrors = new Set([
    'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH',
    '57P01', '57P02', '57P03', '53300', '57014',
]);

async function read(operation) {
    try {
        return await operation();
    } catch (error) {
        if (transientErrors.has(error?.code) || /^08/.test(error?.code ?? '') ||
            ['Query read timeout', 'timeout exceeded when trying to connect', 'Connection terminated unexpectedly']
                .includes(error?.message)) {
            throw new HttpError(503, 'CATALOG_UNAVAILABLE', 'Catálogo temporalmente no disponible.');
        }
        throw error;
    }
}

export function createCatalogService(repository) {
    return {
        async list(filters) {
            const { productos, total } = await read(() => repository.list(filters));
            return {
                data: productos.map(toCatalogProduct),
                meta: {
                    pagina: filters.pagina, limite: filters.limite, total,
                    paginas: Math.ceil(total / filters.limite),
                },
            };
        },
        async get(id) {
            const product = await read(() => repository.get(id));
            if (!product) throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
            return { ...toCatalogProduct(product), relacionados: (product.relacionados ?? []).map(toCatalogProduct) };
        },
        brands() {
            return read(() => repository.brands());
        },
        categories() {
            return read(() => repository.categories());
        },
    };
}
