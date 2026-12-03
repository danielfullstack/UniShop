import { useCallback,useState } from "react";
import { useAdminQuery } from "./useAdminQuery.js";
import ProductPicker from "./ProductPicker.jsx";
import { adminErrorMessage } from "../services/api/admin.js";

export default function AdminRelations({ productId,api,onAccessError,writable=true }) {
  const [type,setType]=useState("");
  const [selected,setSelected]=useState([]);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState(null);
  const load=useCallback((signal)=>api.relations(productId,signal),[api,productId]);
  const request=useAdminQuery(load,onAccessError);
  const types=request.data?.tipos ?? [];
  const chosen=type || String(types[0]?.id ?? "");
  async function mutate(operation,message) {
    setBusy(true);
    setResult(null);
    try {
      await operation();
      setSelected([]);
      setResult({message});
      request.refresh();
    } catch (error) {
      onAccessError(error);
      setResult({error:adminErrorMessage(error)});
    } finally { setBusy(false); }
  }
  return <section className="manage-card">
    <h2>Productos relacionados</h2>
    <p>Las relaciones se aplican a este producto. Solo los productos publicados con stock aparecen como recomendaciones.</p>
    {request.loading && <p role="status">Cargando relaciones…</p>}
    {request.error && <p role="alert">{adminErrorMessage(request.error)} <button type="button" onClick={request.refresh}>Reintentar</button></p>}
    {result?.error && <p role="alert">{result.error}</p>}
    {result?.message && <p role="status">{result.message}</p>}
    {request.data && <>
      <ul className="manage-selected-list">
        {request.data.items.map((item)=><li key={item.id}>
          <span>{item.nombre} · {types.find((entry)=>entry.id===item.tipo)?.nombre ?? item.tipo} · Stock {item.stock}</span>{" "}
          {writable && <button type="button" disabled={busy} aria-label={`Desactivar relación con ${item.nombre}`}
            onClick={()=>void mutate(()=>api.deactivateRelation(productId,item.id),"Relación desactivada.")}>Desactivar</button>}
        </li>)}
      </ul>
      {writable && <><label>Tipo de relación<select value={chosen} disabled={busy} onChange={(event)=>{setType(event.target.value);setSelected([]);}}>
        {types.map(({id,nombre})=><option key={id} value={id}>{nombre}</option>)}
      </select></label>
      <ProductPicker api={api} onAccessError={onAccessError} value={selected} onChange={setSelected}
        excludeIds={[productId,...request.data.items.filter((item)=>item.tipo===Number(chosen)).map((item)=>item.producto)]}
        limit={12} disabled={busy} />
      <button type="button" className="manage-primary" disabled={busy||!chosen||!selected.length} onClick={()=>void mutate(
        ()=>api.addRelations(productId,{tipo:Number(chosen),ids:selected.map(Number)}),"Relaciones guardadas.")}>Agregar relaciones</button></>}
    </>}
  </section>;
}
