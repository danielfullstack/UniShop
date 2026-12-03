import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AuthContext } from "../context/AuthContext";
import { PurchaseContext } from "./purchaseContext.js";
import { createPurchaseApi, purchaseError } from "./purchaseApi.js";
import { confirmAndClearGuestCart, guestSyncNotice } from "./guestSyncConfirmation.js";
import { cartLimit, decodeGuestCart, decodeGuestFavorites, emptyCart, favoriteLimit,
  guestCartKey, guestFavoritesKey, newGuestCart, priceChanged } from "./guestState.js";

const empty=Object.freeze({items:[],version:"0",cantidad:0,subtotal:"0.00",ahorro:"0.00"});
const read=(key,decode,fallback)=>{
  try {return decode(localStorage.getItem(key));} catch {return fallback;}
};
const save=(key,value)=>{
  try {localStorage.setItem(key,JSON.stringify(value));return true;} catch {return false;}
};
const guestLock=(work)=>navigator.locks?.request
  ? navigator.locks.request(guestCartKey,work) : work();

function PurchaseSession({ auth, children }) {
  const api=useMemo(()=>createPurchaseApi(auth.apiUser),[auth.apiUser]);
  const uid=auth.apiUser?.uid;
  const verified=Boolean(uid);
  const [guest,setGuest]=useState(()=>read(guestCartKey,decodeGuestCart,emptyCart()));
  const [guestFav,setGuestFav]=useState(()=>read(guestFavoritesKey,decodeGuestFavorites,[]));
  const [cart,setCart]=useState(empty);
  const [favorites,setFavorites]=useState([]);
  const [cartLoading,setCartLoading]=useState(verified || Boolean(guest.items.length));
  const [favoritesLoading,setFavoritesLoading]=useState(verified || Boolean(guestFav.length));
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState(null);
  const [errors,setErrors]=useState({});
  const [adjustments,setAdjustments]=useState([]);
  const [pendingSync,setPendingSync]=useState(false);
  const [pendingFavorites,setPendingFavorites]=useState(false);
  const [checkoutState,setCheckoutState]=useState("loading");
  const controller=useRef(null);
  const working=useRef(false);
  const generation=useRef(0);
  const cartRef=useRef(empty);
  const favoriteRef=useRef([]);
  const local=useRef({cart:guest,favorites:guestFav});
  const updateCart=useCallback((result, compare=true)=>{
    if (compare && cartRef.current.items.length && priceChanged(cartRef.current.items,result.items)) {
      setNotice({text:"Actualizamos el carrito porque cambió el precio o la disponibilidad."});
    }
    cartRef.current=result;setCart(result);
  },[]);
  const updateFavorites=useCallback((items)=>{favoriteRef.current=items;setFavorites(items);},[]);

  const load=useCallback(async (signal, initial=false)=>{
    if (auth.loading || signal.aborted || working.current) return;
    const ticket=++generation.current;
    const current=()=>!signal.aborted && generation.current===ticket;
    const bag=verified ? undefined : read(guestCartKey,decodeGuestCart,local.current.cart);
    const fav=verified ? undefined : read(guestFavoritesKey,decodeGuestFavorites,local.current.favorites);
    if (!verified) {
      local.current={cart:bag,favorites:fav};setGuest(bag);setGuestFav(fav);
    }
    if (initial) {setErrors({});setCartLoading(true);setFavoritesLoading(true);}
    await Promise.allSettled([
      (verified ? api.cart(signal) : api.quote(bag.items,signal)).then((result)=>{
        if (!current())return;
        updateCart(result);
        setErrors((old)=>({...old,cart:null}));
      }).catch((error)=>{if(current())setErrors((old)=>({...old,cart:purchaseError(error)}));})
        .finally(()=>{if(current())setCartLoading(false);}),
      (verified ? api.favorites(signal) : api.quote(fav.map((id)=>({id,cantidad:1})),signal)).then(({items})=>{
        if (!current())return;
        updateFavorites(items);
        setErrors((old)=>({...old,favorites:null}));
      }).catch((error)=>{if(current())setErrors((old)=>({...old,favorites:purchaseError(error)}));})
        .finally(()=>{if(current())setFavoritesLoading(false);}),
    ]);
  },[api,auth.loading,verified,updateCart,updateFavorites]);

  const sync=useCallback(async (signal)=>{
    if (!verified || signal.aborted || working.current) return;
    // Congela la combinación y conserva su UUID hasta recibir una confirmación.
    const batch=await guestLock(()=>{
      if (signal.aborted) return null;
      const record=read(guestCartKey,decodeGuestCart,emptyCart());
      if (!record.items.length) return null;
      const pending={...record,pendiente:true};
      return save(guestCartKey,pending) ? pending : null;
    });
    const remembered=read(guestFavoritesKey,decodeGuestFavorites,[]);
    if (signal.aborted) return;
    const localCartExists=Boolean(read(guestCartKey,decodeGuestCart,emptyCart()).items.length);
    setPendingSync(Boolean(batch)||localCartExists);
    if (!batch && localCartExists) {
      setNotice({error:true,text:"Habilita el almacenamiento del navegador para combinar el carrito de forma segura."});
    }
    setPendingFavorites(Boolean(remembered.length));
    working.current=true;generation.current++;setBusy(true);
    try {
      if (batch) {
        try {
          const data=await api.sync(batch.clave,batch.items,signal);
          if (signal.aborted)return;
          const localResult=await guestLock(()=>signal.aborted
            ? {outcomes:[],cleared:false,replaced:false}
            : confirmAndClearGuestCart(localStorage,batch,data));
          if (signal.aborted)return;
          updateCart(data);
          setPendingSync(!localResult.cleared);
          setAdjustments(data.ajustes??[]);
          setNotice({text:guestSyncNotice(localResult,data.repetida)});
        } catch(error) {
          if (!signal.aborted && error.code==="CART_SYNC_DISABLED") {
            await guestLock(()=>{
              const saved=read(guestCartKey,decodeGuestCart,emptyCart());
              if (!signal.aborted && saved.clave===batch.clave)save(guestCartKey,{...saved,pendiente:false});
            });
          }
          if(!signal.aborted)setNotice({error:true,text:purchaseError(error)});
        }
      }
      if (remembered.length && !signal.aborted) {
        try {
          const result=await api.syncFavorites(remembered,signal);
          if (signal.aborted)return;
          const rest=read(guestFavoritesKey,decodeGuestFavorites,[]).filter((id)=>!remembered.includes(id));
          const saved=save(guestFavoritesKey,{version:1,ids:rest});
          setPendingFavorites(!saved||Boolean(rest.length));
          updateFavorites(result.items);
          if (result.omitidos?.length) setNotice({text:"Se omitieron favoritos que ya no están publicados."});
        } catch(error) {
          if(!signal.aborted)setNotice((old)=>old??{error:true,text:purchaseError(error)});
        }
      }
    } finally {
      working.current=false;
      if (!signal.aborted) {setBusy(false);await load(signal);}
    }
  },[api,verified,load,updateCart,updateFavorites]);

  const refreshCheckout=useCallback(async(signal)=>{
    if(!verified){setCheckoutState("disabled");return;}
    setCheckoutState("loading");
    try {
      const options=await api.checkoutOptions(signal);
      if(!signal.aborted)setCheckoutState(options.habilitado?"enabled":"disabled");
    } catch {
      if(!signal.aborted)setCheckoutState("error");
    }
  },[api,verified]);

  useEffect(()=>{
    if (auth.loading) return;
    setCheckoutState(verified?"loading":"disabled");
    const current=new AbortController();
    controller.current=current;
    const bootstrap=async ()=>{
      await load(current.signal,true);
      if (!current.signal.aborted && verified) await sync(current.signal);
    };
    void bootstrap();
    void refreshCheckout(current.signal);
    const refresh=()=>{if(document.visibilityState!=="hidden")void load(current.signal);};
    const storage=(event)=>{
      if (!verified && [guestCartKey,guestFavoritesKey].includes(event.key)) refresh();
    };
    window.addEventListener("focus",refresh);
    window.addEventListener("storage",storage);
    document.addEventListener("visibilitychange",refresh);
    const timer=setInterval(refresh,45000);
    return ()=>{
      current.abort();
      clearInterval(timer);
      window.removeEventListener("focus",refresh);
      window.removeEventListener("storage",storage);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[load,sync,auth.loading,verified,refreshCheckout]);

  const run=async (operation)=>{
    const signal=controller.current?.signal;
    if (!signal || signal.aborted || working.current || auth.loading)return;
    working.current=true;generation.current++;setBusy(true);setNotice(null);
    try {
      const message=await operation(signal);
      if (!signal.aborted && message)setNotice({text:message});
    } catch(error) {
      if (!signal.aborted)setNotice({error:true,text:error.userMessage??purchaseError(error)});
    } finally {
      working.current=false;
      if (!signal.aborted) {setBusy(false);void load(signal);}
    }
  };

  const mutateGuest=(kind,id,quantity,signal)=>guestLock(async ()=>{
    const current=read(guestCartKey,decodeGuestCart,local.current.cart);
    if (current.pendiente) throw {userMessage:"El carrito de invitado está esperando confirmación. Vuelve a iniciar sesión para reintentar la combinación."};
    const old=current.items.find((item)=>item.id===id);
    let next=current.items.filter((item)=>item.id!==id);
    let adjusted=null;
    if (kind==="clear") next=[];
    if (kind==="add"||kind==="set"){
      if (!old && current.items.length>=cartLimit) throw {userMessage:"El carrito admite hasta 60 productos distintos."};
      const solicitada=quantity+(kind==="add" ? old?.cantidad??0 : 0);
      const {items:[quote]}=await api.quote([{id,cantidad:Math.min(99,solicitada)}],signal);
      if (signal.aborted)return;
      if (!quote.cantidad) throw {code:quote.motivo};
      next=[...next,{id,cantidad:quote.cantidad}];
      if (quote.cantidad<solicitada)adjusted={...quote,solicitada,motivo:"CANTIDAD_LIMITADA"};
    }
    if (signal.aborted)return;
    const updated=newGuestCart(next);
    if (!save(guestCartKey,updated)) throw {userMessage:"No se pudo guardar el carrito en este navegador."};
    local.current.cart=updated;setGuest(updated);
    if (adjusted)setAdjustments([adjusted]);
    else setAdjustments([]);
  });

  const update=(kind,id,quantity)=>run(async (signal)=>{
    const key=Number(id);
    if (!verified) {
      await mutateGuest(kind,key,quantity,signal);
    } else {
      const data=kind==="add" ? await api.add(key,quantity,signal)
        : kind==="set" ? await api.update(key,quantity,cartRef.current.version,signal)
        : kind==="remove" ? await api.remove(key,cartRef.current.version,signal)
        : await api.clear(cartRef.current.version,signal);
      if (signal.aborted)return;
      updateCart(data,false);setAdjustments(data.ajustes??[]);
    }
    if (kind==="add")return "Producto añadido al carrito.";
  });
  const toggleFavorite=(id)=>run(async(signal)=>{
    const key=Number(id);
    if (verified) {
      const present=!favoriteRef.current.some((item)=>item.id===key);
      const result=await api.favorite(key,present,signal);
      if (signal.aborted)return;
      updateFavorites(result.items);
      if (result.omitidos?.length)throw {code:"NO_PUBLICADO"};
      return present?"Producto guardado en favoritos.":"Producto retirado de favoritos.";
    }
    const old=read(guestFavoritesKey,decodeGuestFavorites,local.current.favorites);
    const present=!old.includes(key);
    if (present && old.length>=favoriteLimit)throw {code:"FAVORITES_LIMIT"};
    const next=present?[...old,key]:old.filter((item)=>item!==key);
    if (!save(guestFavoritesKey,{version:1,ids:next}))throw {userMessage:"No se pudieron guardar los favoritos en este navegador."};
    local.current.favorites=next;setGuestFav(next);
    return present?"Producto guardado en favoritos.":"Producto retirado de favoritos.";
  });

  const refresh=()=>{if(controller.current)void load(controller.current.signal,true);};
  const retryCheckout=()=>{if(controller.current)void refreshCheckout(controller.current.signal);};
  const retrySync=()=>{if(controller.current)void sync(controller.current.signal);};
  const value={
    authenticated:verified,sessionLoading:auth.loading,cart,favorites,cartLoading,favoritesLoading,busy,checkoutState,
    cartCount:verified ? cart.cantidad : guest.items.reduce((n,row)=>n+row.cantidad,0),
    favoriteCount:verified ? favorites.length : guestFav.length,
    favoriteIds:new Set(verified ? favorites.map((item)=>item.id) : guestFav),
    notice,errors,adjustments,pendingSync,pendingFavorites,refresh,retrySync,retryCheckout,
    add:(id,count=1)=>update("add",id,count),setQuantity:(id,count)=>update("set",id,count),
    remove:(id)=>update("remove",id),clear:()=>update("clear"),toggleFavorite,
  };
  return <PurchaseContext.Provider value={value}>{children}</PurchaseContext.Provider>;
}

export function PurchaseProvider({ children }) {
  const auth=useContext(AuthContext);
  return <PurchaseSession key={auth.apiUser?.uid ?? "guest"} auth={auth}>{children}</PurchaseSession>;
}
