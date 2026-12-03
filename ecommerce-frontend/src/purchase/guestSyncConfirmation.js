const confirmedStates=new Set(["GUARDADO","AJUSTADO","EXCLUIDO"]);
const guestCartKey="unishop.purchase.cart.v1";

function unconfirmed() {
  return Object.assign(new Error("No se pudo confirmar el resultado de cada producto."),{
    code:"CART_SYNC_UNCONFIRMED",
  });
}

export function confirmGuestCartSync(batch,response) {
  const confirmation=response?.confirmacionSincronizacion;
  if (!batch?.clave || !Array.isArray(batch.items) || !batch.items.length ||
      confirmation?.clave!==batch.clave || typeof response.repetida!=="boolean" ||
      confirmation.repetida!==response.repetida ||
      !Array.isArray(confirmation.items) || confirmation.items.length!==batch.items.length) {
    throw unconfirmed();
  }
  const expected=new Map(batch.items.map(({id,cantidad})=>[id,cantidad]));
  const seen=new Set();
  for (const result of confirmation.items) {
    const requested=expected.get(result?.id);
    if (!Number.isInteger(result?.id) || requested===undefined || seen.has(result.id) ||
        !confirmedStates.has(result.resultado) || result.cantidadSolicitada!==requested ||
        !Number.isInteger(result.cantidadAplicada) || result.cantidadAplicada<0 ||
        result.cantidadAplicada>requested ||
        !(result.cantidadFinal===null || (Number.isInteger(result.cantidadFinal)&&result.cantidadFinal>=0))) {
      throw unconfirmed();
    }
    const hasReason=typeof result.motivo==="string"&&result.motivo.length>0;
    if ((result.resultado==="GUARDADO" && (result.cantidadAplicada!==requested || result.motivo!==null)) ||
        (result.resultado==="AJUSTADO" && (result.cantidadAplicada===0 || result.cantidadAplicada>=requested || !hasReason)) ||
        (result.resultado==="EXCLUIDO" && (result.cantidadAplicada!==0 || !hasReason))) {
      throw unconfirmed();
    }
    seen.add(result.id);
  }
  if (seen.size!==expected.size) throw unconfirmed();
  return confirmation.items;
}

export function confirmAndClearGuestCart(storage,batch,response) {
  const outcomes=confirmGuestCartSync(batch,response);
  try {
    const saved=JSON.parse(storage.getItem(guestCartKey)??"null");
    const sameBatch=saved?.clave===batch.clave;
    const localItems=Array.isArray(saved?.items)?saved.items.map(({id,cantidad})=>({id,cantidad})) : null;
    const sort=(items)=>JSON.stringify([...items].sort((a,b)=>a.id-b.id));
    const sameItems=localItems&&localItems.length===batch.items.length&&
      localItems.every(({id,cantidad})=>Number.isInteger(id)&&Number.isInteger(cantidad))&&
      sort(localItems)===sort(batch.items);
    if (!sameBatch || !sameItems) {
      const hasNewItems=Array.isArray(saved?.items)&&saved.items.length>0;
      return {outcomes,cleared:!hasNewItems,replaced:hasNewItems};
    }
    storage.setItem(guestCartKey,JSON.stringify({version:1,clave:null,items:[],pendiente:false}));
    return {outcomes,cleared:true,replaced:false};
  } catch {
    return {outcomes,cleared:false,replaced:false};
  }
}

export function guestSyncNotice({cleared,replaced,outcomes},repeated) {
  if (!cleared) return replaced
    ? "La selección anterior se confirmó; los productos añadidos después siguen guardados en este navegador."
    : "La combinación se confirmó, pero no se pudo limpiar el carrito local. Conservamos los productos para reintentar sin duplicarlos.";
  if (repeated) return "Esta selección ya se había sincronizado. Recuperamos la confirmación sin duplicar productos.";
  if (outcomes.some(({resultado})=>resultado!=="GUARDADO")) {
    return "La sincronización se confirmó con ajustes. Revisa las cantidades y los productos omitidos.";
  }
  return "Tu carrito de invitado se combinó con tu cuenta.";
}
