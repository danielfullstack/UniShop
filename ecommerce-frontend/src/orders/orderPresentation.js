export function orderReference(id) {
  const value=String(id??"");
  if(!/^[1-9]\d*$/.test(value))return "Pedido";
  return `Compra N.° ${value.padStart(6,"0")}`;
}

export function orderStateTone(value) {
  return ({
    PENDIENTE:"pending",RECHAZADO:"danger",CANCELADO:"danger",
    PAGADO:"success",APROBADO:"success",ENTREGADO:"success",
    PREPARANDO:"working",ENVIADO:"transit",LISTO_PARA_RECOJO:"ready",
  })[value]??"neutral";
}

export const checkoutStages=[
  "Datos del cliente","Método de entrega","Resumen y cupón","Pago simulado","Confirmación",
];

export const paymentMethodStorageKey=(uid,id)=>`unishop:payment-method:${uid}:${id}`;

export function orderTimeline(order) {
  const route=order.entrega==="DELIVERY"
    ?["PENDIENTE","PAGADO","PREPARANDO","ENVIADO","ENTREGADO"]
    :["PENDIENTE","PAGADO","PREPARANDO","LISTO_PARA_RECOJO","ENTREGADO"];
  const history=order.historial??[];
  if(order.estado==="CANCELADO") {
    return history.map((event,index)=>({
      ...event,phase:index===history.length-1?"current":"complete",
    }));
  }
  const currentIndex=route.indexOf(order.estado);
  return route.flatMap((state,index)=>{
    const event=[...history].reverse().find((entry)=>entry.estado===state);
    if(state===order.estado)return [{state,phase:"current",...(event??{})}];
    if(event)return [{state,phase:"complete",...event}];
    return currentIndex>=0&&index>currentIndex?[{state,phase:"pending"}]:[];
  });
}
