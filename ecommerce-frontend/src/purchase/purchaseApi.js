import { apiAssetUrl, apiRequest } from "../services/api/client.js";

const withPhoto=(line)=>{
  const product=line.producto;
  if (!product?.imagen || !/^\/productos\/\d+\/imagenes\/\d+\/archivo$/.test(product.imagen)) return line;
  return {...line,producto:{...product,imagen:apiAssetUrl(product.imagen)}};
};
const adapt=(data)=>({...data,items:data.items.map(withPhoto)});

export function createPurchaseApi(user, request=apiRequest) {
  const send=(path,options)=>request(path,{user,...options}).then(adapt);
  return {
    checkoutOptions:(signal)=>request("/checkout",{user,signal}),
    cart:(signal)=>send("/carrito",{signal}),
    quote:(items,signal)=>items.length ? send("/carrito/cotizar",{user:null,method:"POST",body:{items},signal})
      : Promise.resolve({items:[],cantidad:0,subtotal:"0.00",ahorro:"0.00"}),
    add:(id,cantidad,signal)=>send(`/carrito/items/${id}`,{method:"POST",body:{cantidad},signal}),
    update:(id,cantidad,ifMatch,signal)=>send(`/carrito/items/${id}`,{method:"PUT",body:{cantidad},ifMatch,signal}),
    remove:(id,ifMatch,signal)=>send(`/carrito/items/${id}`,{method:"DELETE",ifMatch,signal}),
    clear:(ifMatch,signal)=>send("/carrito",{method:"DELETE",ifMatch,signal}),
    sync:(clave,items,signal)=>send("/carrito/sincronizar",{method:"POST",body:{clave,items},signal}),
    favorites:(signal)=>send("/favoritos",{signal}),
    favorite:(id,present,signal)=>send(`/favoritos/${id}`,{method:present?"PUT":"DELETE",signal}),
    syncFavorites:(ids,signal)=>send("/favoritos/sincronizar",{method:"POST",body:{ids},signal}),
  };
}

const messages={
  CART_SYNC_DISABLED:"La combinación está pendiente de habilitación. Conservamos tu carrito de invitado.",
  CART_CHANGED:"El carrito cambió en otra sesión. Se actualizó la información. Revisa antes de repetir.",
  AGOTADO:"Este producto está agotado.",
  NO_PUBLICADO:"Este producto ya no está disponible.",
  CART_LIMIT:"El carrito admite hasta 60 productos distintos.",
  FAVORITES_LIMIT:"Puedes guardar hasta 200 favoritos.",
  SYNC_RECEIPTS_LIMIT:"No se pudo combinar el carrito. Conservamos tu selección de invitado.",
  SYNC_KEY_REUSED:"La combinación está en conflicto. Conservamos tu selección de invitado.",
  CART_SYNC_UNCONFIRMED:"No pudimos verificar qué productos se guardaron. Conservamos tu carrito de invitado.",
};

export function purchaseError(error) {
  return messages[error?.code] ?? (error?.status===401
    ? "Vuelve a iniciar sesión para acceder a tu carrito." : "No pudimos completar la operación. Inténtalo de nuevo.");
}
