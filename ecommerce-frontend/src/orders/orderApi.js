import { apiRequest } from "../services/api/client.js";

export const methods = { STRIPE_SIMULADO: "Stripe", PAYPAL_SIMULADO: "PayPal", YAPE_SIMULADO: "Yape" };
export const states = {
  PENDIENTE: "Pendiente", PAGADO: "Pagado", APROBADO: "Aprobado", RECHAZADO: "Rechazado",
  PREPARANDO: "En preparación", ENVIADO: "Enviado", LISTO_PARA_RECOJO: "Listo para recojo",
  ENTREGADO: "Entregado", CANCELADO: "Cancelado",
};
export const deliveryName = (value) => value === "DELIVERY" ? "Delivery" : "Recojo en tienda";
const errors = {
  CHECKOUT_DISABLED: "La compra simulada aún no está habilitada.",
  EMPTY_CART: "Agrega productos al carrito antes de continuar.",
  QUOTE_CHANGED: "Cambió el importe o el carrito. Revisa una nueva cotización antes de confirmar.",
  ORDER_STOCK: "Algún producto ya no tiene stock suficiente. Revisa tu carrito.",
  INVALID_COUPON: "El cupón no es válido para esta compra.",
  DELIVERY_UNAVAILABLE: "Delivery simulado no está configurado. Puedes seleccionar recojo.",
  ORDER_NOT_FOUND: "No se encontró el pedido.",
  ORDER_STATE: "El estado cambió o la operación ya no está permitida. Actualiza el pedido.",
  INVALID_CHECKOUT_INPUT: "Revisa los datos de contacto, entrega o filtros.",
  ORDER_KEY_REUSED: "Este intento corresponde a otra solicitud. Revisa tus pedidos.",
  PAYMENT_METHOD_UNAVAILABLE: "El método de pago ya no está disponible. Actualiza la página.",
  PAYMENT_KEY_REUSED: "Este intento corresponde a otro resultado. Revisa los pagos del pedido.",
};
export const orderError = (error) => errors[error.code] ??
  (error.status === 401 ? "Vuelve a iniciar sesión." : error.status === 403
    ? "Tu cuenta no tiene acceso a esta operación." : "No se pudo completar la solicitud. Inténtalo nuevamente.");
export const getOrder = (user,path,signal,query) => apiRequest(path,{ user,signal,query });
export const sendOrder = (user,path,body,method = "POST") => apiRequest(path,{ user,body,method });

// Keep only a random key addressed by a hash. Contact details are never stored.
export async function retryKey(user, scope, body) {
  const bytes = new TextEncoder().encode(JSON.stringify([user.uid,scope,body]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  const slot = "unishop:sim:" + Array.from(hash,(byte) => byte.toString(16).padStart(2,"0")).join("");
  const key = sessionStorage.getItem(slot) || crypto.randomUUID();
  sessionStorage.setItem(slot,key);
  return { key, clear: () => sessionStorage.removeItem(slot) };
}
