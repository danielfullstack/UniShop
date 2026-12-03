import { lockActiveAccount } from '../usuarios/activeAccount.js';
import { withTransaction } from '../../db/transaction.js';
import { HttpError } from '../../shared/httpError.js';
import { createPurchaseRepository } from '../compra/compra.repository.js';
import { quoteTotals } from '../compra/compra.service.js';
import { createInventoryRepository } from '../inventario/inventory.repository.js';
import { allowedTransitions, conflict, digest, encodeOrder, methods, orderMetadata } from './order-policy.js';
import { createOrderRepository } from './order.repository.js';

const notFound = () => new HttpError(404, 'ORDER_NOT_FOUND', 'Pedido no encontrado.');
const changed = () => conflict('QUOTE_CHANGED', 'El importe o el carrito cambió. Revisa la nueva cotización.');
const stockError = () => conflict('ORDER_STOCK', 'Hay productos agotados, no publicados o con stock insuficiente.');
const pending = (order) => {
    if (order.estado !== 'PENDIENTE') throw conflict('ORDER_STATE', 'El pedido ya no está pendiente.');
};
const paymentStrategies = new Map(methods.map((method) => [method, (approved) => ({
    method, state: approved ? 'APROBADO' : 'RECHAZADO',
})]));
const format = (order) => {
    const { observaciones, id_usuario, ...data } = order;
    const metadata = orderMetadata(observaciones);
    return { ...data, simulado: Boolean(metadata), ahorroProductos: metadata?.ahorro ?? null };
};

