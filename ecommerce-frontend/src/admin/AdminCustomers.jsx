import { can } from "./modules.js";
import { useCallback,useState } from "react";
import { Link,useOutletContext,useParams } from "react-router-dom";
import { adminErrorMessage } from "../services/api/admin.js";
import { formatPEN } from "../utils/formatPEN.js";
import { useAdminQuery } from "./useAdminQuery.js";
import "./AdminCustomers.css";

const dateFormat=new Intl.DateTimeFormat("es-PE",{timeZone:"America/Lima",dateStyle:"medium"});
const formatDate=(value)=>dateFormat.format(new Date(value));
const stateLabel=(active)=>active ? "Activo" : "Inactivo";
const moneyFields = new Set(["acumulado","ticket","importe_simulado"]);
const metrics=[
  ["compras","Compras aprobadas"],["acumulado","Importe acumulado"],["ticket","Ticket promedio"],
  ["compras_simuladas","Compras simuladas aprobadas"],["importe_simulado","Importe simulado"],
];

function Indicators({stats,fields}) {
  return <dl className="customer-indicators">{fields.map(([key,label])=><div key={key}>
    <dt>{label}</dt><dd>{moneyFields.has(key) ? formatPEN(stats[key]) : stats[key]}</dd>
  </div>)}</dl>;
}

function Paging({page,more,onPage}) {
  return <nav className="manage-actions customer-paging" aria-label="Páginas">
    <button type="button" disabled={page===1} onClick={()=>onPage(page-1)}>Anterior</button>
    <span>Página {page}</span>
    <button type="button" disabled={!more} onClick={()=>onPage(page+1)}>Siguiente</button>
  </nav>;
}

function Status({request,label}) {
  if (request.loading) return <p role="status">Cargando {label}…</p>;
  if (request.error) return <div className="manage-actions">
    <p className="manage-error" role="alert">{adminErrorMessage(request.error)}</p>
    <button type="button" onClick={request.refresh}>Reintentar</button>
  </div>;
  return null;
}

