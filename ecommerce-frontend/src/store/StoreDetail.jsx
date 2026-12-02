import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import { ProductPhoto, ProductPrice } from "./StoreProductCard.jsx";
import StoreState from "./StoreState.jsx";
import { useStoreRequest } from "./storeContext.js";

function ProductDetail({ product }) {
  const [imageIndex, setImageIndex] = useState(0);
  const src = product.imagenes?.[imageIndex] ?? product.imagen;
  return <article className="store-product-detail">
    <div>
      <ProductPhoto key={src} src={src} name={product.nombre} eager />
      {product.imagenes?.length > 1 && <div className="store-pagination" aria-label="Imágenes del producto">
        {product.imagenes.map((image, index) => <button key={image} type="button" aria-pressed={index === imageIndex}
          onClick={() => setImageIndex(index)}>Imagen {index + 1}</button>)}
      </div>}
    </div>
    <div>
      {product.categoria && <p>{product.categoria}</p>}
      <h1>{product.nombre}</h1>
      {product.marca && <p>{product.marca}</p>}
      <ProductPrice product={product} />
      <p className={`store-stock ${product.stock > 0 ? "is-available" : ""}`}>{product.stock > 0 ? "Disponible" : "Agotado"}</p>
      {product.descripcion && <p>{product.descripcion}</p>}
      {product.caracteristicas && <p>{product.caracteristicas}</p>}
    </div>
  </article>;
}

export default function StoreDetail() {
  const { id } = useParams();
  const load = useCallback((signal) => apiProductRepository.get(id, signal), [id]);
  const request = useStoreRequest(load);

  return <section className="store-shell store-listing">
    <Link to="/catalogo">← Volver al catálogo</Link>
    {request.error?.status === 404 ? <p className="store-state">Este producto no está disponible en el catálogo.</p> :
      <StoreState request={request} label="el producto">
        {request.data && <ProductDetail product={request.data} key={request.data.id} />}
      </StoreState>}
  </section>;
}
