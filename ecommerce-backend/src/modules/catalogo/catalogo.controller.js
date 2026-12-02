import { parseCatalogFilters, parseProductId } from './catalogo.validator.js';

export function createCatalogController(service) {
    return {
        async list(request, response) {
            response.json(await service.list(parseCatalogFilters(request.query)));
        },
        async get(request, response) {
            response.json({ data: await service.get(parseProductId(request.params.id)) });
        },
        async brands(_request, response) {
            response.json({ data: await service.brands() });
        },
        async categories(_request, response) {
            response.json({ data: await service.categories() });
        },
    };
}
