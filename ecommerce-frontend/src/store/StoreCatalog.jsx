import { useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import StoreProductCard from "./StoreProductCard.jsx";
import StoreState from "./StoreState.jsx";
import { catalogLink } from "./storeData.js";
import { useStoreCategories, useStoreRequest } from "./storeContext.js";

export default function StoreCatalog() {
  const [params, setParams] = useSearchParams();
  const categories = useStoreCategories();
  const queryText = (params.get("q") ?? "").trim().slice(0, 150);
  const rawCategory = Number(params.get("categoria"));
  const categoryId = Number.isInteger(rawCategory) && rawCategory > 0 && rawCategory <= 2147483647 ? rawCategory : null;
  const brand = (params.get("marca") ?? "").trim().slice(0, 100);
  const discountOnly = params.get("oferta") === "true";
  const pagina = Math.min(10000, Math.max(1, Math.floor(Number(params.get("pagina")) || 1)));
  const load = useCallback((signal) => apiProductRepository.list({ pagina, limite: 24, queryText, categoryId, brand, discountOnly }, signal),
    [pagina, queryText, categoryId, brand, discountOnly]);
  const request = useStoreRequest(load);
  const update = (values) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };

  return <section className="store-shell store-listing">
    <header className="store-page-heading">
      <Link to="/">Inicio</Link>
      <h1>{discountOnly ? "Ofertas" : "Catálogo de tecnología"}</h1>
      {queryText && <p>Resultados para «{queryText}»</p>}
      {brand && <p>Marca: {brand}</p>}
    </header>
    {categories.data?.length > 0 && <label className="store-category-filter">
      Categoría
      <select value={categoryId ?? ""} onChange={(event) => update({ categoria: event.target.value, pagina: "" })}>
        <option value="">Todas</option>
        {categories.data.map(({ id, nombre }) => <option key={id} value={id}>{nombre}</option>)}
      </select>
    </label>}
    {(queryText || brand || categoryId || discountOnly) && <Link className="store-clear" to={catalogLink()}>Limpiar filtros</Link>}
    <StoreState request={request} label="los productos" empty="No encontramos productos para esta selección.">
      {request.data?.data.length > 0 && <div className="store-product-grid">
        {request.data.data.map((product) => <StoreProductCard key={product.id} product={product} />)}
      </div>}
    </StoreState>
    {request.data?.meta && (pagina > 1 || request.data.meta.paginas > 1) &&
      <nav className="store-pagination" aria-label="Paginación del catálogo">
        <button type="button" disabled={pagina <= 1} onClick={() => update({ pagina: pagina - 1 })}>Anterior</button>
        <span>Página {pagina}</span>
        <button type="button" disabled={pagina >= request.data.meta.paginas} onClick={() => update({ pagina: pagina + 1 })}>Siguiente</button>
      </nav>}
  </section>;
}
