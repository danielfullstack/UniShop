import { HomeRecommendations } from "../recommendations/StoreRecommendations.jsx";
import { useState } from "react";
import { apiAssetUrl, apiRequest } from "../services/api/client.js";
import { Link } from "react-router-dom";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import EditorialBanner from "../store/EditorialBanner.jsx";
import StoreCmsSections from "../store/StoreCmsSections.jsx";
import StoreCarousel from "../store/StoreCarousel.jsx";
import StoreIcon from "../store/StoreIcon.jsx";
import StoreState from "../store/StoreState.jsx";
import StoreProductCard from "../store/StoreProductCard.jsx";
import { catalogBrands, catalogLink, categoryIcon, featuredCategories } from "../store/storeData.js";
import { editorialState } from "../store/editorialState.js";
import { gamingBanner, slides, tiles } from "../store/editorialContent.js";
import { useStoreCategories, useStoreEditorial, useStoreRequest } from "../store/storeContext.js";

const editorial = (signal) => apiRequest("/inicio", { signal });
const featured = (signal) => apiProductRepository.list({ limite: 12 }, signal);
const offers = (signal) => apiProductRepository.list({ limite: 4, discountOnly: true }, signal);
const noProducts = () => Promise.resolve(null);
const benefits = [
  ["menu", "Catálogo por categorías", "/catalogo"],
  ["search", "Consulta precios y disponibilidad", "/catalogo"],
  ["user", "Gestiona tu cuenta", "/perfil"],
];

function SectionHeading({ title, icon, to, action }) {
  return <div className="store-section-heading">
    <h2><StoreIcon name={icon} />{title}</h2>
    {to && <Link to={to}>{action} <StoreIcon name="chevron" size={16} /></Link>}
  </div>;
}


function ProductRow({ products }) {
  return <div className="store-product-grid">
    {products.map((product) => <StoreProductCard key={product.id} product={product} />)}
  </div>;
}

export default function Home() {
  const [editorialError, setEditorialError] = useState(false);
  const editorialRequest = useStoreRequest(editorial);
  const editorialStatus = editorialState(editorialRequest, editorialError);
  const layoutRequest = useStoreEditorial();
  const loadingEditorial = editorialStatus === "loading" || Boolean(layoutRequest?.loading);
  const layout = layoutRequest?.data;
  const commercial = !loadingEditorial && !editorialError && layout?.secciones?.some(
    (section)=>section.tipo==="CARRUSEL" && section.items.length);
  const published = commercial ? layout.secciones.filter((section)=>
    ["CARRUSEL","BANNERS_SECUNDARIOS","BANNER_INTERMEDIO"].includes(section.tipo))
    .flatMap((section)=>section.items.map((item,index)=>({...item,tipo:section.tipo,orden:index,
      boton:item.textoBoton,escritorio:item.escritorioId,movil:item.movilId})))
    : editorialStatus === "published" ? editorialRequest.data : [];
  const editorialBlock = (type) => published.filter((item) => item.tipo === type).map((item) => ({
    id: item.id, order: item.orden, kicker: item.rotulo, title: item.titulo, subtitle: item.subtitulo,
    target: item.destino, action: item.boton,
    image: {
      desktop: apiAssetUrl(`/inicio/imagenes/${item.escritorio}`),
      mobile: apiAssetUrl(`/inicio/imagenes/${item.movil}`),
      alt: item.altEscritorio, mobileAlt: item.altMovil, onError: () => setEditorialError(true),
    },
  }));
  const carousel = editorialBlock("CARRUSEL");
  const secondary = editorialBlock("BANNERS_SECUNDARIOS");
  const middle = editorialBlock("BANNER_INTERMEDIO");
  const categories = useStoreCategories();
  const featuredRequest = useStoreRequest(commercial ? noProducts : featured);
  const offersRequest = useStoreRequest(commercial ? noProducts : offers);
  const productList = featuredRequest.data?.data ?? [];
  const offerList = offersRequest.data?.data ?? [];
  const brands = catalogBrands([...productList, ...offerList]);
  const offeredIds = new Set(offerList.map((product) => product.id));
  const highlights = [...productList.filter((product) => !offeredIds.has(product.id)),
    ...productList.filter((product) => offeredIds.has(product.id))].slice(0, 4);

  if (commercial) return <div className="store-shell store-home">
    <StoreCmsSections layout={layout} carousel={carousel} secondary={secondary} middle={middle} />
    <HomeRecommendations exclude={layout.secciones.flatMap((section)=>section.items.map((item)=>item.productoId).filter(Boolean))}
      fallback={!layout.secciones.some((section)=>section.tipo==="DESTACADOS" && section.items.length)} />
  </div>;

  return <div className="store-shell store-home">
    {loadingEditorial ? <div className="store-editorial-grid" role="status" aria-label="Cargando portada">
      <div className="store-carousel store-editorial-skeleton" aria-hidden="true" />
      <div className="store-side-banners" aria-hidden="true">
        {tiles.map((banner) => <div key={banner.id} className={`store-tile store-tile--${banner.theme} store-editorial-skeleton`} />)}
      </div>
    </div> : <div className="store-editorial-grid">
      <StoreCarousel slides={carousel.length ? carousel : slides} />
      <div className="store-side-banners">
        {(secondary.length ? secondary : tiles).map((banner) => <EditorialBanner key={banner.id} banner={banner} className={`store-tile store-tile--${banner.theme ?? "blue"}`} />)}
      </div>
    </div>}

    <section className="store-section store-category-section" aria-label="Categorías destacadas">
      <StoreState request={categories} label="las categorías" empty="Todavía no hay categorías disponibles.">
        {categories.data?.length > 0 && <ul className="store-category-grid">
          {featuredCategories(categories.data).map(({ id, nombre }) => <li key={id}>
            <Link to={catalogLink({ categoria: id })}><span><StoreIcon name={categoryIcon(nombre)} size={28} /></span>{nombre}</Link>
          </li>)}
        </ul>}
      </StoreState>
    </section>

    {offerList.length > 0 && <section className="store-section">
      <SectionHeading title="Ofertas" icon="bolt" to={catalogLink({ oferta: true })} action="Ver todas las ofertas" />
      <ProductRow products={offerList} />
    </section>}

    {brands.length > 0 && <section className="store-section store-brand-section">
      <SectionHeading title="Marcas destacadas" icon="tag" />
      <ul>{brands.map((brand) => <li key={brand}><Link to={catalogLink({ marca: brand })}>{brand}</Link></li>)}</ul>
    </section>}

    {loadingEditorial ? <div className="store-wide-banner store-editorial-skeleton" aria-hidden="true" />
      : <EditorialBanner banner={middle[0] ?? gamingBanner} className="store-wide-banner" />}

    <section className="store-section">
      <SectionHeading title="Productos destacados" icon="star" to={catalogLink()} action="Ver más productos" />
      <StoreState request={featuredRequest} label="los productos" empty="Todavía no hay productos publicados.">
        {productList.length > 0 && <ProductRow products={highlights} />}
      </StoreState>
    </section>

    <HomeRecommendations exclude={[...highlights,...offerList].map(({id})=>id)} />

    <section className="store-benefits" aria-label="Servicios de UniShop">
      {benefits.map(([icon, label, target]) => <Link to={target} key={label}><StoreIcon name={icon} />{label}</Link>)}
    </section>
  </div>;
}
