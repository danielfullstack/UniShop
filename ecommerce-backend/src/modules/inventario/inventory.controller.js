import { parseAdmin, schemas } from '../admin/admin.validator.js';
import { createInventoryService } from './inventory.service.js';
import { filters, movement, pagination } from './inventory.validator.js';

export function registerInventoryRoutes(router, database) {
    const service = createInventoryService(database);
    const id = (req) => parseAdmin(schemas.id, req.params.id);
    const page = (req) => parseAdmin(pagination, req.query);
    router.get('/inventario', async (req, res) => res.json(await service.list(parseAdmin(filters, req.query))));
    router.get('/inventario/indicadores', async (_req, res) => res.json({ data: await service.summary() }));
    router.get('/inventario/alertas', async (req, res) => res.json(await service.alerts(page(req))));
    router.get('/inventario/productos/:id/movimientos', async (req, res) => res.json(await service.history(id(req), page(req))));
    router.post('/inventario/productos/:id/movimientos', async (req, res) => {
        const data = await service.record(id(req), req.authUser.id_usuario, parseAdmin(movement, req.body));
        res.status(201).json({ data });
    });
}
