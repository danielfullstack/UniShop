export const orderStatuses = [
  ["PENDIENTE","Pendiente","#b45309"],
  ["PAGADO","Pagado","#2563eb"],
  ["PREPARANDO","Preparando","#7c3aed"],
  ["ENVIADO","Enviado","#087c9c"],
  ["LISTO_PARA_RECOJO","Listo para recojo","#0f766e"],
  ["ENTREGADO","Entregado","#16a34a"],
  ["CANCELADO","Cancelado","#dc2626"],
];

export function orderStatusSeries(rows) {
  const counts = new Map(rows.map(({ estado,pedidos }) => [estado,Number(pedidos)]));
  const total = orderStatuses.reduce((sum,[id]) => sum+(counts.get(id) ?? 0),0);
  let start = 0;
  const segments = orderStatuses.map(([id,name,color]) => {
    const value = counts.get(id) ?? 0;
    const percent = total ? value/total*100 : 0;
    const segment = { id,name,color,value,percent,start };
    start += percent;
    return segment;
  });
  return { total,segments };
}

const gateways = [["STRIPE","Stripe"],["PAYPAL","PayPal"],["YAPE","Yape"]];
export function paymentSeries(rows) {
  const labels = new Map(gateways);
  const data = new Map(gateways.map(([key,name]) => [key,{ name,value:0,simulated:0 }]));
  for (const row of rows) {
    const key = row.metodo.replace(/_SIMULADO$/,"");
    const bucket = data.get(key) ?? { name:labels.get(key) ?? key.replaceAll("_"," "),value:0,simulated:0 };
    // Amounts are returned as NUMERIC strings. Sum minor units before rendering.
    bucket.value += Math.round(Number(row.aprobado)*100);
    bucket.simulated += Math.round(Number(row.simulado)*100);
    data.set(key,bucket);
  }
  return [...data.values()].map(({name,value,simulated}) => ({name,value:value/100,simulated:simulated/100}));
}
