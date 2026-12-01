import { validatePatch, validateSync } from './usuario.validator.js';

export function createUserController(service) {
    return {
        async sync(request, response) {
            const { user, created } = await service.sync(request.identity, validateSync(request.body));
            response.status(created ? 201 : 200).json({ data: user });
        },

        me(request, response) {
            response.json({ data: request.authUser });
        },

        async update(request, response) {
            const user = await service.updateProfile(request.identity.uid, validatePatch(request.body));
            response.json({ data: user });
        },
    };
}
