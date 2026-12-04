import { useContext, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { usePurchase } from "../purchase/purchaseContext.js";
import { apiAssetUrl } from "../services/api/client.js";
import { formatPEN } from "../utils/formatPEN.js";
import { OrderTotals } from "./OrderTotals.jsx";
import { PaymentMethodCards,PaymentOutcomeCards } from "./PaymentMethodCards.jsx";
import { checkoutStages,orderReference,orderStateTone,orderTimeline,paymentMethodStorageKey } from "./orderPresentation.js";
import { deliveryName,getOrder,methods,orderError,retryKey,sendOrder,states } from "./orderApi.js";

const date=(value)=>new Intl.DateTimeFormat("es-PE",{
  dateStyle:"medium",timeStyle:"short",timeZone:"America/Lima",
}).format(new Date(value));
const filters=["q","estado","metodo","desde","hasta"];
const labels={q:"Pedido o cliente",estado:"Estado",metodo:"Método de pago",desde:"Desde",hasta:"Hasta"};
const customerStates=["PENDIENTE","PAGADO","PREPARANDO","ENVIADO","LISTO_PARA_RECOJO","ENTREGADO","CANCELADO"];
const paymentAction={STRIPE_SIMULADO:"Pagar con tarjeta",PAYPAL_SIMULADO:"Pagar con PayPal",YAPE_SIMULADO:"Pagar con Yape"};

function readPaymentMethod(uid,id) {
  try { return sessionStorage.getItem(paymentMethodStorageKey(uid,id)); }
  catch { return null; }
}

function useRead(url,query="") {
  const {apiUser}=useContext(AuthContext);
  const [result,setResult]=useState(null);
  const [retry,setRetry]=useState(0);
  const key=`${apiUser.uid}:${url}?${query}:${retry}`;
  useEffect(()=>{
    const controller=new AbortController();
    getOrder(apiUser,url,controller.signal,query?new URLSearchParams(query):undefined)
      .then((data)=>setResult({key,data}),(failure)=>{
        if(!controller.signal.aborted)setResult({key,error:orderError(failure)});
      });
    return ()=>controller.abort();
  },[apiUser,key,url,query]);
  return {...(result?.key===key?result:{loading:true}),refresh:()=>setRetry((n)=>n+1),setData:(data)=>setResult({key,data})};
}

function OrderStatus({request}) {
  if(request.loading)return <p role="status" className="order-loading">Consultando pedidos…</p>;
  return request.error&&<div role="alert" className="purchase-notice purchase-error">{request.error} {" "}
    <button type="button" className="purchase-secondary" onClick={request.refresh}>Reintentar</button></div>;
}

function Badge({value}) {
  return <span className={`order-badge order-badge--${orderStateTone(value)}`}>{states[value]??value??"Sin estado"}</span>;
}

function FilterForm({payments,query,onApply}) {
  const allowed=payments?["APROBADO","RECHAZADO","PENDIENTE"]:customerStates;
  return <form className="order-filters order-filter-panel" onSubmit={(event)=>{
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    onApply(Object.fromEntries([...values].map(([key,value])=>[key,value.trim()]).filter(([,value])=>value)));
  }}>
    {filters.map((field)=><label key={field}>{labels[field]}
      {["estado","metodo"].includes(field)
        ?<select name={field} defaultValue={query.get(field)??""}><option value="">Todos</option>
          {(field==="estado"?allowed:Object.keys(methods)).map((value)=><option key={value} value={value}>{states[value]??methods[value]}</option>)}</select>
        :<input name={field} defaultValue={query.get(field)??""} type={field==="q"?"search":"date"} maxLength={80}/>}
    </label>)}
    <button type="submit" className="store-button">Aplicar filtros</button>
    <button className="purchase-secondary" type="button" onClick={()=>onApply({})}>Limpiar filtros</button>
  </form>;
}

function CustomerOrderFilters({query,onApply}) {
  return <form className="customer-order-filters" onSubmit={(event)=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    onApply(Object.fromEntries([...data].map(([key,value])=>[key,value.trim()]).filter(([,value])=>value)));
  }}>
    <label>Buscar compra<input type="search" name="q" maxLength={80} defaultValue={query.get("q")??""}
      placeholder="Número de compra" /></label>
    <label>Estado<select name="estado" defaultValue={query.get("estado")??""}>
      <option value="">Todos los estados</option>{customerStates.map((value)=><option key={value} value={value}>{states[value]}</option>)}
    </select></label>
    <button type="submit" className="store-button">Buscar</button>
    {(query.has("q")||query.has("estado"))&&<button type="button" className="purchase-secondary" onClick={()=>onApply({})}>Limpiar</button>}
  </form>;
}

