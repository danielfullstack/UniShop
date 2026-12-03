import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, resolveActiveUser } from '../../middleware/auth.js';
import { HttpError } from '../../shared/httpError.js';
import { createUserRepository } from '../usuarios/usuario.repository.js';
import { createUserService } from '../usuarios/usuario.service.js';
import { methods, states } from './order-policy.js';
import { createOrderService } from './order.service.js';

const id = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const key = z.uuidv4().transform((value) => value.toLowerCase());
const selection = {
    entrega: z.enum(['DELIVERY', 'RECOJO_EN_TIENDA']),
    cupon: z.string().trim().min(1).max(50).toUpperCase().optional(),
};
const quote = z.strictObject(selection);
const order = z.strictObject({
    ...selection, clave: key, huella: z.string().regex(/^[\w-]{43}$/),
    nombre: z.string().trim().min(1).max(150), correo: z.string().trim().toLowerCase().pipe(z.email().max(255)),
    telefono: z.string().trim().regex(/^\+?[0-9][0-9 -]{5,14}$/).max(15),
    direccion: z.string().trim().min(1).max(400).optional(),
    referencia: z.string().trim().max(250).optional(),
}).refine((body) => body.entrega !== 'DELIVERY' || Boolean(body.direccion))
    .transform((body) => body.entrega === 'DELIVERY' ? body : { ...body, direccion: undefined, referencia: undefined });
const payment = z.strictObject({ clave: key, metodo: z.enum(methods), aprobado: z.boolean() });
const date = z.iso.date().refine((value) => !value.startsWith('0000'));
const list = (paymentList) => z.strictObject({
    estado: z.enum(paymentList ? ['APROBADO','RECHAZADO','PENDIENTE'] : states).optional(),
    q: z.string().trim().min(1).max(80).optional(), desde: date.optional(), hasta: date.optional(),
    metodo: z.enum(methods).optional(),
    pagina: z.string().regex(/^[1-9]\d{0,3}$/).default('1').transform(Number),
}).refine((filter) => !filter.desde || !filter.hasta || filter.desde <= filter.hasta);
const notificationList=z.strictObject({
    leida:z.enum(['true','false']).optional(),
    pagina:z.string().regex(/^[1-9]\d{0,3}$/).default('1').transform(Number),
});

function parse(schema, input) {
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw new HttpError(400, 'INVALID_CHECKOUT_INPUT', 'Revisa los datos de contacto, entrega y filtros.');
    return parsed.data;
}

export function orderRoutes(database, verifyToken, commercialEnabled, options) {
    const router = Router();
    const service = createOrderService(database, commercialEnabled, options);
    const protectedPaths = ['/checkout','/pedidos','/notificaciones','/admin/pedidos','/admin/pagos'];
    router.use(protectedPaths, (_req,res,next) => { res.set('Cache-Control','no-store'); next(); },
        authenticate(verifyToken), resolveActiveUser(createUserService(createUserRepository(database))));
    router.use(['/admin/pedidos','/admin/pagos'],requireRole('ADMINISTRADOR'));
    const user = (req) => req.authUser.id_usuario;
    const param = (req) => parse(id,req.params.id);
    const reply = (res,data) => res.json({ data });
    router.get('/checkout', async (_req,res) => reply(res,await service.options()));
    router.post('/checkout/cotizar', async (req,res) => reply(res,await service.quote(user(req),parse(quote,req.body))));
    router.post('/checkout/recuperar', async (req,res) =>
        reply(res,await service.recover(user(req),parse(z.strictObject({ clave:key }),req.body).clave)));
    router.post('/pedidos', async (req,res) => reply(res,await service.create(user(req),parse(order,req.body))));
    router.get('/pedidos', async (req,res) => reply(res,await service.list(user(req),parse(list(false),req.query),false)));
    router.get('/pedidos/:id', async (req,res) => reply(res,await service.detail(user(req),param(req),false)));
    router.post('/pedidos/:id/pagos', async (req,res) => reply(res,await service.pay(user(req),param(req),parse(payment,req.body))));
    router.post('/pedidos/:id/cancelar', async (req,res) => reply(res,await service.change(user(req),param(req),'CANCELADO',false)));
    router.get('/notificaciones',async (req,res)=>reply(res,
        await service.customerNotifications(user(req),parse(notificationList,req.query))));
    router.get('/admin/pedidos', async (req,res) => reply(res,await service.list(null,parse(list(false),req.query),false)));
    router.get('/admin/pagos', async (req,res) => reply(res,await service.list(null,parse(list(true),req.query),true)));
    router.get('/admin/pedidos/:id', async (req,res) => reply(res,await service.detail(user(req),param(req),true)));
    router.patch('/admin/pedidos/:id/estado', async (req,res) => {
        const { estado } = parse(z.strictObject({ estado: z.enum(states) }),req.body);
        return reply(res,await service.change(user(req),param(req),estado,true));
    });
    return router;
}
