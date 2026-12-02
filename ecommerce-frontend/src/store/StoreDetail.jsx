import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import PurchaseActions from "../purchase/PurchaseActions.jsx";
import StoreProductCard, { ProductPrice } from "./StoreProductCard.jsx";
import StoreProductGallery from "./StoreProductGallery.jsx";
import StoreBreadcrumb from "./StoreBreadcrumb.jsx";
import StoreState from "./StoreState.jsx";
import { catalogLink } from "./storeData.js";
import { useStoreRequest } from "./storeContext.js";
import { clampQuantity, specificationRows } from "./productSpecs.js";
import "./catalog.css";

const rootCrumbs = [{ name: "Inicio", to: "/" }, { name: "Catálogo", to: "/catalogo" }];

function Quantity({ product }) {
  const stock=Math.min(product.stock,99);
  const [draft, setDraft] = useState("1");
  const value = clampQuantity(draft, stock);
  const set = (quantity) => setDraft(String(clampQuantity(quantity, stock)));
  return <div className="store-quantity">
    <label htmlFor="store-product-quantity">Cantidad</label>
    <div className="store-quantity-stepper">
      <button type="button" aria-label="Reducir cantidad" disabled={value <= 1} onClick={() => set(value - 1)}>−</button>
      <input id="store-product-quantity" type="number" inputMode="numeric" min="1" max={stock} step="1" value={draft}
        onChange={(event) => setDraft(event.target.value === "" ? "" : String(clampQuantity(event.target.value, stock)))}
        onBlur={() => set(draft)} aria-describedby="store-quantity-note" />
      <button type="button" aria-label="Aumentar cantidad" disabled={value >= stock} onClick={() => set(value + 1)}>+</button>
    </div>
    <p id="store-quantity-note">Puedes agregar hasta {stock} {stock === 1 ? "unidad" : "unidades"}.</p>
    <PurchaseActions product={product} quantity={value} />
  </div>;
}

function ProductInformation({ product }) {
  const specs = specificationRows(product.especificacionesTecnicas);
  const sections = [
    ["descripcion", "Descripción", product.descripcion?.trim() && <p>{product.descripcion}</p>],
    ["caracteristicas", "Características", product.caracteristicas?.trim() && <p>{product.caracteristicas}</p>],
    ["especificaciones", "Especificaciones técnicas", specs.length > 0 && <dl className="store-specs">
      {specs.map(({ path, label, value }) => <div key={path}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>],
  ].filter(([, , content]) => content);
  if (!sections.length) return null;
  return <div className="store-detail-information">
    <nav aria-label="Información del producto">
      {sections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
    </nav>
    {sections.map(([id, label, content]) => <section key={id} id={id} aria-labelledby={`store-${id}-title`}>
      <h2 id={`store-${id}-title`}>{label}</h2>{content}
    </section>)}
  </div>;
}

function ProductDetail({ product }) {
  const images = [...new Set([product.imagen, ...product.imagenes].filter(Boolean))];
  const breadcrumb = [...rootCrumbs];
  if (product.categoria) breadcrumb.push({ name: product.categoria, to: catalogLink({ categoria: product.categoriaId }) });
  breadcrumb.push({ name: product.nombre });
  return <>
    <StoreBreadcrumb items={breadcrumb} />
    <article className="store-product-detail">
      <StoreProductGallery images={images} name={product.nombre} />
      <div className="store-detail-summary">
        {product.marca?.trim() && <p className="store-detail-brand">{product.marca}</p>}
        <h1>{product.nombre}</h1>
        {product.sku && <p className="store-detail-sku">SKU: {product.sku}</p>}
        <ProductPrice product={product} />
        <p className={`store-detail-stock store-stock ${product.stock > 0 ? "is-available" : ""}`}>
          {product.stock > 0 ? "Disponible" : "Agotado"}
        </p>
        {product.stock > 0 ? <Quantity product={product} /> : <PurchaseActions product={product} />}
      </div>
    </article>
    <ProductInformation product={product} />
    {product.relacionados?.length > 0 && <section className="store-related">
      <h2>Productos relacionados</h2>
      <div className="store-product-grid">
        {product.relacionados.map((item) => <StoreProductCard key={item.id} product={item} />)}
      </div>
    </section>}
  </>;
}

export default function StoreDetail() {
  const { id } = useParams();
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  const validId = /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2147483647;
  const load = useCallback((signal) => validId ? apiProductRepository.get(id, signal) : Promise.resolve(null), [id, validId]);
  const request = useStoreRequest(load);
  return <div className="store-shell store-listing store-detail-page">
    {!request.data && <StoreBreadcrumb items={[...rootCrumbs, { name: "Producto" }]} />}
    {!validId || request.error?.status === 404 ?
      <p className="store-state" role="status">Este producto no está disponible en el catálogo.</p> :
      <StoreState request={request} label="el producto">
        {request.data && <ProductDetail product={request.data} key={request.data.id} />}
      </StoreState>}
  </div>;
}
