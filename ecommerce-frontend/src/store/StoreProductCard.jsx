import { useState } from "react";
import { Link } from "react-router-dom";
import { formatPEN } from "../utils/formatPEN.js";
import PurchaseActions from "../purchase/PurchaseActions.jsx";
import StoreIcon from "./StoreIcon.jsx";
import { priceDisplay } from "./storeData.js";

export function ProductPhoto({ src, name, eager = false, priority = false }) {
  const [failed, setFailed] = useState(false);
  return <div className="store-product-photo">
    {src && !failed ? <img src={src} alt={name} width="240" height="180" decoding="async"
      loading={eager ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} referrerPolicy="no-referrer" onError={() => setFailed(true)} /> :
      <span className="store-photo-placeholder"><StoreIcon name="box" size={32} /><span>Sin imagen</span></span>}
  </div>;
}

export function ProductPrice({ product }) {
  const display = priceDisplay(product.precio, product.precioAnterior);
  if (!display) return null;
  return <div className="store-prices">
    <strong>{formatPEN(display.price)}</strong>
    {display.previous && <del aria-label={`Precio anterior ${formatPEN(display.previous)}`}>{formatPEN(display.previous)}</del>}
    {display.percent > 0 && <span className="store-discount" aria-label={`${display.percent}% de descuento`}>−{display.percent}%</span>}
  </div>;
}

export default function StoreProductCard({ product }) {
  const target = `/catalogo/${product.id}`;
  return <article className="store-product-card">
    <Link to={target} aria-label={`Ver ${product.nombre}`} tabIndex={-1}>
      <ProductPhoto key={product.imagen} src={product.imagen} name={product.nombre} />
    </Link>
    <div className="store-product-copy">
      {product.marca?.trim() && <span className="store-product-brand">{product.marca.trim()}</span>}
      <h3>{product.nombre}</h3>
      <ProductPrice product={product} />
      <span className={`store-stock ${product.stock > 0 ? "is-available" : ""}`}>
        {product.stock > 0 ? "Disponible" : "Agotado"}
      </span>
      <PurchaseActions product={product} />
      <Link to={target} className="store-card-action" aria-label={`Ver detalle de ${product.nombre}`}>Ver detalle</Link>
    </div>
  </article>;
}
