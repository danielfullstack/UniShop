export function formatCartQuantity(value) {
  const quantity=Number(value);
  const count=Number.isFinite(quantity) ? Math.max(0,Math.trunc(quantity)) : 0;
  return `${count} ${count===1?"producto":"productos"}`;
}
