import { useContext, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { usePurchase } from "../purchase/purchaseContext.js";
import { formatPEN } from "../utils/formatPEN.js";
import { OrderTotals } from "./OrderTotals.jsx";
import { deliveryName, getOrder, methods, orderError, retryKey, sendOrder, states } from "./orderApi.js";

const date = (value) => new Intl.DateTimeFormat("es-PE",{
  dateStyle:"medium", timeStyle:"short", timeZone:"America/Lima",
}).format(new Date(value));
const filters = ["q","estado","metodo","desde","hasta"];
const labels = { q:"Código o nombre",estado:"Estado",metodo:"Método de pago",desde:"Desde",hasta:"Hasta" };

function useRead(url, query) {
  const { apiUser } = useContext(AuthContext);
  const [result,setResult] = useState(null);
  const [retry,setRetry] = useState(0);
  const key = `${apiUser.uid}:${url}?${query || ""}:${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    getOrder(apiUser,url,controller.signal,query ? new URLSearchParams(query) : undefined)
      .then((data) => setResult({ key,data }), (failure) => {
        if (!controller.signal.aborted) setResult({ key,error:orderError(failure) });
      });
    return () => controller.abort();
  }, [apiUser,key,url,query]);
  return {
    ...(result?.key === key ? result : { loading:true }),
    refresh: () => setRetry((value) => value+1), setData: (data) => setResult({ key,data }),
  };
}

function OrderStatus({ request }) {
  if (request.loading) return <p role="status">Consultando…</p>;
  return request.error && <p role="alert" className="purchase-notice purchase-error">{request.error} {" "}
    <button type="button" className="purchase-secondary" onClick={request.refresh}>Reintentar</button></p>;
}

function FilterForm({ payments, query, onApply }) {
  const allowed = payments ? ["APROBADO","RECHAZADO","PENDIENTE"]
    : ["PENDIENTE","PAGADO","PREPARANDO","ENVIADO","LISTO_PARA_RECOJO","ENTREGADO","CANCELADO"];
  return <form className="order-filters" onSubmit={(event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onApply(Object.fromEntries([...values].map(([key,value]) => [key,value.trim()]).filter(([,value]) => value)));
  }}>
    {filters.map((field) => <label key={field}>{labels[field]}
      {["estado","metodo"].includes(field)
        ? <select name={field} defaultValue={query.get(field) ?? ""}><option value="">Todos</option>
          {(field === "estado" ? allowed : Object.keys(methods)).map((value) =>
            <option key={value} value={value}>{states[value] ?? methods[value]}</option>)}</select>
        : <input name={field} defaultValue={query.get(field) ?? ""} type={field === "q" ? "search" : "date"} maxLength={80} />}
    </label>)}
    <button className="store-button">Aplicar filtros</button>
    <button className="purchase-secondary" type="button" onClick={() => onApply({})}>Limpiar filtros</button>
  </form>;
}

export function OrderList({ admin = false, payments = false }) {
  const [query,setQuery] = useSearchParams();
  const endpoint = payments ? "/admin/pagos" : admin ? "/admin/pedidos" : "/pedidos";
  const request = useRead(endpoint,query.toString());
  const go = (pagina) => {
    const next = new URLSearchParams(query);
    next.set("pagina",String(pagina));
    setQuery(next);
  };
  const data = request.data;
  return <section className={admin ? "purchase-page" : "store-shell purchase-page"}>
    <header className="purchase-heading"><h1>{payments ? "Pagos" : admin ? "Pedidos" : "Mis pedidos"}</h1></header>
    {admin && <FilterForm key={query.toString()} payments={payments} query={query} onApply={setQuery} />}
    <OrderStatus request={request} />
    {data && <>
      {!data.items.length && <p>No se encontraron {payments ? "pagos" : "pedidos"}.</p>}
      <ul className="purchase-list">{data.items.map((row) => <li key={row.id} className="purchase-summary order-row">
        <Link to={`${admin ? "/admin" : ""}/pedidos/${row.id_pedido ?? row.id}`}>{row.codigo}</Link>
        <span>{states[row.estado]} · {date(row.fecha_pago ?? row.fecha_pedido)}</span>
        {row.metodo && <span>{methods[row.metodo] ?? row.metodo}</span>}
        <strong>{formatPEN(row.total ?? row.monto)}</strong>
        {(row.simulado || row.referencia?.startsWith("SIM-")) && <small>Operación simulada</small>}
      </li>)}</ul>
      <nav className="order-filters" aria-label="Páginas">
        <button type="button" className="purchase-secondary" disabled={data.pagina === 1} onClick={() => go(data.pagina-1)}>Anterior</button>
        <span>Página {data.pagina}</span>
        <button type="button" className="purchase-secondary" disabled={!data.siguiente} onClick={() => go(data.pagina+1)}>Siguiente</button>
      </nav>
    </>}
  </section>;
}

export function OrderDetail({ admin = false }) {
  const { apiUser } = useContext(AuthContext);
  const { refresh } = usePurchase();
  const { id } = useParams();
  const { state } = useLocation();
  const path = `${admin ? "/admin" : ""}/pedidos/${id}`;
  const request = useRead(path);
  const inFlight = useRef(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [method,setMethod] = useState(Object.hasOwn(methods,state?.method) ? state.method : "STRIPE_SIMULADO");
  const [result,setResult] = useState("approved");
  const [confirm,setConfirm] = useState(null);
  const order = request.data;

  async function mutate(action) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      let updated;
      if (action === "payment") {
        const body = { metodo:method, aprobado:result === "approved" };
        const receipt = await retryKey(apiUser,`payment:${id}`,body);
        updated = await sendOrder(apiUser,`${path}/pagos`,{ ...body,clave:receipt.key });
        receipt.clear();
        refresh();
      } else if (admin) {
        updated = await sendOrder(apiUser,`${path}/estado`,{ estado:action },"PATCH");
      } else updated = await sendOrder(apiUser,`${path}/cancelar`);
      request.setData(updated);
      setConfirm(null);
    } catch (failure) {
      if (failure.code === "ORDER_STATE") request.refresh();
      setError(orderError(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <section className={admin ? "purchase-page" : "store-shell purchase-page"}>
    <header className="purchase-heading"><h1>{order ? order.codigo : "Detalle del pedido"}</h1>
      <Link to={admin ? "/admin/pedidos" : "/pedidos"}>Volver a pedidos</Link></header>
    <OrderStatus request={request} />
    {error && <p role="alert" className="purchase-notice purchase-error">{error}</p>}
    {order && <div className="purchase-layout">
      <div className="purchase-summary">
        <h2>{states[order.estado]}</h2>
        {order.simulado && <p>Pedido simulado, sin cobro real.</p>}
        <h3>Entrega</h3>
        <p>{deliveryName(order.entrega)} · {order.nombre_envio}</p>
        <p>{order.correo_contacto} · {order.telefono_envio}</p>
        {order.direccion_envio && <p>{order.direccion_envio} {order.referencia_envio}</p>}
        <h3>Productos</h3>
        <ul>{order.productos.map((product) => <li key={product.id}>
          {product.cantidad} × {product.nombre} ({product.sku}) · {formatPEN(product.precio)} por unidad
        </li>)}</ul>
        <h3>Seguimiento</h3>
        {order.historial.length ? <ol>{order.historial.map((event,index) => <li key={index}>{date(event.fecha_cambio)} · {states[event.estado]} · {event.observacion}</li>)}</ol>
          : <p>Sin eventos registrados.</p>}
        <h3>Notificaciones</h3>
        {order.notificaciones.length ? <ul>{order.notificaciones.map((notice,index) => <li key={index}>{notice.mensaje}</li>)}</ul>
          : <p>Sin notificaciones.</p>}
      </div>
      <aside className="purchase-summary">
        <h2>Importes</h2>
        <OrderTotals value={order} />
        <h3>Intentos de pago</h3>
        {order.intentos.length ? <ul>{order.intentos.map((attempt) => <li key={attempt.id}>
          {methods[attempt.metodo] ?? attempt.metodo} · {states[attempt.estado]} · {formatPEN(attempt.monto)}
        </li>)}</ul> : <p>Todavía no hay intentos.</p>}
        {order.permitePago && <form className="order-fields" onSubmit={(event) => { event.preventDefault(); void mutate("payment"); }}>
          <label>Método simulado<select value={method} onChange={(event) => setMethod(event.target.value)} disabled={busy}>
            {Object.entries(methods).map(([value,name]) => <option key={value} value={value}>{name}</option>)}
          </select></label>
          <label>Resultado de prueba<select value={result} onChange={(event) => setResult(event.target.value)} disabled={busy}>
            <option value="approved">Aprobar</option><option value="rejected">Rechazar</option>
          </select></label>
          <button className="store-button" disabled={busy}>{busy ? "Procesando…" : "Simular pago"}</button>
        </form>}
        {order.transiciones.map((next) => <button type="button" className="purchase-secondary" key={next}
          disabled={busy} onClick={() => setConfirm(next)}>{next === "CANCELADO" ? "Cancelar pedido" : `Cambiar a ${states[next]}`}</button>)}
        {confirm && <div className="purchase-notice">
          <p>¿Confirmas el cambio a {states[confirm]}?</p>
          <button type="button" className="store-button" disabled={busy} onClick={() => void mutate(confirm)}>Confirmar cambio</button>{" "}
          <button type="button" className="purchase-secondary" disabled={busy} onClick={() => setConfirm(null)}>Volver</button>
        </div>}
      </aside>
    </div>}
  </section>;
}
