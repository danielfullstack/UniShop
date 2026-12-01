import { parseAdmin, schemas } from './admin.validator.js';

export function createAdminController(service) {
    const id = (request) => parseAdmin(schemas.id, request.params.id);
    const send = (response, data, status = 200) => response.status(status).json({ data });
    return {
        listProducts: async (req, res) => res.json(await service.listProducts(parseAdmin(schemas.list, req.query))),
        getProduct: async (req, res) => send(res, await service.getProduct(id(req))),
        createProduct: async (req, res) => send(res, await service.createProduct(parseAdmin(schemas.product, req.body)), 201),
        updateProduct: async (req, res) => send(res, await service.updateProduct(id(req), parseAdmin(schemas.productUpdate, req.body))),
        changeState: async (req, res) => send(res, await service.changeState(id(req), parseAdmin(schemas.state, req.body))),
        listCategories: async (_req, res) => send(res, await service.listCategories()),
        createCategory: async (req, res) => send(res, await service.createCategory(parseAdmin(schemas.category, req.body)), 201),
        updateCategory: async (req, res) => send(res, await service.updateCategory(id(req), parseAdmin(schemas.categoryUpdate, req.body))),
    };
}
