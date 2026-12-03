import { apiProductRepository } from "../repositories/ApiProductRepository.js";
import { useCallback, useEffect, useState } from "react";
import { formatPEN } from "../utils/formatPEN";
import { adminErrorMessage } from "../services/api/admin.js";
import StoreIcon from "../store/StoreIcon.jsx";
import { useAdminQuery } from "./useAdminQuery.js";
import { toggleSelection } from "./productSelection.js";

const states={ACTIVO:"Activo",EN_EDICION:"En edición",INACTIVO:"Inactivo"};

function Thumbnail({ product, api }) {
  const [blob,setBlob]=useState(null);
  const [failed,setFailed]=useState(false);
  const path=product.miniatura?.archivo;
  useEffect(()=>{
    if (!path) return;
    const controller=new AbortController();
    let url;
    api.imagePreview(path,controller.signal).then((image)=>{
      if (controller.signal.aborted) return;
      url=URL.createObjectURL(image);
      setBlob({path,url});
    }).catch(()=>{});
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[api,path]);
  const url=product.miniatura?.url || (blob?.path===path ? blob?.url : null);
  return url&&!failed ? <img src={url} width={48} height={48} loading="lazy" alt="" onError={()=>setFailed(true)} />
    : <span className="manage-picker-placeholder"><StoreIcon name="box" size={20} /></span>;
}

export default function ProductPicker({ api, onAccessError, value, onChange, limit=100, disabled=false, excludeIds=[] }) {
  const [filters,setFilters]=useState({});
  const [page,setPage]=useState(1);
  const [labels,setLabels]=useState({});
  const load=useCallback((signal)=>api.products(new URLSearchParams({
    ...Object.fromEntries(Object.entries(filters).filter(([,v])=>v)),pagina:page,limite:8,
  }),signal),[api,filters,page]);
  const results=useAdminQuery(load,onAccessError);
  const categories=useAdminQuery(apiProductRepository.categories,onAccessError);
  const ids=new Set(value.map(String));
  const meta=results.data?.meta;
  const excluded=new Set(excludeIds.map(String));
  const rows=(results.data?.data ?? []).filter((product)=>!excluded.has(String(product.id)));
  const toggle=(product)=>{
    setLabels((old)=>({...old,[product.id]:product.nombre}));
    onChange(toggleSelection(value,String(product.id),limit));
  };
  return <section className="manage-picker" aria-label="Selector de productos">
    <div className="manage-actions"><strong>Productos seleccionados</strong><span role="status">{ids.size} de {limit}</span>
      {ids.size>0 && <button type="button" disabled={disabled} onClick={()=>onChange([])}>Limpiar selección</button>}
    </div>
    {ids.size>0 && <ul className="manage-selected-list">{value.map((id)=><li key={id}>
      <button type="button" disabled={disabled} onClick={()=>onChange(toggleSelection(value,String(id),limit))}
        aria-label={`Quitar ${labels[id] ?? rows.find((r)=>String(r.id)===String(id))?.nombre ?? `producto ${id}`}`}>
        {labels[id] ?? rows.find((r)=>String(r.id)===String(id))?.nombre ?? `Producto ${id}`} ×</button>
    </li>)}</ul>}
    <div className="manage-filters">
      <label>Buscar producto<input type="search" maxLength={150} value={filters.q??""} onChange={(e)=>{
        const value=e.target.value;setFilters((old)=>({...old,q:value}));setPage(1);
      }} placeholder="Nombre, SKU o marca" /></label>
      <label>Categoría<select value={filters.categoria??""} onChange={(e)=>{
        const value=e.target.value;setFilters((old)=>({...old,categoria:value}));setPage(1);
      }}>
        <option value="">Todas</option>{categories.data?.map((c)=><option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select></label>
      <label>Estado<select value={filters.estado??""} onChange={(e)=>{
        const value=e.target.value;setFilters((old)=>({...old,estado:value}));setPage(1);
      }}>
        <option value="">Todos</option>{Object.entries(states).map(([code,label])=><option key={code} value={code}>{label}</option>)}
      </select></label>
      <label>Stock<select value={filters.disponibilidad??""} onChange={(e)=>{
        const value=e.target.value;setFilters((old)=>({...old,disponibilidad:value}));setPage(1);
      }}><option value="">Todos</option><option value="disponible">Disponible</option><option value="agotado">Agotado</option></select></label>
    </div>
    {results.loading && <p className="manage-skeleton" role="status">Cargando productos…</p>}
    {results.error && <p role="alert">{adminErrorMessage(results.error)} <button type="button" onClick={results.refresh}>Reintentar</button></p>}
    {categories.error && <p role="alert">{adminErrorMessage(categories.error)}</p>}
    {results.data && !rows.length && <p>No se encontraron productos para estos filtros.</p>}
    {rows.length>0 && <ul className="manage-picker-products">{rows.map((product)=>{
      const checked=ids.has(String(product.id));
      return <li key={product.id}><label>
        <input type="checkbox" checked={checked} disabled={disabled||(!checked&&ids.size>=limit)}
          onChange={()=>toggle(product)} aria-label={`Seleccionar ${product.nombre}`} />
        <Thumbnail product={product} api={api} />
        <span className="manage-picker-label"><strong>{product.nombre}</strong>
          <small>{product.sku} · {product.categoria}{product.marca ? ` · ${product.marca}` : ""}</small></span>
        <span>{formatPEN(product.precio)}<small>Stock {product.stock} · {states[product.estado] ?? product.estado}</small></span>
      </label></li>;
    })}</ul>}
    {((meta?.paginas??0)>1||page>1) && <div className="manage-actions manage-pagination">
      <button type="button" disabled={page<=1} onClick={()=>setPage(page-1)}>Anterior</button>
      <span>Página {page} de {Math.max(page,meta?.paginas??0)}</span>
      <button type="button" disabled={!meta||page>=meta.paginas} onClick={()=>setPage(page+1)}>Siguiente</button>
    </div>}
  </section>;
}
