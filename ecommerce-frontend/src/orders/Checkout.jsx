import { useContext, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { usePurchase } from "../purchase/purchaseContext.js";
import { formatPEN } from "../utils/formatPEN.js";
import { getOrder, methods, orderError, sendOrder } from "./orderApi.js";

import { OrderTotals } from "./OrderTotals.jsx";

export default function Checkout() {
  const { apiUser, user } = useContext(AuthContext);
  const { refresh, cartCount, cartLoading } = usePurchase();
  const navigate = useNavigate();
  const inFlight = useRef(false);
  const [options,setOptions] = useState(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [quote,setQuote] = useState(null);
  const [delivery,setDelivery] = useState("RECOJO_EN_TIENDA");
  const [contact,setContact] = useState(() => ({
    nombre: user.displayName || "", correo: user.email || "", telefono: user.telefono || "",
    direccion: "", referencia: "", cupon: "",
  }));
  const [method,setMethod] = useState("");
  const recoverySlot = `unishop:order-attempt:${apiUser.uid}`;
  const [pendingAttempt,setPendingAttempt] = useState(() => Boolean(sessionStorage.getItem(recoverySlot)));

  useEffect(() => {
    const controller = new AbortController();
    getOrder(apiUser,"/checkout",controller.signal).then(setOptions,(failure) => {
      if (!controller.signal.aborted) setError(orderError(failure));
    });
    return () => controller.abort();
  },[apiUser]);

  async function recover(event) {
    event.preventDefault();
    try {
      const order = await sendOrder(apiUser,"/checkout/recuperar",{ clave:sessionStorage.getItem(recoverySlot) });
      sessionStorage.removeItem(recoverySlot);
      navigate(`/pedidos/${order.id}`,{ replace:true });
    } catch (failure) {
      setError(failure.status === 404
        ? "Aún no encontramos el pedido. Al confirmar de nuevo conservarás la misma clave de intento."
        : orderError(failure));
    }
  }

  const selection = () => ({ entrega: delivery, ...(contact.cupon.trim() && { cupon: contact.cupon.trim() }) });
  async function submit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const data = selection();
    try {
      if (!quote) {
        setQuote(await sendOrder(apiUser,"/checkout/cotizar",data));
      } else {
        const body = { ...data, huella: quote.huella, nombre: contact.nombre.trim(),
          correo: contact.correo.trim().toLowerCase(), telefono: contact.telefono.trim(),
          ...(delivery === "DELIVERY" && { direccion: contact.direccion.trim(), referencia: contact.referencia.trim() }),
        };
        const key = sessionStorage.getItem(recoverySlot) || crypto.randomUUID();
        sessionStorage.setItem(recoverySlot,key);
        setPendingAttempt(true);
        const order = await sendOrder(apiUser,"/pedidos",{ ...body, clave: key });
        sessionStorage.removeItem(recoverySlot);
        setPendingAttempt(false);
        navigate(`/pedidos/${order.id}`,{ replace: true,state: { method: method || options.metodos[0] } });
        void refresh();
      }
    } catch (failure) {
      if (failure.code === "QUOTE_CHANGED") setQuote(null);
      setError(orderError(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const field = (name,label,extra = {}) => <label>{label}
    <input {...extra} value={contact[name]} onChange={(event) => {
      const value = event.target.value;
      setContact((current) => ({ ...current,[name]: value }));
      if (name === "cupon") setQuote(null);
    }} />
  </label>;

  return <div className="store-shell purchase-page">
    <header className="purchase-heading"><div><h1>Confirmar compra</h1>
      <p>Simulación sin cobros ni datos bancarios.</p></div><Link to="/carrito">Volver al carrito</Link></header>
    {error && <p role="alert" className="purchase-notice purchase-error">{error}</p>}
    {pendingAttempt && <div className="purchase-notice">
      <p>Hay un intento anterior por comprobar.</p>
      <button type="button" className="purchase-secondary" disabled={busy} onClick={recover}>Recuperar pedido</button>
      {" "}<Link to="/pedidos">Revisar mis pedidos</Link>
    </div>}
    {!options && !error && <p role="status">Consultando opciones…</p>}
    {options && !options.habilitado && <p>La compra simulada no está habilitada en este entorno.</p>}
    {options?.habilitado && <form className="purchase-layout" onSubmit={submit}>
      <div className="purchase-summary order-fields">
        <h2>Contacto y entrega</h2>
        {field("nombre","Nombre completo",{ required: true,maxLength:150,autoComplete:"name" })}
        {field("correo","Correo",{ required: true,type:"email",maxLength:255,autoComplete:"email" })}
        {field("telefono","Teléfono",{ required: true,type:"tel",maxLength:15,autoComplete:"tel",pattern:"[+0-9 \\-]{6,15}" })}
        <label>Entrega<select value={delivery} onChange={(event) => { setDelivery(event.target.value); setQuote(null); }}>
          <option value="RECOJO_EN_TIENDA">Recojo en tienda</option>
          <option value="DELIVERY" disabled={!options.delivery}>Delivery simulado</option>
        </select></label>
        {delivery === "DELIVERY" && <>
          {field("direccion","Dirección",{ required:true,maxLength:400,autoComplete:"street-address" })}
          {field("referencia","Referencia",{ maxLength:250 })}
          <p>Tarifa configurada para la simulación.</p>
        </>}
        {field("cupon","Cupón opcional",{ maxLength:50 })}
        <label>Método de pago simulado<select value={method || options.metodos[0] || ""} onChange={(event) => setMethod(event.target.value)}>
          {!options.metodos.length && <option value="">Sin métodos habilitados</option>}
          {options.metodos.map((id) => <option key={id} value={id}>{methods[id]}</option>)}
        </select></label>
      </div>
      <aside className="purchase-summary">
        <h2>Resumen de compra</h2>
        {quote ? <>
          <ul>{quote.items.map((line) => <li key={line.id}>{line.cantidad} × {line.producto.nombre} · {formatPEN(line.precio)}</li>)}</ul>
          <OrderTotals value={quote} />
        </> : <p>{cartLoading ? "Cargando el carrito…" : `${cartCount} unidades en el carrito`}</p>}
        <button className="store-button" disabled={busy || !cartCount || !options.metodos.length || cartLoading}>
          {busy ? "Procesando…" : quote ? "Confirmar pedido simulado" : "Revisar importe"}
        </button>
        <p><Link to="/pedidos">Mis pedidos</Link></p>
      </aside>
    </form>}
  </div>;
}
