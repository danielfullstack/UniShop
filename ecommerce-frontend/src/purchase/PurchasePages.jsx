import { CartRecommendations } from "../recommendations/StoreRecommendations.jsx";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ProductPhoto, ProductPrice } from "../store/StoreProductCard.jsx";
import StoreBreadcrumb from "../store/StoreBreadcrumb.jsx";
import { formatPEN } from "../utils/formatPEN.js";
import { usePurchase } from "./purchaseContext.js";
import { formatCartQuantity } from "./formatCartQuantity.js";
import { cartCheckoutAction } from "./cartCheckoutAction.js";

const reasons={
  NO_PUBLICADO:"Producto no publicado o retirado",
  AGOTADO:"Agotado",
  CANTIDAD_LIMITADA:"Cantidad limitada por la disponibilidad",
};

function SectionState({ loading,error,refresh,empty,children }) {
  if (loading)return <p className="store-state" role="status">Cargando…</p>;
  if (error)return <div className="store-state"><p role="alert">{error}</p>
    <button type="button" className="store-button" onClick={refresh}>Reintentar</button></div>;
  return empty?<div className="purchase-empty"><p>{empty}</p><Link className="store-button" to="/catalogo">Continuar comprando</Link></div>:children;
}

function Quantity({ line, disabled, save }) {
  const max=Math.min(99,line.producto.stock);
  const [value,setValue]=useState(String(line.cantidad));
  const count=Number(value);
  const valid=/^[1-9]\d*$/.test(value)&&count<=max;
  return <form onSubmit={(event)=>{event.preventDefault();if(valid) save(count);}} className="purchase-quantity">
    <label>Cantidad <input type="number" min={1} max={max} step={1} inputMode="numeric" value={value}
      disabled={disabled} onChange={(event)=>setValue(event.target.value)} /></label>
    <button type="submit" className="purchase-secondary" disabled={disabled||!valid||
      (count===line.cantidad&&count===line.solicitada)}>Actualizar</button>
  </form>;
}

function LineProduct({ line,children }) {
  const product=line.producto;
  return <li className="purchase-item">
    {product ? <Link to={`/catalogo/${product.id}`} tabIndex={-1}>
      <ProductPhoto key={product.imagen} src={product.imagen} name={product.nombre} />
    </Link> : <div className="purchase-no-image" aria-hidden="true" />}
    <div className="purchase-item-main">
      <h2>{product?<Link to={`/catalogo/${product.id}`}>{product.nombre}</Link>:"Producto no disponible"}</h2>
      {product && <><p className="purchase-muted">{[product.marca,product.sku&&`SKU ${product.sku}`].filter(Boolean).join(" · ")}</p>
        <ProductPrice product={{precio:Number(line.precio),
          precioAnterior:line.promocion ? Number(line.precioBase) : null}} /></>}
      <span className={`store-stock ${line.cantidad>0?"is-available":""}`}>
        {reasons[line.motivo] ?? "Disponible"}
      </span>
    </div>
    <div className="purchase-item-actions">{children}</div>
  </li>;
}

function DraftSync({ purchase }) {
  const {pendingSync,pendingFavorites,retrySync,busy,authenticated}=purchase;
  if(!authenticated||(!pendingSync&&!pendingFavorites))return null;
  return <div className="purchase-pending">
    <p>{pendingSync ? "Tu carrito de invitado sigue guardado en este navegador." : "Hay favoritos de invitado pendientes de guardar."}</p>
    <button type="button" className="purchase-secondary" onClick={retrySync} disabled={busy}>Reintentar sincronización</button>
  </div>;
}

