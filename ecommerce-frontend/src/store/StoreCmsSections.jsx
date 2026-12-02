import { useCallback } from "react";
import { Link } from "react-router-dom";
import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import EditorialBanner from "./EditorialBanner.jsx";
import StoreCarousel from "./StoreCarousel.jsx";
import StoreIcon from "./StoreIcon.jsx";
import StoreProductCard from "./StoreProductCard.jsx";
import { catalogLink, categoryIcon } from "./storeData.js";
import { useStoreRequest } from "./storeContext.js";

const titles={
  CATEGORIAS:"Categorías destacadas",MARCAS:"Marcas destacadas",DESTACADOS:"Productos destacados",
  NUEVOS:"Nuevos ingresos",OFERTAS:"Ofertas",
};

export default function StoreCmsSections({ layout, carousel, secondary, middle, autoplay }) {
  const productIds=[...new Set(layout.secciones.flatMap((section)=>section.items
    .filter((item)=>item.productoId).map((item)=>item.productoId)))].join(",");
  const load=useCallback(async (signal)=>{
    if (!productIds) return [];
    // La API limita cada lote de IDs y devuelve los precios vigentes del mismo resolvedor del catálogo.
    const keys=productIds.split(",");
    const batches=[];
    for (let i=0;i<keys.length;i+=24) batches.push(
      apiProductRepository.list({ids:keys.slice(i,i+24),limite:24},signal).then((page)=>page.data));
    return (await Promise.all(batches)).flat();
  },[productIds]);
  const request=useStoreRequest(load);
  const products=new Map((request.data ?? []).map((product)=>[product.id,product]));
  const slidesByType={CARRUSEL:carousel,BANNERS_SECUNDARIOS:secondary,BANNER_INTERMEDIO:middle};
  const groups=layout.secciones.reduce((result,section)=>{
    if (section.tipo==="BANNERS_SECUNDARIOS" && result.at(-1)?.[0].tipo==="CARRUSEL") result.at(-1).push(section);
    else result.push([section]);
    return result;
  },[]);
  const render=(section)=>{
    const {tipo,items,titulo}=section;
    if (tipo==="CARRUSEL") return <StoreCarousel slides={carousel} autoplay={autoplay} />;
    if (tipo==="BANNERS_SECUNDARIOS") return <div className="store-side-banners">
      {secondary.map((banner,i)=><EditorialBanner key={banner.id} banner={banner}
        className={`store-tile ${["","store-tile--lilac","store-tile--mint"][i] ?? ""}`} />)}
    </div>;
    if (tipo==="BANNER_INTERMEDIO") return slidesByType[tipo][0] ?
      <EditorialBanner banner={slidesByType[tipo][0]} className="store-wide-banner" /> : null;
    const title=titulo || titles[tipo];
    if (!title) return null;
    if (tipo==="CATEGORIAS") return <section className="store-section store-category-section" aria-label={title}>
      {titulo && <h2>{titulo}</h2>}
      <ul className="store-category-grid">{items.map((c)=><li key={c.categoriaId}>
        <Link to={catalogLink({categoria:c.categoriaId})}><span><StoreIcon name={categoryIcon(c.nombre)} size={28} /></span>{c.nombre}</Link>
      </li>)}</ul>
    </section>;
    if (tipo==="MARCAS") return <section className="store-section store-brand-section"><h2>{title}</h2>
      <ul>{items.map(({marca})=><li key={marca}><Link to={catalogLink({marca})}>{marca}</Link></li>)}</ul>
    </section>;
    const cards=items.map((item)=>products.get(String(item.productoId))).filter(Boolean);
    return cards.length > 0 && <section className="store-section">
      <div className="store-section-heading"><h2>{title}</h2>{tipo==="OFERTAS" &&
        <Link to={catalogLink({oferta:true})}>Ver todas las ofertas</Link>}</div>
      <div className="store-product-grid">{cards.map((product)=><StoreProductCard key={product.id} product={product} />)}</div>
    </section>;
  };
  return groups.map(([first,second])=>second
    ? <div key={first.tipo} className="store-editorial-grid">{render(first)}{render(second)}</div>
    : <div key={first.tipo}>{render(first)}</div>);
}
