import { Link } from "react-router-dom";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import EditorialBanner from "../store/EditorialBanner.jsx";
import StoreCarousel from "../store/StoreCarousel.jsx";
import StoreIcon from "../store/StoreIcon.jsx";
import StoreState from "../store/StoreState.jsx";
import StoreProductCard from "../store/StoreProductCard.jsx";
import { catalogBrands, catalogLink, categoryIcon, featuredCategories } from "../store/storeData.js";
import { gamingBanner, slides, tiles } from "../store/editorialContent.js";
import { useStoreCategories, useStoreRequest } from "../store/storeContext.js";

const featured = (signal) => apiProductRepository.list({ limite: 12 }, signal);
const offers = (signal) => apiProductRepository.list({ limite: 4, discountOnly: true }, signal);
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
  const categories = useStoreCategories();
  const featuredRequest = useStoreRequest(featured);
  const offersRequest = useStoreRequest(offers);
  const productList = featuredRequest.data?.data ?? [];
  const offerList = offersRequest.data?.data ?? [];
  const brands = catalogBrands([...productList, ...offerList]);
  const offeredIds = new Set(offerList.map((product) => product.id));
  const highlights = [...productList.filter((product) => !offeredIds.has(product.id)),
    ...productList.filter((product) => offeredIds.has(product.id))].slice(0, 4);

  return <div className="store-shell store-home">
    <div className="store-editorial-grid">
      <StoreCarousel slides={slides} />
      <div className="store-side-banners">
        {tiles.map((banner) => <EditorialBanner key={banner.id} banner={banner} className={`store-tile store-tile--${banner.theme}`} />)}
      </div>
    </div>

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

    <EditorialBanner banner={gamingBanner} className="store-wide-banner" />

    <section className="store-section">
      <SectionHeading title="Productos destacados" icon="star" to={catalogLink()} action="Ver más productos" />
      <StoreState request={featuredRequest} label="los productos" empty="Todavía no hay productos publicados.">
        {productList.length > 0 && <ProductRow products={highlights} />}
      </StoreState>
    </section>

    <section className="store-benefits" aria-label="Servicios de UniShop">
      {benefits.map(([icon, label, target]) => <Link to={target} key={label}><StoreIcon name={icon} />{label}</Link>)}
    </section>
  </div>;
}
