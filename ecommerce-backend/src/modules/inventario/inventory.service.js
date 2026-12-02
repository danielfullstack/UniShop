import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';
import { createInventoryRepository } from './inventory.repository.js';
import { maxStock } from './inventory.validator.js';

const resultingStock = {
    ENTRADA: (stock, quantity) => stock + quantity,
    SALIDA: (stock, quantity) => stock - quantity,
    AJUSTE: (_stock, quantity) => quantity,
};

function paginated({ data, total }, { pagina, limite }) {
    return { data, meta: { total, pagina, limite, paginas: Math.ceil(total / limite) } };
}

function productNotFound() {
    return new HttpError(404, 'ADMIN_NOT_FOUND', 'Producto no encontrado.');
}

export function createInventoryService(pool) {
    const repository = createInventoryRepository(pool);
    return {
        list: async (filters) => paginated(await repository.list(filters), filters),
        summary: () => repository.summary(),
        alerts: async (page) => paginated(await repository.alerts(page), page),
        async history(id, page) {
            const result = await repository.history(id, page);
            if (!result.existe) throw productNotFound();
            return paginated(result, page);
        },
        record(id, userId, input) {
            return withTransaction(pool, async (client) => {
                const repo = createInventoryRepository(client);
                const product = await repo.lockProduct(id);
                if (!product) throw productNotFound();
                if (product.version !== input.version) {
                    throw new HttpError(409, 'STALE_INVENTORY', 'El producto cambió. Consulta el historial antes de volver a registrar este movimiento.');
                }
                const stock = resultingStock[input.tipo](product.stock, input.cantidad);
                if (stock < 0 || stock > maxStock) {
                    throw new HttpError(409, 'INVENTORY_RANGE', 'El stock resultante está fuera del rango permitido.');
                }
                if (stock === product.stock) {
                    throw new HttpError(409, 'INVENTORY_UNCHANGED', 'El conteo coincide con el stock actual.');
                }
                const type = input.tipo === 'ENTRADA' ? 'REPOSICION' : 'AJUSTE';
                const recorded = await repo.insertMovement(id, userId, type, product.stock, stock, input.motivo);
                const { version } = await repo.setStock(id, stock);
                await repo.reconcileAlert(id, stock, product.stock_minimo);
                return { ...recorded, version };
            });
        },
    };
}
