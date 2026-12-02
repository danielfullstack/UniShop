import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import { formatPEN } from "../utils/formatPEN.js";
import StoreProductCard from "./StoreProductCard.jsx";
import StoreState from "./StoreState.jsx";
import StoreBreadcrumb from "./StoreBreadcrumb.jsx";
import StoreCatalogFilters from "./StoreCatalogFilters.jsx";
import StoreIcon from "./StoreIcon.jsx";
import { availabilityLabels, catalogParams, orderLabels, priceRangeIssue, readCatalogFilters } from "./catalogFilters.js";
import { useStoreCategories, useStoreRequest } from "./storeContext.js";
import "./catalog.css";

const pageSize = 12;

export default function StoreCatalog() {
  const [params, setParams] = useSearchParams();
  const { key } = useLocation();
  const categories = useStoreCategories();
  const brands = useStoreRequest(apiProductRepository.brands);
  const [filterKey, setFilterKey] = useState(null);
  const filterButton = useRef(null);
  const results = useRef(null);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const applied = readCatalogFilters(params);
  const { q, categoria, marca, oferta, pagina, precioMin, precioMax, disponibilidad, orden } = applied;
  const rangeIssue = priceRangeIssue(precioMin, precioMax);
  const load = useCallback((signal) => rangeIssue ? Promise.resolve(null) :
    apiProductRepository.list({ pagina, limite: pageSize, queryText: q, categoryId: categoria,
      brand: marca, discountOnly: oferta, minPrice: precioMin, maxPrice: precioMax, availability: disponibilidad, order: orden }, signal),
  [rangeIssue, pagina, q, categoria, marca, oferta, precioMin, precioMax, disponibilidad, orden]);
  const request = useStoreRequest(load);
  const page = request.data?.meta;
  const category = categories.data?.find(({ id }) => String(id) === categoria)?.nombre;
  const title = category || (oferta ? "Ofertas" : "Catálogo de tecnología");
  const crumbs = [{ name: "Inicio", to: "/" }, { name: "Catálogo", to: categoria || oferta ? "/catalogo" : undefined }];
  if (categoria || oferta) crumbs.push({ name: category || (categoria ? "Categoría" : title) });
  const active = [
    q && `«${q}»`, category, marca, disponibilidad && availabilityLabels[disponibilidad],
    oferta && "Ofertas", precioMin && `Desde ${formatPEN(precioMin)}`, precioMax && `Hasta ${formatPEN(precioMax)}`,
  ].filter(Boolean);
  const update = (changes) => setParams(catalogParams(applied, changes));
  const changePage = (next) => {
    results.current?.focus();
    results.current?.scrollIntoView({ block: "start" });
    update({ pagina: next });
  };

  return <div className="store-shell store-listing store-catalog">
    <StoreBreadcrumb items={crumbs} />
    <header className="store-catalog-heading">
      <div><h1>{title}</h1><p>{page ? `${page.total} ${page.total === 1 ? "producto" : "productos"}` : "Explora el catálogo de UniShop"}</p></div>
      <form className="store-search store-catalog-search" role="search" aria-label="Buscar en el catálogo" onSubmit={(event) => {
        event.preventDefault();
        const term = String(new FormData(event.currentTarget).get("q") ?? "").trim();
        if (term !== q) update({ q: term });
      }} key={q}>
        <input name="q" type="search" defaultValue={q} maxLength={150} aria-label="Buscar en el catálogo"
          placeholder="Nombre, marca o SKU" />
        <button type="submit" aria-label="Buscar en el catálogo"><StoreIcon name="search" size={20} /></button>
      </form>
    </header>

    <div className="store-catalog-layout">
      <button ref={filterButton} type="button" className="store-mobile-filter store-button" aria-controls="store-catalog-filters"
        aria-expanded={filterKey === key} onClick={() => setFilterKey(filterKey === key ? null : key)}>
        <StoreIcon name="menu" size={18} />{filterKey === key ? "Cerrar filtros" : "Filtros"}
      </button>
      <aside id="store-catalog-filters" className="store-filter-panel" data-open={filterKey === key} aria-labelledby="store-filters-title"
        onKeyDown={(event) => {
          if (event.key === "Escape" && filterKey === key) {
            setFilterKey(null);
            filterButton.current?.focus();
          }
        }}>
        <h2 id="store-filters-title">Filtros</h2>
        <StoreCatalogFilters key={key}
          categories={categories} brands={brands} applied={applied} onApply={(changes) => {
            if (filterKey === key) filterButton.current?.focus();
            setFilterKey(null);
            update(changes);
          }} />
      </aside>
      <section ref={results} tabIndex={-1} className="store-catalog-results" aria-label="Resultados del catálogo" aria-busy={request.loading}>
        <div className="store-catalog-toolbar">
          <ul className="store-active-filters" aria-label="Filtros aplicados">
            {active.map((label, index) => <li key={`${index}:${label}`}>{label}</li>)}
          </ul>
          <label>Ordenar
            <select value={orden} onChange={(event) => update({ orden: event.target.value })}>
              {Object.entries(orderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {rangeIssue ? <p className="store-state store-state--error" role="alert">{rangeIssue}</p> :
          <StoreState request={request} label="los productos" empty="No encontramos productos para esta selección.">
            {request.data?.data.length > 0 && <div className="store-product-grid store-catalog-grid">
              {request.data.data.map((product) => <StoreProductCard key={product.id} product={product} />)}
            </div>}
          </StoreState>}
        {active.length > 0 && !request.loading && !request.error && !request.data?.data.length &&
          <Link className="store-filter-clear" to="/catalogo">Ver todo el catálogo</Link>}
        {page && (pagina > 1 || page.paginas > 1) && <nav className="store-pagination" aria-label="Paginación del catálogo">
          <button type="button" disabled={pagina <= 1} onClick={() => changePage(pagina - 1)}>Anterior</button>
          <span>Página {pagina} de {Math.max(1, page.paginas)}</span>
          <button type="button" disabled={pagina >= page.paginas} onClick={() => changePage(pagina + 1)}>Siguiente</button>
        </nav>}
      </section>
    </div>
  </div>;
}
