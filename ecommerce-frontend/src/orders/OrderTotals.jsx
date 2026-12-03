import { formatPEN } from "../utils/formatPEN.js";

export function OrderTotals({ value }) {
  return <dl>
    <div><dt>Subtotal con precios vigentes</dt><dd>{formatPEN(value.subtotal)}</dd></div>
    {Number(value.ahorroProductos) > 0 && <div><dt>Ahorro en productos</dt><dd>{formatPEN(value.ahorroProductos)}</dd></div>}
    <div><dt>Descuento por cupón</dt><dd>{formatPEN(value.descuento)}</dd></div>
    <div><dt>Envío</dt><dd>{formatPEN(value.costo_envio)}</dd></div>
    <div><dt>Total</dt><dd>{formatPEN(value.total)}</dd></div>
  </dl>;
}