function ProductPreview({product}) {
  if(!product)return null;
  return <div className="order-product-preview">
    {product.imagen?<img src={apiAssetUrl(product.imagen)} alt="" loading="lazy" width="96" height="72"/>:
      <div className="order-product-placeholder" aria-hidden="true">U</div>}
    <span>{product.nombre}</span>
  </div>;
}

function CustomerOrderCards({items}) {
  return <ul className="customer-order-list">{items.map((row)=><li key={row.id}>
    <article className="customer-order-card">
      <header><div><strong>{orderReference(row.id)}</strong><time dateTime={row.fecha_pedido}>{date(row.fecha_pedido)}</time></div><Badge value={row.estado}/></header>
      <div className="customer-order-body"><ProductPreview product={row.producto}/>
        <div><span>{deliveryName(row.entrega)}</span>{row.metodo&&<span>{methods[row.metodo]} · {states[row.estado_pago]??"Sin pagos"}</span>}
          {row.simulado&&<span className="simulation-label">Pago simulado</span>}</div>
        <strong className="customer-order-total">{formatPEN(row.total)}</strong>
      </div>
      <footer><Link className="purchase-secondary" to={`/pedidos/${row.id}`}>Revisar detalle</Link>
        {row.permitePago&&<Link className="store-button" to={`/pedidos/${row.id}`}>Continuar pago</Link>}
      </footer>
    </article>
  </li>)}</ul>;
}

