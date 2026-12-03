import assert from "node:assert/strict";
import test from "node:test";
import { decodeGuestCart, decodeGuestFavorites, emptyCart, newGuestCart, priceChanged } from "../src/purchase/guestState.js";
import { createPurchaseApi } from "../src/purchase/purchaseApi.js";
import { formatCartQuantity } from "../src/purchase/formatCartQuantity.js";
import { cartCheckoutAction } from "../src/purchase/cartCheckoutAction.js";
import { confirmAndClearGuestCart,guestSyncNotice } from "../src/purchase/guestSyncConfirmation.js";

test("invitado conserva sólo IDs y cantidades y valida el esquema al recargar",()=>{
  const original=newGuestCart([{id:25,cantidad:2}]);
  const serialized=JSON.stringify({...original,pendiente:true,items:[{id:25,cantidad:2,precio:1}],token:"descartar"});
  assert.deepEqual(decodeGuestCart(serialized),{...original,pendiente:true});
  for(const items of [[{id:"firestore-old",cantidad:2}],[{id:25,cantidad:0}],
    [{id:25,cantidad:2},{id:25,cantidad:1}]]) {
    assert.deepEqual(decodeGuestCart(JSON.stringify({...original,items})),emptyCart());
  }
  assert.deepEqual(decodeGuestFavorites(JSON.stringify({version:1,ids:[25,25,"firestore-old",6]})),[25,6]);
});

test("API de compra separa la cotización pública y las mutaciones versionadas",async()=>{
  const requests=[];
  const user={uid:"synthetic"};
  const api=createPurchaseApi(user,async(path,options)=>{requests.push({path,...options});return {items:[]};});
  await api.quote([{id:25,cantidad:1}]);
  await api.update(25,2,"123");
  await api.favorite(25,false);
  assert.equal(requests[0].user,null);
  assert.equal(requests[1].user,user);
  assert.equal(requests[1].method,"PUT");
  assert.equal(requests[1].ifMatch,"123");
  assert.equal(requests[2].method,"DELETE");
});

test("el carrito consulta el estado del checkout con la sesión del cliente",async()=>{
  const requests=[];
  const user={uid:"cliente"};
  const api=createPurchaseApi(user,async(path,options)=>{requests.push({path,...options});return {habilitado:true};});
  assert.deepEqual(await api.checkoutOptions(),{habilitado:true});
  assert.equal(requests[0].path,"/checkout");
  assert.equal(requests[0].user,user);
});

test("las cantidades del carrito concuerdan en singular y plural",()=>{
  assert.equal(formatCartQuantity(1),"1 producto");
  assert.equal(formatCartQuantity(0),"0 productos");
  assert.equal(formatCartQuantity(4),"4 productos");
});

test("el CTA del carrito distingue visitantes y checkout habilitado",()=>{
  assert.deepEqual(cartCheckoutAction(false,"disabled"),{
    type:"login",label:"Inicia sesión para continuar con tu compra",to:"/login",
  });
  assert.deepEqual(cartCheckoutAction(true,"enabled"),{
    type:"checkout",label:"Continuar a compra",to:"/checkout",
  });
  assert.equal(cartCheckoutAction(true,"disabled").type,"disabled");
});

test("señala variaciones de precio y de stock sin confundir cambios voluntarios en cantidad",()=>{
  const base={id:25,cantidad:1,solicitada:1,precio:"25.00",motivo:null};
  assert(priceChanged([base],[{...base,precio:"19.00"}]));
  assert(priceChanged([base],[{...base,cantidad:0,motivo:"AGOTADO"}]));
  assert(!priceChanged([base],[{...base,cantidad:2,solicitada:2}]));
});

test("solo limpia el carrito invitado después de confirmar persistencia o exclusión por producto",()=>{
  const batch={clave:"batch-a",items:[{id:10,cantidad:2},{id:20,cantidad:1}]};
  const confirmation={repetida:false,confirmacionSincronizacion:{clave:batch.clave,repetida:false,items:[
    {id:10,resultado:"GUARDADO",cantidadSolicitada:2,cantidadAplicada:2,cantidadFinal:2,motivo:null},
    {id:20,resultado:"EXCLUIDO",cantidadSolicitada:1,cantidadAplicada:0,cantidadFinal:0,motivo:"AGOTADO"},
  ]},repetida:false};
  const values=new Map([["unishop.purchase.cart.v1",JSON.stringify({...batch,version:1,pendiente:true})]]);
  const storage={getItem:(key)=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};

  const result=confirmAndClearGuestCart(storage,batch,confirmation);
  assert.deepEqual(result.outcomes.map(({resultado})=>resultado),["GUARDADO","EXCLUIDO"]);
  assert.equal(result.cleared,true);
  assert.deepEqual(JSON.parse(values.get("unishop.purchase.cart.v1")).items,[]);
  assert.match(guestSyncNotice(result,false),/con ajustes/);
  assert.match(guestSyncNotice({...result,outcomes:[{resultado:"GUARDADO"}]},false),/combinó/);
  assert.match(guestSyncNotice(result,true),/ya se había sincronizado/);
  assert.doesNotMatch(guestSyncNotice({...result,cleared:false,replaced:false},false),/se combinó con tu cuenta/);
  assert.match(guestSyncNotice({...result,outcomes:[{resultado:"EXCLUIDO"}]},false),/con ajustes/);
});

test("conserva productos locales ante confirmación incompleta, cambios concurrentes o fallo de almacenamiento",()=>{
  const batch={clave:"batch-b",items:[{id:10,cantidad:2}]};
  const full={repetida:false,confirmacionSincronizacion:{clave:batch.clave,repetida:false,items:[
    {id:10,resultado:"GUARDADO",cantidadSolicitada:2,cantidadAplicada:2,cantidadFinal:2,motivo:null},
  ]},repetida:false};
  const values=new Map([["unishop.purchase.cart.v1",JSON.stringify({...batch,version:1,pendiente:true})]]);
  const storage={getItem:(key)=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  assert.throws(()=>confirmAndClearGuestCart(storage,batch,{items:[]}),{code:"CART_SYNC_UNCONFIRMED"});
  assert.deepEqual(JSON.parse(values.get("unishop.purchase.cart.v1")).items,batch.items);

  values.set("unishop.purchase.cart.v1",JSON.stringify({version:1,clave:"batch-c",pendiente:false,items:[{id:30,cantidad:1}]}));
  const changed=confirmAndClearGuestCart(storage,batch,full);
  assert.equal(changed.cleared,false);
  assert.equal(changed.replaced,true);
  assert.deepEqual(JSON.parse(values.get("unishop.purchase.cart.v1")).items,[{id:30,cantidad:1}]);

  const unavailable={getItem:()=>JSON.stringify({...batch,version:1,pendiente:true}),setItem:()=>{throw new Error("quota");}};
  assert.equal(confirmAndClearGuestCart(unavailable,batch,full).cleared,false);
});
