import { useCallback, useContext, useEffect, useState } from "react";
import { AuthContext } from "../context/AuthContext.jsx";
import { apiRequest } from "../services/api/client.js";
import { withAssetUrls } from "../repositories/ApiProductRepository.js";
import { useStoreRequest } from "../store/storeContext.js";
import StoreProductCard from "../store/StoreProductCard.jsx";
import { addRecent,parseRecent,recentKey } from "./recentViews.js";

const changeEvent = "unishop:recent-views";
function guestViews() {
  try { return parseRecent(localStorage.getItem(recentKey)); }
  catch { return []; }
}
function saveGuest(values) {
  try { localStorage.setItem(recentKey,JSON.stringify(values)); window.dispatchEvent(new Event(changeEvent)); }
  catch { /* Storage may be unavailable in private browsing. */ }
}
const loadHome=(signal)=>apiRequest("/recomendaciones/inicio",{signal});

export function RecordProductView({ id }) {
  const {apiUser,loading}=useContext(AuthContext);
  useEffect(()=>{
    if (loading) return;
    const product=Number(id);
    if (!apiUser) { saveGuest(addRecent(guestViews(),product)); return; }
    const controller=new AbortController();
    apiRequest("/recomendaciones/consultas",{method:"POST",body:{id:product},user:apiUser,signal:controller.signal})
      .catch(()=>{}); // Navigation stays usable if analytics cannot be recorded.
    return ()=>controller.abort();
  },[apiUser,id,loading]);
  return null;
}

const titles={ similares:"Productos similares",complementarios:"Productos complementarios",juntos:"Comprados juntos",
  populares:"Populares en los últimos 30 días",masVendidos:"Más vendidos",destacados:"Descubre el catálogo",
  paraTi:"Recomendados para ti",relacionados:"Productos relacionados",recientes:"Vistos recientemente" };

function Sections({ response, names, exclude=[], clear, distinctSections=true }) {
  const all=new Set(exclude.map(String));
  return names.map((name)=>{
    const seen=distinctSections ? all : new Set(all);
    const products=(response?.[name] ?? []).filter(({id})=>{
      if (seen.has(String(id))) return false;
      seen.add(String(id));
      return true;
    });
    return products.length>0 && <section className="store-section" key={name}>
      <div className="store-section-heading"><h2>{titles[name]}</h2>
        {name==="recientes" && clear && <button type="button" className="purchase-secondary" onClick={clear}>Limpiar historial local</button>}
      </div>
      <div className="store-product-grid">
        {products.map((product)=><StoreProductCard key={product.id} product={withAssetUrls(product)} />)}
      </div>
    </section>;
  });
}

function RecentRecommendations({ exclude, personal=false }) {
  const {apiUser,loading}=useContext(AuthContext);
  const [local,setLocal]=useState(guestViews);
  useEffect(()=>{
    const update=()=>setLocal(guestViews());
    window.addEventListener("storage",update);
    window.addEventListener(changeEvent,update);
    return ()=>{
      window.removeEventListener("storage",update);
      window.removeEventListener(changeEvent,update);
    };
  },[]);
  const ids=local.filter((id)=>String(id)!==String(exclude)).join(",");
  const load=useCallback((signal)=>{
    if (loading) return Promise.resolve(null);
    if (apiUser) return apiRequest("/recomendaciones/personales",{user:apiUser,signal});
    return ids ? apiRequest("/recomendaciones/recientes",{method:"POST",body:{ids:ids.split(",").map(Number)},signal}) : Promise.resolve(null);
  },[apiUser,ids,loading]);
  const request=useStoreRequest(load);
  return <Sections response={request.data} names={personal ? ["paraTi","recientes"] : ["recientes"]}
    exclude={exclude ? [exclude] : []} clear={!apiUser ? ()=>saveGuest([]) : undefined} />;
}

export function HomeRecommendations({ exclude, fallback=false }) {
  const request=useStoreRequest(loadHome);
  const names=["populares","masVendidos"];
  if (fallback && !request.data?.populares.length && !request.data?.masVendidos.length) names.push("destacados");
  return <><Sections response={request.data} names={names} exclude={exclude} /><RecentRecommendations personal /></>;
}

export function ProductRecommendations({ product }) {
  const id=product.id;
  const load=useCallback((signal)=>apiRequest(`/recomendaciones/productos/${id}`,{signal}),[id]);
  const request=useStoreRequest(load);
  const response=request.data;
  const reserved=new Set([...(response?.complementarios ?? []),...(response?.juntos ?? [])].map((row)=>row.id));
  const products=response && {...response,similares:response.similares.filter((row)=>!reserved.has(row.id))};
  return <>
    <RecordProductView id={id} />
    {request.error
      ? <Sections response={{relacionados:(product.relacionados ?? []).filter((row)=>row.stock>0)}} names={["relacionados"]} exclude={[id]} />
      : <Sections response={products} names={["similares","complementarios","juntos"]} exclude={[id]} distinctSections={false} />}
    <RecentRecommendations exclude={id} />
  </>;
}

export function CartRecommendations({ items }) {
  const ids=[...new Set(items.map(({id})=>Number(id)))].sort((a,b)=>a-b).join(",");
  const load=useCallback((signal)=>ids ? apiRequest("/recomendaciones/carrito",{
    method:"POST",body:{ids:ids.split(",").map(Number)},signal,
  }) : Promise.resolve(null),[ids]);
  const request=useStoreRequest(load);
  return <Sections response={request.data} names={["complementarios"]} />;
}