function Downloads({load,filename,onAccessError}) {
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  async function download(format) {
    setError("");
    setBusy(format);
    try {
      const blob=await load(format);
      const url=URL.createObjectURL(blob);
      const anchor=document.createElement("a");
      anchor.href=url;
      anchor.download=`${filename}.${format}`;
      anchor.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch (failure) {
      onAccessError(failure);
      setError(failure.status===422 ? "El informe supera el máximo de 2000 registros." : adminErrorMessage(failure));
    } finally { setBusy(""); }
  }
  return <>
    <div className="manage-actions customer-downloads" aria-label="Exportaciones">
      {[["pdf","PDF"],["xlsx","Excel"],["csv","CSV"]].map(([format,title])=><button key={format} type="button"
        disabled={Boolean(busy)} onClick={()=>void download(format)}>
        {busy===format ? "Generando…" : `Descargar ${title}`}
      </button>)}
    </div>
    {error && <p className="manage-error" role="alert">{error}</p>}
  </>;
}

export function AdminCustomers() {
  const {api,onAccessError}=useOutletContext();
  const [filters,setFilters]=useState({});
  const [page,setPage]=useState(1);
  const load=useCallback((signal)=>api.customers(new URLSearchParams({...filters,pagina:page}),signal),[api,filters,page]);
  const result=useAdminQuery(load,onAccessError);
  const data=result.data;
  return <section className="manage-card customer-page">
    <header className="manage-title"><div><h1>Clientes</h1><p>Consulta cuentas y su actividad comercial.</p></div>
      <Link to="/admin/informes">Informes</Link></header>
    <form className="manage-filters customer-filters" onSubmit={(event)=>{
      event.preventDefault();
      setFilters(Object.fromEntries([...new FormData(event.currentTarget)].map(([key,value])=>[key,value.trim()]).filter(([,value])=>value)));
      setPage(1);
    }} onReset={()=>{setFilters({});setPage(1);}}>
      <label>Nombre, correo o teléfono <input name="q" type="search" maxLength={150} /></label>
      <label>Estado <select name="estado"><option value="">Todos</option><option value="ACTIVO">Activo</option>
        <option value="INACTIVO">Inactivo</option></select></label>
      <label>Registro desde <input name="desde" type="date" /></label>
      <label>Registro hasta <input name="hasta" type="date" /></label>
      <button className="manage-primary" type="submit">Buscar</button>
      <button type="reset">Limpiar</button>
    </form>
    <Status request={result} label="clientes" />
    {data && <>
      <Indicators stats={data.indicadores} fields={[["total","Clientes totales"],["activos","Activos"],["inactivos","Inactivos"],["nuevos","Nuevos en el periodo"]]} />
      <p className="customer-note">Totales de cuentas de cliente. Altas del {data.periodo.desde} al {data.periodo.hasta}, hora de Lima.</p>
      <Downloads filename="unishop-clientes" onAccessError={onAccessError}
        load={(format)=>api.exportCustomers(new URLSearchParams(filters),format)} />
      {!data.items.length ? <p>No se encontraron clientes.</p> :
        <div className="manage-table-scroll" tabIndex={0} role="region" aria-label="Directorio de clientes">
          <table className="manage-table customer-table">
            <thead><tr><th scope="col">Nombre</th><th scope="col">Correo</th><th scope="col">Teléfono</th>
              <th scope="col">Estado</th><th scope="col">Registro</th><th scope="col">Ficha</th></tr></thead>
            <tbody>{data.items.map((c)=><tr key={c.id}>
              <th scope="row">{c.nombre}</th><td>{c.email}</td><td>{c.telefono ?? "—"}</td>
              <td><span className="customer-badge" data-active={c.activo}>{stateLabel(c.activo)}</span></td>
              <td>{formatDate(c.fecha_registro)}</td><td><Link to={`/admin/clientes/${c.id}`} aria-label={`Ver ficha de ${c.nombre}`}>Ver ficha</Link></td>
            </tr>)}</tbody>
          </table>
        </div>}
      <Paging page={page} more={data.siguiente} onPage={setPage} />
    </>}
  </section>;
}

function CustomerDetail({id}) {
  const {api,onAccessError,grants}=useOutletContext();
  const [page,setPage]=useState(1);
  const [confirmation,setConfirmation]=useState(null);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState(null);
  const load=useCallback((signal)=>api.customer(id,new URLSearchParams({pagina:page}),signal),[api,id,page]);
  const result=useAdminQuery(load,onAccessError);
  const entry=result.data;
  async function change() {
    if (busy || !confirmation) return;
    setBusy(true);
    setFeedback(null);
    try {
      const updated=await api.setCustomerState(id,{activo:!confirmation.activo,version:confirmation.version});
      setFeedback({message:updated.activo ? "Cliente activado." : "Cliente desactivado."});
      result.refresh();
    } catch (failure) {
      onAccessError(failure);
      setFeedback({error:adminErrorMessage(failure)});
      if (failure.code==="STALE_VERSION") result.refresh();
    } finally {
      setConfirmation(null);
      setBusy(false);
    }
  }
  return <section className="manage-card customer-page">
    <header className="manage-title"><div><h1>{entry?.cliente.nombre ?? "Ficha de cliente"}</h1>
      {entry && <p>Cliente #{entry.cliente.id}</p>}</div><Link to="/admin/clientes">Volver a clientes</Link></header>
    {feedback?.message && <p className="manage-success" role="status">{feedback.message}</p>}
    {feedback?.error && <p className="manage-error" role="alert">{feedback.error}</p>}
    <Status request={result} label="la ficha" />
    {entry && <>
      <dl className="customer-profile">
        <div><dt>Correo</dt><dd>{entry.cliente.email}</dd></div>
        <div><dt>Teléfono</dt><dd>{entry.cliente.telefono ?? "—"}</dd></div>
        <div><dt>Registro</dt><dd>{formatDate(entry.cliente.fecha_registro)}</dd></div>
        <div><dt>Estado</dt><dd><span className="customer-badge" data-active={entry.cliente.activo}>{stateLabel(entry.cliente.activo)}</span></dd></div>
      </dl>
      {can(grants,"clientes.estado") && <button type="button" disabled={busy} onClick={()=>setConfirmation(entry.cliente)}>
        {entry.cliente.activo ? "Desactivar cliente" : "Activar cliente"}
      </button>}
      {confirmation && <div className="manage-editor" role="group" aria-label="Confirmación de estado">
        <p>{confirmation.activo ? "Se bloqueará el acceso a las operaciones comerciales autenticadas. Se conservarán sus pedidos." :
          "Se restablecerá el acceso comercial de este cliente."}</p>
        <div className="manage-actions">
          <button className="manage-primary" type="button" disabled={busy} onClick={()=>void change()}>Confirmar {confirmation.activo ? "desactivación" : "activación"}</button>
          <button type="button" disabled={busy} onClick={()=>setConfirmation(null)}>Cancelar</button>
        </div>
      </div>}
      <h2>Actividad comercial</h2>
      <Indicators stats={entry.estadisticas} fields={metrics} />
      <p className="customer-note">Los importes y el ticket incluyen compras simuladas aprobadas. La clasificación se muestra por separado.</p>
      <h2>Historial de pedidos</h2>
      <Downloads filename={`unishop-cliente-${id}-pedidos`} onAccessError={onAccessError}
        load={(format)=>api.exportCustomerOrders(id,format)} />
      {!entry.pedidos.items.length ? <p>Este cliente aún no tiene pedidos.</p> :
        <div className="manage-table-scroll" tabIndex={0} role="region" aria-label="Pedidos del cliente">
          <table className="manage-table customer-table">
            <thead><tr><th scope="col">Pedido</th><th scope="col">Fecha</th><th scope="col">Estado</th>
              <th scope="col">Total</th><th scope="col">Pago aprobado</th></tr></thead>
            <tbody>{entry.pedidos.items.map((o)=><tr key={o.id}>
              <th scope="row"><Link to={`/admin/pedidos/${o.id}`}>{o.codigo}</Link></th><td>{formatDate(o.fecha_pedido)}</td>
              <td>{o.estado.replaceAll("_"," ")}</td><td>{formatPEN(o.total)}</td>
              <td>{o.aprobado===null ? "Sin pago aprobado" : <>
                {formatPEN(o.aprobado)}<small>{o.simulado ? "Simulado" : "Sin marca de simulación"}</small>
              </>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      <Paging page={page} more={entry.pedidos.siguiente} onPage={setPage} />
    </>}
  </section>;
}

export function AdminCustomerDetail() {
  const {id}=useParams();
  return <CustomerDetail key={id} id={id} />;
}
