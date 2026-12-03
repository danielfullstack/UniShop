import assert from "node:assert/strict";
import test from "node:test";
import { checkoutStages,orderReference,orderStateTone,orderTimeline,paymentMethodStorageKey } from "../src/orders/orderPresentation.js";

test("las referencias comerciales son legibles, estables y conservan el identificador entero",()=>{
  assert.equal(orderReference(12),"Compra N.° 000012");
  assert.equal(orderReference("12"),"Compra N.° 000012");
  assert.equal(orderReference(1234567),"Compra N.° 1234567");
  assert.notEqual(orderReference(12),orderReference(13));
});

test("la línea de tiempo usa el flujo de entrega y recojo, sin fechas inventadas",()=>{
  const historial=[
    {estado:"PENDIENTE",fecha_cambio:"2026-12-01T10:00:00Z"},
    {estado:"PAGADO",fecha_cambio:"2026-12-01T10:05:00Z"},
    {estado:"PREPARANDO",fecha_cambio:"2026-12-01T12:00:00Z"},
  ];
  const delivery=orderTimeline({estado:"PREPARANDO",entrega:"DELIVERY",historial});
  assert.deepEqual(delivery.map(({state,phase})=>[state,phase]),[
    ["PENDIENTE","complete"],["PAGADO","complete"],["PREPARANDO","current"],
    ["ENVIADO","pending"],["ENTREGADO","pending"],
  ]);
  assert.equal(delivery.at(-1).fecha_cambio,undefined);
  const pickup=orderTimeline({estado:"PAGADO",entrega:"RECOJO_EN_TIENDA",historial});
  assert.ok(pickup.some(({state,phase})=>state==="LISTO_PARA_RECOJO"&&phase==="pending"));
  assert.ok(!pickup.some(({state})=>state==="ENVIADO"));
});

test("la selección temporal del medio de pago se separa por usuario y pedido",()=>{
  assert.equal(paymentMethodStorageKey("uid-a",12),"unishop:payment-method:uid-a:12");
  assert.notEqual(paymentMethodStorageKey("uid-a",12),paymentMethodStorageKey("uid-b",12));
  assert.notEqual(paymentMethodStorageKey("uid-a",12),paymentMethodStorageKey("uid-a",13));
});

test("la presentación conserva las cinco etapas y los tonos de estados reales",()=>{
  assert.deepEqual(checkoutStages,["Datos del cliente","Método de entrega","Resumen y cupón","Pago simulado","Confirmación"]);
  assert.equal(orderStateTone("LISTO_PARA_RECOJO"),"ready");
  assert.equal(orderStateTone("CANCELADO"),"danger");
  assert.equal(orderStateTone("ENTREGADO"),"success");
});