export function createOrderService(pool, commercialEnabled, options) {
    const repo = createOrderRepository(pool);

    function requireSimulation() {
        if (!options.enabled) throw new HttpError(503, 'CHECKOUT_DISABLED', 'El checkout simulado no está habilitado.');
    }
    async function calculate(db, user, input) {
        const cart = createPurchaseRepository(db, commercialEnabled);
        const saved = await cart.readCart(user);
        if (!saved.items.length) throw conflict('EMPTY_CART', 'El carrito está vacío.');
        const items = await cart.quote(saved.items);
        if (items.some((line) => line.motivo)) throw stockError();
        const totals = quoteTotals(items);
        if (Number(totals.subtotal) > 9999999999.99) {
            throw conflict('ORDER_AMOUNT_LIMIT', 'El importe excede el límite de un pedido.');
        }
        if (input.entrega === 'DELIVERY' && options.deliveryFee === undefined) {
            throw conflict('DELIVERY_UNAVAILABLE', 'Delivery simulado no configurado. Selecciona recojo.');
        }
        const fee = input.entrega === 'DELIVERY' ? options.deliveryFee : '0.00';
        const money = await createOrderRepository(db).amounts(totals.subtotal, fee, input.cupon ?? null);
        if (input.cupon && !money.codigo) throw conflict('INVALID_COUPON', 'El cupón no es aplicable al pedido.');
        if (Number(money.total) > 9999999999.99) throw conflict('ORDER_AMOUNT_LIMIT', 'El importe excede el límite de un pedido.');
        const fingerprint = digest([user,input.entrega,money,totals.ahorro,items.map(({ id,cantidad,precio }) => [id,cantidad,precio])]);
        return { ...money, items, ahorroProductos: totals.ahorro, huella: fingerprint, entrega: input.entrega };
    }
    async function full(repository, order, admin = false) {
        if (!order) throw notFound();
        const productos = await repository.details(order.id);
        const historial = await repository.history(order.id);
        const intentos = await repository.orderPayments(order.id);
        const notificaciones = await repository.notifications(order.id, order.id_usuario);
        const data = format(order);
        return { ...data, productos, historial, intentos, notificaciones,
            transiciones: data.simulado && options.enabled ? allowedTransitions(order.estado, order.entrega, admin) : [],
            permitePago: data.simulado && options.enabled && order.estado === 'PENDIENTE' && !admin };
    }
    async function transition(repository, order, state, actor, type, message) {
        await repository.setState(order.id,state);
        await repository.addHistory(order.id,order.estado,state,actor,message);
        await repository.notify(order.id,order.id_usuario,type,'Actualización de tu pedido',message);
    }

    return {
        async options() {
            const active = options.enabled ? await repo.activeMethods() : [];
            return { habilitado: Boolean(options.enabled), delivery: options.deliveryFee !== undefined,
                tarifaDelivery: options.enabled ? options.deliveryFee ?? null : null,
                metodos: methods.filter((method) => active.includes(method)) };
        },
        quote(user,input) {
            requireSimulation();
            return withTransaction(pool, (db) => calculate(db,user,input));
        },
        async recover(user, key) {
            const order = await repo.byCode('SIM-' + digest([user,key]));
            if (!order || order.id_usuario !== user || !orderMetadata(order.observaciones)) throw notFound();
            return { id: order.id };
        },
        create(user, input) {
            requireSimulation();
            return withTransaction(pool, async (db) => {
                await lockActiveAccount(db,user);
                const cart = createPurchaseRepository(db, commercialEnabled);
                const repository = createOrderRepository(db);
                await cart.lockCart(user);
                const code = 'SIM-' + digest([user,input.clave]);
                const fingerprint = digest(input);
                const previous = await repository.byCode(code);
                if (previous) {
                    if (orderMetadata(previous.observaciones)?.fingerprint !== fingerprint) {
                        throw conflict('ORDER_KEY_REUSED', 'Esa clave corresponde a otra solicitud.');
                    }
                    return full(repository, previous);
                }
                if (input.cupon && !await repository.lockCoupon(input.cupon)) throw changed();
                let quote;
                try {
                    quote = await calculate(db,user,input);
                } catch (error) {
                    if (['EMPTY_CART', 'INVALID_COUPON'].includes(error.code)) throw changed();
                    throw error;
                }
                if (input.huella !== quote.huella) throw changed();
                const id = await repository.create(user,code,input,quote,encodeOrder({
                    fingerprint, ahorro: quote.ahorroProductos,
                    carrito: Object.fromEntries(quote.items.map((line) => [line.id,line.cantidad])),
                }));
                await repository.saveDetails(id, quote.items.map((line) => ({
                    id: line.id, cantidad: line.cantidad, precio: line.precio,
                    nombre: line.producto.nombre, sku: line.producto.sku,
                })));
                await repository.addHistory(id,null,'PENDIENTE',user,'Pedido simulado creado');
                await repository.notify(id,user,'PEDIDO_CONFIRMADO','Pedido simulado registrado','Tu pedido está pendiente de pago simulado.');
                return full(repository, await repository.find(id,user));
            });
        },
        pay(user,id,input) {
            requireSimulation();
            return withTransaction(pool, async (db) => {
                await lockActiveAccount(db,user);
                const cart = createPurchaseRepository(db, commercialEnabled);
                const { id_carrito: cartId } = await cart.lockCart(user);
                const repository = createOrderRepository(db);
                const order = await repository.find(id,user,true);
                const metadata = orderMetadata(order?.observaciones);
                if (!metadata) throw notFound();
                const key = 'SIM-' + digest([id,input.clave]);
                const { method,state } = paymentStrategies.get(input.metodo)(input.aprobado);
                const existing = await repository.payment(key);
                if (existing) {
                    if (existing.metodo !== method || existing.estado !== state) {
                        throw conflict('PAYMENT_KEY_REUSED', 'Esa clave corresponde a otro intento de pago.');
                    }
                    return full(repository,order);
                }
                pending(order);
                if (!(await repository.activeMethods()).includes(method)) {
                    throw conflict('PAYMENT_METHOD_UNAVAILABLE','El método de pago simulado ya no está disponible.');
                }
                if (state === 'RECHAZADO') {
                    await repository.savePayment(id,method,state,order.total,key);
                    await repository.notify(id,user,'PAGO_RECHAZADO','Pago simulado rechazado','Puedes volver a intentar el pago simulado.');
                    return full(repository,order);
                }
                const lines = await repository.details(id);
                const inventory = createInventoryRepository(db);
                const products = await repository.lockProducts(lines.map((line) => line.id));
                if (!lines.length || products.length !== lines.length || products.some((product,index) =>
                    product.estado !== 'ACTIVO' || product.stock < lines[index].cantidad)) throw stockError();

                await repository.savePayment(id,method,state,order.total,key);
                for (const [index, product] of products.entries()) {
                    const next = product.stock - lines[index].cantidad;
                    await repository.sale(product,next,id,user);
                    await inventory.reconcileAlert(product.id,next,product.stock_minimo);
                }
                await transition(repository,order,'PAGADO',user,'PAGO_APROBADO','Pago simulado aprobado');
                const remaining = (await cart.readCart(user)).items.filter(({ id }) => metadata.carrito[id] > 0)
                    .map(({ id,cantidad }) => ({ id,cantidad: Math.max(0,cantidad-metadata.carrito[id]) }));
                await cart.removeItems(cartId,remaining.filter((line) => !line.cantidad).map((line) => line.id));
                await cart.putItems(cartId,remaining.filter((line) => line.cantidad));
                await cart.clampPendingOrders(user,remaining);
                return full(repository,await repository.find(id,user));
            });
        },
        change(actor,id,state,admin) {
            requireSimulation();
            return withTransaction(pool, async (db) => {
                if (!admin) await lockActiveAccount(db,actor);
                const repository = createOrderRepository(db);
                const order = await repository.find(id,admin ? null : actor,true);
                if (!orderMetadata(order?.observaciones)) throw notFound();
                if (!allowedTransitions(order.estado,order.entrega,admin).includes(state)) {
                    throw conflict('ORDER_STATE','La transición solicitada no está permitida.');
                }
                await transition(repository,order,state,actor,'ESTADO_PEDIDO',`Estado del pedido: ${state}`);
                return full(repository,await repository.find(id,null),admin);
            });
        },
        async detail(user,id,admin) {
            return withTransaction(pool, async (db) => {
                await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
                const repository = createOrderRepository(db);
                return full(repository,await repository.find(id,admin ? null : user),admin);
            });
        },
        async list(user,filter,payments) {
            const rows = await repo.list(user,filter,payments);
            const items = rows.slice(0,20).map((row) => ({
                ...row,
                permitePago: !payments && Boolean(options.enabled && row.simulado && row.estado === 'PENDIENTE'),
            }));
            return { items, pagina: filter.pagina, siguiente: rows.length > 20 };
        },
        async customerNotifications(user,{ pagina,leida }) {
            const rows=await repo.customerNotifications(user,leida,pagina);
            return { items:rows.slice(0,20),pagina,siguiente:rows.length>20 };
        },
    };
}
