import assert from "node:assert/strict";
import test from "node:test";
import { decodeGuestCart, decodeGuestFavorites, emptyCart, newGuestCart, priceChanged } from "../src/purchase/guestState.js";
import { createPurchaseApi } from "../src/purchase/purchaseApi.js";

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

test("señala variaciones de precio y de stock sin confundir cambios voluntarios en cantidad",()=>{
  const base={id:25,cantidad:1,solicitada:1,precio:"25.00",motivo:null};
  assert(priceChanged([base],[{...base,precio:"19.00"}]));
  assert(priceChanged([base],[{...base,cantidad:0,motivo:"AGOTADO"}]));
  assert(!priceChanged([base],[{...base,cantidad:2,solicitada:2}]));
});
