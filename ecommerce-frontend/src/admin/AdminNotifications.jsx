import { can } from "./modules.js";
import { useCallback,useState } from "react";
import { Link,useOutletContext } from "react-router-dom";
import { adminErrorMessage } from "../services/api/admin.js";
import { formatPEN } from "../utils/formatPEN.js";
import { useAdminQuery } from "./useAdminQuery.js";
import "./AdminOperations.css";

const types={
  PEDIDO_CONFIRMADO:"Pedido registrado",PAGO_APROBADO:"Pago aprobado",PAGO_RECHAZADO:"Pago rechazado",
  ESTADO_PEDIDO:"Cambio de estado del pedido",STOCK_BAJO:"Stock bajo",AGOTADO:"Producto agotado",
};
const time=new Intl.DateTimeFormat("es-PE",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Lima"});

export default function AdminNotifications() {
  const {api,onAccessError,noticeCount,refreshNotifications,grants}=useOutletContext();
  const [filters,setFilters]=useState({});
  const [page,setPage]=useState(1);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState(null);
  const observedCount=page===1 ? noticeCount : null;
  const load=useCallback((signal)=>{
    const query=new URLSearchParams({...filters,pagina:page});
    return api.notifications(query,signal);
  },[api,filters,page]);
  const result=useAdminQuery(load,onAccessError,observedCount);
  async function mark(key) {
    if (busy || !result.data) return;
    setBusy(true);
    setFeedback(null);
    const query=new URLSearchParams({...result.data.periodo,...(filters.tipo && {tipo:filters.tipo})});
    try {
      const {marcadas}=await api.markNotifications(key,query);
      setFeedback({text:marcadas===0 ? "Ya estaban marcadas como leídas." :
        marcadas===1 ? "Notificación marcada como leída." : `${marcadas} notificaciones marcadas como leídas.`});
      result.refresh();
      refreshNotifications();
    } catch (failure) { onAccessError(failure);setFeedback({error:adminErrorMessage(failure)}); }
    finally { setBusy(false); }
  }
  return <section className="manage-card operations-page">
    <header className="manage-title"><div><h1>Notificaciones</h1><p>Actividad operativa de pedidos, pagos e inventario.</p></div>
      <button type="button" onClick={()=>{result.refresh();refreshNotifications();}}>Actualizar</button></header>
    <form className="manage-filters operations-filters" onSubmit={(event)=>{
      event.preventDefault();
      setFilters(Object.fromEntries([...new FormData(event.currentTarget)].filter(([,value])=>value)));
      setPage(1);
    }} onReset={()=>{setFilters({});setPage(1);}}>
      <label>Tipo<select name="tipo" aria-label="Tipo"><option value="">Todos</option>
        {Object.entries(types).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Lectura<select name="leida" aria-label="Lectura"><option value="">Todas</option><option value="false">Sin leer</option><option value="true">Leídas</option></select></label>
      <label>Desde<input type="date" name="desde" /></label><label>Hasta<input type="date" name="hasta" /></label>
      <button className="manage-primary" type="submit">Aplicar filtros</button><button type="reset">Limpiar</button>
    </form>
    {feedback?.text && <p className="manage-success" role="status">{feedback.text}</p>}
    {feedback?.error && <p className="manage-error" role="alert">{feedback.error}</p>}
    {result.loading && <p role="status">Cargando notificaciones…</p>}
    {result.error && <p role="alert">{adminErrorMessage(result.error)}{" "}<button type="button" onClick={result.refresh}>Reintentar</button></p>}
    {result.data && <>
      <div className="manage-actions operational-actions">
        <span>{result.data.periodo.desde} a {result.data.periodo.hasta} · Hora de Lima</span>
        {can(grants,"notificaciones.marcar") && <button type="button" disabled={busy || filters.leida==="true"} onClick={()=>void mark(null)}>Marcar todas del filtro como leídas</button>}
      </div>
      {!result.data.items.length ? <p>No hay notificaciones para estos filtros.</p> :
        <ul className="operational-list">{result.data.items.map((entry)=><li key={entry.key} data-read={entry.leida}>
          <div><strong>{types[entry.tipo]}</strong><span className="operational-read">{entry.leida ? "Leída" : "Sin leer"}</span>
            {(entry.estado || entry.monto!==null) && <p>{entry.estado?.replaceAll("_"," ")}
              {entry.monto!==null && formatPEN(entry.monto)}{entry.simulado && " · Simulado"}</p>}
            <small>{time.format(new Date(entry.fecha))}</small></div>
          <div className="manage-actions">
            <Link to={entry.id_pedido ? `/admin/pedidos/${entry.id_pedido}` : `/admin/inventario?producto=${entry.id_producto}`}>
              {entry.id_pedido ? "Pedido" : "Producto"} {entry.referencia}
            </Link>
            {can(grants,"notificaciones.marcar") && !entry.leida && <button type="button" disabled={busy}
              onClick={()=>void mark(entry.key)}>Marcar como leída</button>}
          </div>
        </li>)}</ul>}
      <nav className="manage-actions operational-actions" aria-label="Páginas de notificaciones">
        <button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" disabled={!result.data.siguiente} onClick={()=>setPage(page+1)}>Siguiente</button>
      </nav>
    </>}
  </section>;
}