export function PurchaseCart() {
  const purchase=usePurchase();
  const {cart,cartLoading,errors,busy,refresh,authenticated,sessionLoading,adjustments,checkoutState,retryCheckout}=purchase;
  const checkout=cartCheckoutAction(authenticated,checkoutState);
  return <div className="store-shell store-listing purchase-page">
    <StoreBreadcrumb items={[{name:"Inicio",to:"/"},{name:"Carrito"}]} />
    <header className="purchase-heading"><div><h1>Carrito de compras</h1><p>{formatCartQuantity(cart.cantidad)} en el carrito</p></div>
      {cart.items.length>0 && <button type="button" className="purchase-secondary" disabled={busy}
        onClick={()=>{if(window.confirm("¿Vaciar el carrito?"))purchase.clear();}}>Vaciar carrito</button>}</header>
    <DraftSync purchase={purchase} />
    {adjustments.length>0 && <ul className="purchase-adjustments" aria-label="Ajustes de disponibilidad">
      {adjustments.map((item)=><li key={item.id}>Producto {item.id}: {reasons[item.motivo]}. Cantidad {item.solicitada} → {item.cantidad}.</li>)}
    </ul>}
    <SectionState loading={sessionLoading||cartLoading} error={errors.cart} refresh={refresh} empty={!cart.items.length&&"Tu carrito está vacío."}>
      <div className="purchase-layout">
        <ul className="purchase-list">{cart.items.map((line)=><LineProduct key={line.id} line={line}>
          {line.cantidad>0 && <Quantity key={`${line.id}:${line.solicitada}:${line.cantidad}`} line={line}
            disabled={busy} save={(count)=>purchase.setQuantity(line.id,count)} />}
          <strong>{formatPEN(line.subtotal)}</strong>
          <button type="button" className="purchase-secondary" disabled={busy}
            aria-label={`Eliminar ${line.producto?.nombre ?? `producto ${line.id}`} del carrito`}
            onClick={()=>purchase.remove(line.id)}>Eliminar</button>
        </LineProduct>)}</ul>
        <aside className="purchase-summary" aria-label="Resumen de compra">
          <h2>Resumen de compra</h2>
          <dl><div><dt>Subtotal</dt><dd>{formatPEN(cart.subtotal)}</dd></div>
            <div><dt>Ahorro</dt><dd>{formatPEN(cart.ahorro)}</dd></div></dl>
          {(checkout.type==="login"||checkout.type==="checkout") && <Link className="store-button purchase-checkout-button" to={checkout.to}
            state={checkout.type==="login"?{from:"/checkout"}:undefined}>{checkout.label}</Link>}
          {checkout.type==="disabled" && <p role="status">La compra no está habilitada en este entorno.</p>}
          {checkout.type==="loading" && authenticated && <p role="status">Comprobando disponibilidad de compra…</p>}
          {checkout.type==="error" && <div role="alert"><p>No pudimos comprobar la disponibilidad de compra.</p>
            <button type="button" className="purchase-secondary" onClick={retryCheckout}>Volver a comprobar</button></div>}
          <Link to="/catalogo">Continuar comprando</Link>
        </aside>
      </div>
    </SectionState>
    {!cartLoading && <CartRecommendations items={cart.items} />}
  </div>;
}

export function PurchaseFavorites() {
  const purchase=usePurchase();
  const {favorites,favoritesLoading,errors,busy,refresh,sessionLoading}=purchase;
  return <div className="store-shell store-listing purchase-page">
    <StoreBreadcrumb items={[{name:"Inicio",to:"/"},{name:"Favoritos"}]} />
    <header className="purchase-heading"><div><h1>Favoritos</h1><p>{formatCartQuantity(favorites.length)} {favorites.length===1?"guardado":"guardados"}</p></div></header>
    <DraftSync purchase={purchase} />
    <SectionState loading={sessionLoading||favoritesLoading} error={errors.favorites} refresh={refresh}
      empty={!favorites.length&&"Todavía no tienes productos favoritos."}>
      <ul className="purchase-list">{favorites.map((line)=><LineProduct key={line.id} line={line}>
        <button type="button" className="store-button" disabled={busy||line.cantidad<1}
          onClick={()=>purchase.add(line.id)}>Agregar al carrito</button>
        <button type="button" className="purchase-secondary" disabled={busy}
          aria-label={`Retirar ${line.producto?.nombre ?? `producto ${line.id}`} de favoritos`}
          onClick={()=>purchase.toggleFavorite(line.id)}>Retirar</button>
      </LineProduct>)}</ul>
    </SectionState>
  </div>;
}
