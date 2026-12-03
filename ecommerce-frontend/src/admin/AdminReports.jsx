import { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { scaleLinear } from "d3-scale";
import { AuthContext } from "../context/AuthContext";
import { apiRequest } from "../services/api/client.js";
import { formatPEN } from "../utils/formatPEN.js";
import StoreIcon from "../store/StoreIcon.jsx";
import { DashboardBars, MonthlyRevenue, OrderDonut, PaymentRevenue } from "./DashboardCharts.jsx";
import { orderStatuses } from "./dashboardSeries.js";
import "./AdminReports.css";

const zone = "America/Lima";
const formatter = new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
const iso = (date) => date.toISOString().slice(0,10);
const presets = [["hoy","Hoy"],["7","Últimos 7 días"],["30","Últimos 30 días"],["mes","Este mes"],
  ["anterior","Mes anterior"],["ano","Este año"],["custom","Rango personalizado"]];
const states = orderStatuses.map(([id]) => id);
const methods = ["STRIPE_SIMULADO","PAYPAL_SIMULADO","YAPE_SIMULADO"];
const label = (key) => key.replaceAll("_"," ");
const metrics = [
  ["aprobado","Pagos aprobados",true],["simulado","Aprobados simulados",true],["real","Aprobados sin marca de simulación",true],
  ["pedidos","Pedidos creados"],["pagados","Pedidos con pago aprobado"],["pendientes","Pedidos pendientes"],
  ["cancelados","Pedidos cancelados"],["ticket","Ticket promedio",true],["descuentos","Descuentos por cupón",true],["ahorro_productos","Ahorro de promociones registrado",true],
];
const inventory = [["productos","Total de productos"],["activos","Productos activos"],["clientes","Clientes registrados"],
  ["agotados","Agotados"],["bajo","Stock bajo"],["unidades","Unidades en inventario"],["alertas","Productos con alerta activa"]];

function range(preset,now = new Date()) {
  const today = formatter.format(now);
  const [y,m] = today.split("-").map(Number);
  let start=today, end=today;
  if (/^\d+$/.test(preset)) {
    const day=new Date(today+"T00:00:00Z");
    day.setUTCDate(day.getUTCDate()-Number(preset)+1);
    start=iso(day);
  }
  if (preset==="mes") start=today.slice(0,7)+"-01";
  if (preset==="anterior") {
    start=iso(new Date(Date.UTC(y,m-2,1)));
    end=iso(new Date(Date.UTC(y,m-1,0)));
  }
  if (preset==="ano") start=`${y}-01-01`;
  return {desde:start,hasta:end};
}

function useReport(user,path,search="") {
  const [state,setState]=useState(null);
  const [retry,setRetry]=useState(0);
  const key=`${user.uid}:${path}:${search}:${retry}`;
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest(path,{user,signal:controller.signal,query:new URLSearchParams(search)})
      .then((data)=>setState({key,data}),(error)=>{ if (!controller.signal.aborted) setState({key,error}); });
    return ()=>controller.abort();
  },[user,path,search,key]);
  return { ...(state?.key===key ? state : { loading:true }),retry:()=>setRetry((n)=>n+1) };
}

function Filters({categories,onApply,heading,refresh,refreshing}) {
  const [preset,setPreset]=useState("30");
  const current=range(preset);
  return <form className={heading ? "dashboard-filters" : "insight-filters manage-card"} onSubmit={(event)=>{
    event.preventDefault();
    onApply(Object.fromEntries([...new FormData(event.currentTarget)].filter(([,value])=>value!=="")));
  }}>
    <div className={heading ? "dashboard-toolbar" : "insight-period"}>
      {heading && <div className="dashboard-heading"><h1>Resumen administrativo</h1><p>Rendimiento comercial de UniShop</p></div>}
      <label>Periodo<select aria-label="Periodo" value={preset} onChange={(event)=>setPreset(event.target.value)}>
        {presets.map(([key,text])=><option key={key} value={key}>{text}</option>)}</select></label>
      {heading && <>
        <Link className="dashboard-button" to="/admin/informes"><StoreIcon name="document" size={18} /> Informes</Link>
        <button className="dashboard-button" type="button" onClick={refresh} disabled={refreshing}>
          <StoreIcon name="refresh" size={18} /> Actualizar indicadores
        </button>
      </>}
    </div>
    <div className={heading ? "dashboard-filter-fields dashboard-card" : "insight-filter-fields"}>
    <label>Desde<input key={preset} type="date" name="desde" required defaultValue={current.desde} readOnly={preset!=="custom"} /></label>
    <label>Hasta<input key={preset} type="date" name="hasta" required defaultValue={current.hasta} readOnly={preset!=="custom"} /></label>
    <label>Categoría<select name="categoria"><option value="">Todas</option>{categories.map(({id,nombre})=><option key={id} value={id}>{nombre}</option>)}</select></label>
    <label>Estado<select name="estado"><option value="">Todos</option>{states.map((value)=><option key={value} value={value}>{label(value)}</option>)}</select></label>
    <label>Método de pago<select name="metodo"><option value="">Todos</option>{methods.map((value)=><option key={value} value={value}>{label(value)}</option>)}</select></label>
    <button type="submit" className="manage-primary">Aplicar filtros</button>
    </div>
  </form>;
}

