import React, { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CartContext } from "../context/CartContext";
import { WishlistContext } from "../context/WishlistContext";
import { ToastContext } from "../context/ToastContext";
import { formatPEN } from "../utils/formatPEN";
import { experimentalCatalog } from "../config/catalog";
import { apiProductRepository } from "../repositories/ApiProductRepository";
import ProductModal from "./ProductModal";

function ProductCard({ product }) {
  const { addToCart } = useContext(CartContext);
  const { isInWishlist, toggleWishlist, canManageWishlist } = useContext(WishlistContext);
  const { notify } = useContext(ToastContext);
  const [isOpen, setIsOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!isOpen || !experimentalCatalog) return undefined;
    const controller = new AbortController();
    apiProductRepository.get(product.id, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setDetail(result); })
      .catch(() => { if (!controller.signal.aborted) setDetailError(true); });
    return () => controller.abort();
  }, [isOpen, product.id]);
  const favorited = !experimentalCatalog && isInWishlist(product.id);
  const image = product.imagen || product.imagenes?.[0];

  const handleWishlist = () => {
    if (!canManageWishlist) {
      notify("Inicia sesión para guardar productos favoritos.", { type: "info" });
      navigate("/login");
      return;
    }
    const result = toggleWishlist(product.id);
    notify(result.status === "removed" ? "Producto quitado de favoritos." : "Producto guardado en favoritos.", {
      type: "success",
    });
  };

  return (
    <>
      <article className="product-card">
        <div className="product-card-header">
          <span className="product-category">{product.categoria}</span>
          {!experimentalCatalog && <button
            type="button"
            className={`wishlist-button${favorited ? " is-active" : ""}`}
            onClick={handleWishlist}
            aria-pressed={favorited}
          >
            {favorited ? "Guardado" : "Favorito"}
          </button>}
        </div>
        {image && <img src={image} alt={product.nombre} loading="lazy" />}
        <h3>{product.nombre}</h3>
        {product.descripcion && <p className="product-description">{product.descripcion}</p>}
        <p className="product-price">{formatPEN(product.precio)}</p>
        <p className={product.stock > 0 ? "stock-ok" : "stock-out"}>
          {product.stock > 0 ? `Disponible: ${product.stock}` : "Sin stock"}
        </p>
        {product.etiquetas?.length > 0 && (
          <div className="product-tags">
            {product.etiquetas.map((tag) => <span key={tag} className="product-tag">{tag}</span>)}
          </div>
        )}
        <div className="product-actions">
          <button type="button" className="secondary" onClick={() => { setDetail(null); setDetailError(false); setIsOpen(true); }}>Ver detalle</button>
          {!experimentalCatalog && <button type="button" disabled={product.stock <= 0} onClick={() => addToCart(product)}>
            {product.stock > 0 ? "Agregar al carrito" : "Sin stock"}
          </button>}
        </div>
      </article>

      {isOpen && experimentalCatalog && detailError && (
        <p role="alert">El detalle del producto no está disponible.</p>
      )}
      {isOpen && experimentalCatalog && !detail && !detailError && (
        <p role="status">Cargando detalle…</p>
      )}
      {isOpen && (!experimentalCatalog || detail) && (
        <ProductModal
          product={detail ?? product}
          readOnly={experimentalCatalog}
          onClose={() => setIsOpen(false)}
          onAddToCart={(item) => {
            addToCart(item);
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
}

export default ProductCard;
