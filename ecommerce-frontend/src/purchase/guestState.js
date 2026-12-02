export const guestCartKey="unishop.purchase.cart.v1";
export const guestFavoritesKey="unishop.purchase.favorites.v1";
export const cartLimit=60;
export const favoriteLimit=200;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validId=(id)=>Number.isInteger(id)&&id>0&&id<=2147483647;
export const emptyCart=()=>({version:1,clave:null,items:[],pendiente:false});

export function decodeGuestCart(raw) {
  try {
    const record=JSON.parse(raw);
    if (record?.version!==1||!uuid.test(record.clave??"")||!Array.isArray(record.items)||
        record.items.length>cartLimit || typeof record.pendiente!=="boolean") return emptyCart();
    const items=record.items.map(({id,cantidad})=>({id,cantidad}));
    if (new Set(items.map(({id})=>id)).size!==items.length ||
        items.some(({id,cantidad})=>!validId(id)||!Number.isInteger(cantidad)||cantidad<1||cantidad>99)) return emptyCart();
    return {version:1,clave:record.clave,pendiente:record.pendiente,items};
  } catch { return emptyCart(); }
}

export function decodeGuestFavorites(raw) {
  try {
    const record=JSON.parse(raw);
    if (record?.version!==1||!Array.isArray(record.ids)||record.ids.length>favoriteLimit) return [];
    return [...new Set(record.ids.filter(validId))];
  } catch { return []; }
}

export function newGuestCart(items) {
  return items.length ? {version:1,clave:globalThis.crypto.randomUUID(),items,pendiente:false} : emptyCart();
}

export function priceChanged(previous, next) {
  const prices=new Map(previous.map((line)=>[line.id,line]));
  return next.some(({id,precio,cantidad,motivo,solicitada})=>{
    const old=prices.get(id);
    return old && (old.precio!==precio ||
      (old.solicitada===solicitada && (old.cantidad!==cantidad||old.motivo!==motivo)));
  });
}