function Cards({values,entries}) {
  return <dl className="insight-grid">{entries.map(([key,title,isMoney])=><div className="manage-card" key={key}>
    <dt>{title}</dt><dd>{isMoney ? formatPEN(values[key]) : values[key]}</dd>
  </div>)}</dl>;
}

function Bars({title,rows,category,value,monetary=false}) {
  const scale=scaleLinear([0,Math.max(1,...rows.map((row)=>Number(row[value])))],[0,100]);
  return <figure className="manage-card insight-chart">
    <figcaption>{title} <small>{monetary ? "PEN" : "Cantidad"}</small></figcaption>
    {!rows.length ? <p>Sin datos para estos filtros.</p> : <ul>
      {rows.map((row,index)=>{
        const name=label(String(row[category])), amount=monetary ? formatPEN(row[value]) : row[value];
        return <li key={index}>
          <span>{name}</span><div className="insight-track" aria-hidden="true">
            <div style={{width:`${scale(Number(row[value]))}%`}} />
          </div><strong title={`${name}: ${amount}`}>{amount}</strong>
        </li>;
      })}
    </ul>}
  </figure>;
}

function Status({request}) {
  if (request.loading) return <p role="status">Consultando PostgreSQL…</p>;
  if (request.error) return <p role="alert">{request.error.status===400 ? "Revisa el periodo. El máximo es 366 días." :
    request.error.status===403 ? "Tu cuenta no tiene acceso a informes." : "No se pudo consultar el informe."}{" "}
    <button type="button" onClick={request.retry}>Reintentar</button></p>;
  return null;
}

const featured = [
  ["aprobado","Ingresos totales","wallet","blue",true], ["pedidos","Pedidos","cart","violet"],
  ["productos","Productos","box","teal"], ["clientes","Clientes","user","sky"],
  ["ticket","Ticket promedio","tag","green",true], ["alertas","Alertas de stock","alert","amber"],
];

function PriorityCards({values}) {
  return <dl className="dashboard-metrics">{featured.map(([key,name,icon,tone,monetary])=>
    <div className={`dashboard-card dashboard-metric tone-${tone}`} key={key}>
      <div className="dashboard-icon"><StoreIcon name={icon} size={22} /></div>
      <dt>{name}</dt>
      <dd>{monetary ? formatPEN(values[key]) : Number(values[key]).toLocaleString("es-PE")}</dd>
      {key === "aprobado" && <small>Pagos aprobados</small>}
      {["productos","clientes","alertas"].includes(key) && <small>Estado actual</small>}
    </div>)}</dl>;
}

function Secondary({title,children}) {
  return <details className="dashboard-card dashboard-secondary"><summary>{title}</summary>{children}</details>;
}

export function AdminDashboard() {
  const {apiUser}=useContext(AuthContext);
  const [filter,setFilter]=useState(()=>range("30"));
  const options=useReport(apiUser,"/admin/informes");
  const request=useReport(apiUser,"/admin/dashboard",new URLSearchParams(filter).toString());
  const data=request.data;
  return <section className="insight-page dashboard-page">
    <Filters heading categories={options.data?.categorias ?? []} onApply={setFilter}
      refresh={request.retry} refreshing={request.loading} />
    {options.error && <Status request={options} />}
    <Status request={request} />
    {data && <>
      <div className="dashboard-context">
        <span>{filter.desde} a {filter.hasta} · America/Lima · PEN</span>
        <span><strong>{formatPEN(data.metrics.simulado)}</strong> en pagos simulados dentro del total</span>
      </div>
      <PriorityCards values={data.metrics} />
      <div className="dashboard-chart-grid">
        <MonthlyRevenue rows={data.series.meses} />
        <DashboardBars title="Productos más vendidos" caption="Unidades vendidas" rows={data.series.productos.map((row)=>({
          name:row.producto, value:row.unidades, color:"#16a34a",
        }))} />
        <OrderDonut rows={data.series.estados} />
        <PaymentRevenue rows={data.series.metodos} />
      </div>
      <h2>Estadísticas adicionales</h2>
      <Secondary title="Análisis de ventas">
        <Cards values={data.metrics} entries={metrics.filter(([key])=>["simulado","real","pagados","pendientes","cancelados"].includes(key))} />
        <div className="insight-charts">
          <Bars title="Ventas diarias · hasta 60 días con ventas" rows={data.series.dias} category="periodo" value="aprobado" monetary />
          <Bars title="Ventas por categoría · líneas" rows={data.series.categorias} category="categoria" value="importe" monetary />
        </div>
      </Secondary>
      <Secondary title="Análisis de inventario">
        <p>El inventario actual responde al filtro de categoría.</p>
        <Cards values={data.metrics} entries={inventory.filter(([key])=>["activos","agotados","bajo","unidades"].includes(key))} />
        <Bars title="Disponibilidad" rows={[{estado:"Agotados",valor:data.metrics.agotados},{estado:"Stock bajo",valor:data.metrics.bajo}]} category="estado" value="valor" />
      </Secondary>
      <Secondary title="Clientes">
        <p>El total de clientes registrados es global. El ranking corresponde al periodo filtrado.</p>
        <Bars title="Clientes frecuentes" rows={data.series.clientes} category="cliente" value="compras" />
      </Secondary>
      <Secondary title="Cupones y descuentos">
        <Cards values={data.metrics} entries={metrics.filter(([key])=>["descuentos","ahorro_productos"].includes(key))} />
        <Bars title="Rendimiento de cupones" rows={data.series.cupones} category="codigo" value="usos" />
      </Secondary>
    </>}
  </section>;
}