function AdminOrderTable({items,payments}) {
  return <div className="order-table-scroll"><table className="orders-table">
    <thead><tr>{(payments?["Pago","Pedido","Cliente","Fecha","Estado","Método","Importe","Acciones"]:
      ["Pedido","Cliente","Fecha","Estado","Pago","Entrega","Importe","Acciones"]).map((label)=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{items.map((row)=><tr key={`${payments?"payment":"order"}-${row.id}`}>
      {payments?<>
        <td><span className="payment-reference">Pago #{String(row.id).padStart(6,"0")}</span></td>
        <td><Link to={`/admin/pedidos/${row.id_pedido}`}>{orderReference(row.id_pedido)}</Link></td>
        <td>{row.cliente}</td><td>{date(row.fecha_pago)}</td><td><Badge value={row.estado}/></td>
        <td>{methods[row.metodo]??row.metodo}{row.simulado&&<small className="simulation-label">Simulado</small>}</td>
        <td>{formatPEN(row.monto)}</td>
        <td><Link className="order-action-link" to={`/admin/pedidos/${row.id_pedido}`}>Ver pedido</Link></td>
      </>:<>
        <td><Link to={`/admin/pedidos/${row.id}`}>{orderReference(row.id)}</Link><small>{row.simulado?"Simulado":"Histórico"}</small></td>
        <td>{row.cliente}</td><td>{date(row.fecha_pedido)}</td><td><Badge value={row.estado}/></td>
        <td>{row.metodo?`${methods[row.metodo]??row.metodo} · ${states[row.estado_pago]??"Pendiente"}` : "Sin pago"}</td>
        <td>{deliveryName(row.entrega)}</td><td>{formatPEN(row.total)}</td>
        <td><Link className="order-action-link" to={`/admin/pedidos/${row.id}`}>Ver detalle</Link></td>
      </>}
    </tr>)}</tbody>
  </table></div>;
}

export function OrderList({admin=false,payments=false}) {
  const [query,setQuery]=useSearchParams();
  const endpoint=payments?"/admin/pagos":admin?"/admin/pedidos":"/pedidos";
  const request=useRead(endpoint,query.toString());
  const go=(pagina)=>{const next=new URLSearchParams(query);next.set("pagina",String(pagina));setQuery(next);};
  const apply=(values)=>setQuery({...values});
  const data=request.data;
  return <section className={admin?"purchase-page order-page":"store-shell purchase-page order-page"}>
    <header className="purchase-heading order-page-heading"><div><span className="order-eyebrow">{payments?"Operaciones comerciales":admin?"Administración":"Tu cuenta"}</span>
      <h1>{payments?"Pagos":admin?"Gestión de pedidos":"Mis compras"}</h1>
      <p>{payments?"Seguimiento de pagos simulados.":admin?"Consulta y actualiza el estado de los pedidos.":"Revisa tus compras y su seguimiento."}</p></div>
      {!admin&&<Link className="order-back-link" to="/catalogo">Volver al catálogo</Link>}</header>
    {admin?<FilterForm key={query.toString()} payments={payments} query={query} onApply={apply}/>
      :<CustomerOrderFilters key={query.toString()} query={query} onApply={apply}/>}
    <OrderStatus request={request}/>
    {data&&<>
      <p className="order-result-count">{data.items.length} {payments?"pagos":"pedidos"} en esta página</p>
      {!data.items.length?<div className="order-empty"><h2>No hay resultados</h2><p>No encontramos {payments?"pagos":"pedidos"} que coincidan con el filtro.</p></div>
        :admin?<AdminOrderTable items={data.items} payments={payments}/>:<CustomerOrderCards items={data.items}/>}
      <nav className="order-pagination" aria-label="Páginas de pedidos">
        <button type="button" className="purchase-secondary" disabled={data.pagina===1} onClick={()=>go(data.pagina-1)}>Anterior</button>
        <span>Página {data.pagina}</span>
        <button type="button" className="purchase-secondary" disabled={!data.siguiente} onClick={()=>go(data.pagina+1)}>Siguiente</button>
      </nav>
    </>}
  </section>;
}

function DismissibleNotice({children,tone="success",onDismiss}) {
  return <div className={`order-notice order-notice--${tone}`} role={tone==="danger"?"alert":"status"}>
    <span>{children}</span><button type="button" aria-label="Cerrar aviso" onClick={onDismiss}>×</button>
  </div>;
}

function OrderTimeline({order}) {
  const steps=orderTimeline(order);
  return <section className="order-timeline" aria-labelledby="order-timeline-title">
    <div className="order-section-heading"><div><span className="order-eyebrow">Seguimiento</span><h2 id="order-timeline-title">Estado de tu pedido</h2></div>
      <span className="delivery-route">{order.entrega==="DELIVERY"?"Ruta de delivery":"Recojo en tienda"}</span></div>
    {steps.length?<ol>{steps.map((step,index)=><li className={`order-timeline-event order-timeline-event--${step.phase}`} key={`${step.state}-${index}`}>
      <span className={`order-timeline-marker order-timeline-marker--${step.phase}`} aria-hidden="true"/>
      <div><div className="order-timeline-heading"><strong>{states[step.state]??step.state}</strong>
        <span className="order-timeline-phase">{step.phase==="current"?"Estado actual":step.phase==="complete"?"Completado":"Pendiente"}</span>
        {step.fecha_cambio&&<time dateTime={step.fecha_cambio}>{date(step.fecha_cambio)}</time>}</div>
        {step.observacion&&<p>{step.observacion}</p>}</div>
    </li>)}</ol>:<p className="order-muted">Aún no hay actualizaciones registradas.</p>}
  </section>;
}

function OrderProducts({products}) {
  return <ul className="order-detail-products">{products.map((product)=><li key={product.id}>
    {product.imagen?<img src={apiAssetUrl(product.imagen)} alt="" loading="lazy" width="96" height="72"/>:<div className="order-product-placeholder" aria-hidden="true">U</div>}
    <div><strong>{product.nombre}</strong><span>SKU {product.sku}</span><span>{product.cantidad} × {formatPEN(product.precio)}</span></div>
    <strong>{formatPEN(product.subtotal)}</strong>
  </li>)}</ul>;
}

export function OrderDetail({admin=false}) {
  const {apiUser}=useContext(AuthContext);
  const {refresh}=usePurchase();
  const {id}=useParams();
  const {state}=useLocation();
  const path=`${admin?"/admin":""}/pedidos/${id}`;
  const methodKey=paymentMethodStorageKey(apiUser.uid,id);
  const storedMethod=readPaymentMethod(apiUser.uid,id);
  const initialMethod=Object.hasOwn(methods,state?.method)?state.method:Object.hasOwn(methods,storedMethod)?storedMethod:"STRIPE_SIMULADO";
  const hasCheckoutMethod=Object.hasOwn(methods,state?.method)||Object.hasOwn(methods,storedMethod);
  const request=useRead(path);
  const inFlight=useRef(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [paymentNotice,setPaymentNotice]=useState("");
  const [method,setMethod]=useState(initialMethod);
  const [availableMethods,setAvailableMethods]=useState([]);
  const [result,setResult]=useState("approved");
  const [confirm,setConfirm]=useState(null);
  const [changingMethod,setChangingMethod]=useState(false);
  const order=request.data;

  useEffect(()=>{
    if(!order?.permitePago)return;
    const controller=new AbortController();
    getOrder(apiUser,"/checkout",controller.signal).then((options)=>{
      if(!controller.signal.aborted)setAvailableMethods(options.habilitado?options.metodos:[]);
    },()=>{if(!controller.signal.aborted)setAvailableMethods([]);});
    return ()=>controller.abort();
  },[apiUser,order?.id,order?.permitePago]);
  useEffect(()=>{
    if(availableMethods.length&&!availableMethods.includes(method)){
      setMethod(availableMethods[0]);
      try{sessionStorage.setItem(methodKey,availableMethods[0]);}catch{ /* El estado del pago también viaja en la navegación actual. */ }
    }
  },[availableMethods,method,methodKey]);

  function changeMethod(next) {
    setMethod(next);
    try{sessionStorage.setItem(methodKey,next);}catch{ /* La selección en memoria sigue vigente durante este intento. */ }
  }

  async function mutate(action) {
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError("");setPaymentNotice("");
    try {
      let updated;
      if(action==="payment") {
        const body={metodo:method,aprobado:result==="approved"};
        const receipt=await retryKey(apiUser,`payment:${id}`,body);
        updated=await sendOrder(apiUser,`${path}/pagos`,{...body,clave:receipt.key});
        receipt.clear();
        refresh();
        const latest=updated.intentos?.[0];
        if(latest?.estado==="APROBADO"){
          try{sessionStorage.removeItem(methodKey);}catch{ /* El pago ya quedó confirmado en el servidor. */ }
          setPaymentNotice("Pago aprobado. El pedido se actualizó correctamente.");
        } else setPaymentNotice("Pago rechazado. Puedes reintentar el pago.");
      } else if(admin) updated=await sendOrder(apiUser,`${path}/estado`,{estado:action},"PATCH");
      else updated=await sendOrder(apiUser,`${path}/cancelar`);
      request.setData(updated);setConfirm(null);
    } catch(failure) {
      if(failure.code==="ORDER_STATE")request.refresh();
      setError(orderError(failure));
    } finally {inFlight.current=false;setBusy(false);}
  }

  const stage=order?.estado==="PAGADO"||["PREPARANDO","ENVIADO","LISTO_PARA_RECOJO","ENTREGADO"].includes(order?.estado)?5:4;
  const canChangeMethod=Boolean(order?.intentos?.some((attempt)=>attempt.estado==="RECHAZADO")||!hasCheckoutMethod);
  return <section className={admin?"purchase-page order-page":"store-shell purchase-page order-page"}>
    <header className="purchase-heading order-page-heading"><div><span className="order-eyebrow">{admin?"Administración":"Seguimiento"}</span>
      <h1>{order?orderReference(order.id):"Detalle del pedido"}</h1>{order&&<div className="order-heading-meta"><Badge value={order.estado}/><span>{date(order.fecha_pedido)}</span></div>}</div>
      <Link className="order-back-link" to={admin?"/admin/pedidos":"/pedidos"}>Volver a {admin?"pedidos":"mis pedidos"}</Link></header>
    <OrderStatus request={request}/>
    {error&&<DismissibleNotice tone="danger" onDismiss={()=>setError("")}>{error}</DismissibleNotice>}
    {paymentNotice&&<DismissibleNotice onDismiss={()=>setPaymentNotice("")}>{paymentNotice}</DismissibleNotice>}
    {order&&<>
      <ol className="checkout-steps order-detail-steps" aria-label="Etapas de compra">
        {checkoutStages.map((label,index)=><li className={index+1===stage?"is-current":index+1<stage?"is-complete":""}
          aria-current={index+1===stage?"step":undefined} key={label}><span>{index+1}</span><span>{label}</span></li>)}
      </ol>
      {order.simulado&&<p className="simulation-banner"><strong>Compra de demostración</strong><span>No genera un cobro real.</span></p>}
      {order.estado==="PAGADO"&&<p className="payment-success" role="status"><strong>Pago aprobado</strong><span>El pedido está confirmado y el inventario fue actualizado.</span></p>}
      <div className="order-detail-grid">
        <div className="order-detail-main">
          <section className="order-panel">
            <div className="order-section-heading"><div><span className="order-eyebrow">{deliveryName(order.entrega)}</span><h2>Información de entrega</h2></div><Badge value={order.estado}/></div>
            <dl className="order-contact"><div><dt>Recibe</dt><dd>{order.nombre_envio}</dd></div><div><dt>Contacto</dt><dd>{order.correo_contacto} · {order.telefono_envio}</dd></div>
              {order.direccion_envio&&<div><dt>Dirección</dt><dd>{order.direccion_envio}{order.referencia_envio&&` · ${order.referencia_envio}`}</dd></div>}</dl>
          </section>
          <section className="order-panel"><div className="order-section-heading"><div><span className="order-eyebrow">Detalle del pedido</span><h2>Productos</h2></div>
            <span>{order.productos.length} {order.productos.length===1?"producto":"productos"}</span></div><OrderProducts products={order.productos}/></section>
          <OrderTimeline order={order}/>
          {!!order.notificaciones.length&&<section className="order-panel"><h2>Actualizaciones</h2><ul className="order-updates">{order.notificaciones.map((notice,index)=><li key={`${notice.fecha_creacion}-${index}`}>
            <strong>{notice.titulo}</strong><span>{notice.mensaje}</span><time dateTime={notice.fecha_creacion}>{date(notice.fecha_creacion)}</time>
          </li>)}</ul></section>}
        </div>
        <aside className="order-detail-side">
          <section className="order-panel order-money-panel"><span className="order-eyebrow">Resumen</span><h2>Importes</h2><OrderTotals value={order}/></section>
          <section className="order-panel"><h2>Pagos</h2>
            {order.intentos.length?<ul className="order-payment-list">{order.intentos.map((attempt)=><li key={attempt.id}>
              <span><strong>{methods[attempt.metodo]??attempt.metodo}</strong><small>{attempt.estado==="APROBADO"||attempt.estado==="RECHAZADO"?"Resultado simulado":"Pago"}</small></span>
              <Badge value={attempt.estado}/><strong>{formatPEN(attempt.monto)}</strong>
            </li>)}</ul>:<p className="order-muted">Aún no hay intentos de pago.</p>}
            {order.permitePago&&availableMethods.length>0&&<form className="order-payment-form" onSubmit={(event)=>{event.preventDefault();void mutate("payment");}}>
              <div className="order-selected-method"><div><span className="order-eyebrow">Medio elegido</span>
                <strong>{methods[availableMethods.includes(method)?method:availableMethods[0]]}</strong></div>
                {canChangeMethod&&!changingMethod&&<button type="button" className="purchase-secondary" onClick={()=>setChangingMethod(true)}>
                  {order.intentos.length?"Cambiar método":"Elegir método"}</button>}</div>
              {changingMethod&&<><PaymentMethodCards value={availableMethods.includes(method)?method:availableMethods[0]}
                onChange={changeMethod} available={availableMethods} disabled={busy}/>
                <button type="button" className="purchase-secondary" disabled={busy} onClick={()=>setChangingMethod(false)}>
                  Usar {methods[method]}</button></>}
              <PaymentOutcomeCards value={result} onChange={setResult} disabled={busy} name={`payment-outcome-${order.id}`}/>
              <button type="submit" className="store-button" disabled={busy}>{busy?"Procesando…":paymentAction[method]??"Continuar al pago"}</button>
              <p className="simulation-note">Entorno de demostración. No se realizará ningún cobro real.</p>
            </form>}
          </section>
          {!!order.transiciones.length&&<section className="order-panel"><h2>Acciones</h2><div className="order-admin-actions">
            {order.transiciones.map((next)=><button type="button" className={next==="CANCELADO"?"purchase-secondary":"store-button"} key={next} disabled={busy}
              onClick={()=>setConfirm(next)}>{next==="CANCELADO"?"Cancelar pedido":`Marcar ${states[next]??next}`}</button>)}
          </div></section>}
        </aside>
      </div>
    </>}
    {confirm&&<section className="order-confirm-inline" role="group" aria-labelledby="order-confirm-title">
      <h2 id="order-confirm-title">Confirmar cambio de pedido</h2><p>¿Confirmas cambiar el estado a <strong>{states[confirm]??confirm}</strong>?</p>
      <div><button type="button" className="store-button" disabled={busy} onClick={()=>void mutate(confirm)}>Confirmar</button>
        <button type="button" className="purchase-secondary" disabled={busy} onClick={()=>setConfirm(null)}>Volver</button></div>
    </section>}
  </section>;
}
