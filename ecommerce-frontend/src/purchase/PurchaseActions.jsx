import StoreIcon from "../store/StoreIcon.jsx";
import { usePurchase } from "./purchaseContext.js";

export default function PurchaseActions({ product, quantity=1 }) {
  const purchase=usePurchase();
  const saved=purchase.favoriteIds.has(Number(product.id));
  return <div className="purchase-actions">
    <button type="button" className="store-button" disabled={product.stock<=0||purchase.busy||purchase.sessionLoading}
      aria-label={`Agregar ${product.nombre} al carrito`} onClick={()=>purchase.add(product.id,quantity)}>
      <StoreIcon name="cart" size={17} /><span>Agregar</span>
    </button>
    <button type="button" className="purchase-heart" aria-label={`Favorito: ${product.nombre}`} aria-pressed={saved}
      disabled={purchase.busy||purchase.sessionLoading} onClick={()=>purchase.toggleFavorite(product.id)}>
      <StoreIcon name="heart" size={20} />
    </button>
  </div>;
}

export function PurchaseNotice() {
  const {notice}=usePurchase();
  return notice?<p className={`store-shell purchase-notice${notice.error?" purchase-error":""}`}
    role={notice.error?"alert":"status"}>{notice.text}</p>:null;
}