export function AdminReports() {
  const {apiUser}=useContext(AuthContext);
  const [filter,setFilter]=useState(()=>range("30"));
  const [type,setType]=useState("ventas");
  const [page,setPage]=useState(1);
  const [download,setDownload]=useState("");
  const [error,setError]=useState("");
  const options=useReport(apiUser,"/admin/informes");
  const path=`/admin/informes/${type}`;
  const request=useReport(apiUser,path,new URLSearchParams({...filter,pagina:page}).toString());
  const data=request.data;
  async function exportFile(format) {
    setDownload(format);
    setError("");
    try {
      const blob=await apiRequest(`${path}/exportar/${format}`,{user:apiUser,query:new URLSearchParams(filter),responseType:"download"});
      const url=URL.createObjectURL(blob), link=document.createElement("a");
      link.href=url;
      link.download=`unishop-${type}.${format}`;
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch (failure) {
      setError(failure.status===422 ? "Reduce el periodo para exportar hasta 2000 filas." : "No se pudo generar el archivo.");
    } finally { setDownload(""); }
  }
  return <section className="insight-page">
    <h1>Informes</h1>
    <label>Tipo de informe <select value={type} onChange={(event)=>{setType(event.target.value);setPage(1);}}>
      {(options.data?.tipos ?? [{id:"ventas",titulo:"Ventas"}]).map(({id,titulo})=><option key={id} value={id}>{titulo}</option>)}
    </select></label>
    <Filters categories={options.data?.categorias ?? []} onApply={(values)=>{setFilter(values);setPage(1);}} />
    {options.error && <Status request={options} />}
    <Status request={request} />
    {data && <section className="manage-card">
      <h2>{data.titulo}</h2>
      <p>{filter.desde} a {filter.hasta} · America/Lima</p>
      <p>Documento interno. Incluye operaciones simuladas si figuran en el periodo.</p>
      <div className="insight-actions">{[["pdf","PDF"],["xlsx","Excel"],["csv","CSV"]].map(([format,text])=><button
        key={format} type="button" disabled={Boolean(download)} onClick={()=>void exportFile(format)}>
        {download===format ? "Generando…" : `Descargar ${text}`}
      </button>)}</div>
      {error && <p role="alert">{error}</p>}
      <Cards values={data.totals} entries={metrics.slice(0,4)} />
      {data.columnTotal && <p>Total del informe · {data.columnTotal.label}: <strong>
        {data.columnTotal.money ? formatPEN(data.columnTotal.value) : data.columnTotal.value}</strong></p>}
      {!data.rows.length ? <p>Sin registros para los filtros seleccionados.</p> : <div className="insight-table" role="region" tabIndex={0} aria-label="Datos del informe">
        <table><thead><tr>{data.columns.map(({key,label})=><th scope="col" key={key}>{label}</th>)}</tr></thead>
          <tbody>{data.rows.map((row,index)=><tr key={index}>{data.columns.map(({key,money})=>
            <td key={key}>{money ? formatPEN(row[key]) : row[key]}</td>)}</tr>)}</tbody>
        </table>
      </div>}
      <nav className="insight-actions" aria-label="Páginas del informe">
        <button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" disabled={!data.next} onClick={()=>setPage(page+1)}>Siguiente</button>
      </nav>
    </section>}
  </section>;
}
