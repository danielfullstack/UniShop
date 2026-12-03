import assert from "node:assert/strict";
import test from "node:test";
import { orderStatusSeries, paymentSeries } from "../src/admin/dashboardSeries.js";

test("la dona incluye los siete estados aun cuando no hay pedidos", () => {
  const empty = orderStatusSeries([]);
  assert.equal(empty.segments.length,7);
  assert.equal(empty.total,0);
  assert.ok(empty.segments.every((segment) => segment.percent === 0));
  const { total,segments } = orderStatusSeries([{estado:"LISTO_PARA_RECOJO",pedidos:"1"},{estado:"ENTREGADO",pedidos:"3"}]);
  assert.equal(total,4);
  assert.equal(segments.find((segment)=>segment.id==="LISTO_PARA_RECOJO").percent,25);
  assert.equal(segments.find((segment)=>segment.id==="ENTREGADO").start,25);
});

test("los métodos sin pagos se muestran en cero y la simulación conserva su importe", () => {
  const series = paymentSeries([
    { metodo:"STRIPE_SIMULADO",aprobado:"12.49",simulado:"12.49" },
    { metodo:"STRIPE",aprobado:"10.02",simulado:"0.00" },
  ]);
  assert.deepEqual(series,[
    { name:"Stripe",value:22.51,simulated:12.49 },
    { name:"PayPal",value:0,simulated:0 },
    { name:"Yape",value:0,simulated:0 },
  ]);
});
