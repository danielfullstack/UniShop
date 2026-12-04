import { useContext, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { usePurchase } from "../purchase/purchaseContext.js";
import { formatPEN } from "../utils/formatPEN.js";
import { getOrder, orderError, sendOrder } from "./orderApi.js";

import { OrderTotals } from "./OrderTotals.jsx";
import { formatCartQuantity } from "../purchase/formatCartQuantity.js";
import { PaymentMethodCards } from "./PaymentMethodCards.jsx";
import { checkoutStages,paymentMethodStorageKey } from "./orderPresentation.js";
import { DeliveryMethodCards } from "./DeliveryMethodCards.jsx";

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
  const [notice,setNotice]=useState("");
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
      await navigate(`/pedidos/${order.id}`,{ replace:true });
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
        const summary=await sendOrder(apiUser,"/checkout/cotizar",data);
        setQuote(summary);
        setNotice("Importe y disponibilidad verificados por UniShop.");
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
        const selectedMethod=method||options.metodos[0];
        sessionStorage.setItem(paymentMethodStorageKey(apiUser.uid,order.id),selectedMethod);
        await navigate(`/pedidos/${order.id}`,{ replace: true,state: { method: selectedMethod } });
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
  const field = (name,label,extra = {}) => <label className="checkout-field">{label}
    <input {...extra} value={contact[name]} onChange={(event) => {
      const value = event.target.value;
      setContact((current) => ({ ...current,[name]: value }));
      if (name === "cupon") setQuote(null);
    }} />
  </label>;

  return <div className="store-shell purchase-page order-page checkout-page">
    <header className="purchase-heading checkout-heading"><div><span className="order-eyebrow">UniShop</span><h1>Revisa y paga tu compra</h1>
      <p>El importe se confirma antes de continuar.</p></div><Link to="/carrito">Volver al carrito</Link></header>
    {options?.habilitado && <p className="simulation-banner"><strong>Compra de demostración</strong>
      <span>Todos los pagos son simulados. No se solicitarán datos bancarios ni se realizará ningún cobro.</span></p>}
    <ol className="checkout-steps" aria-label="Etapas de compra">
      {checkoutStages.map((stage,index)=>{
        const contactComplete=Boolean(contact.nombre.trim()&&contact.correo.trim()&&contact.telefono.trim());
        const current=quote?3:contactComplete?2:1;
        const step=index+1;
        return <li className={step===current?"is-current":step<current?"is-complete":""}
          aria-current={step===current?"step":undefined} key={stage}>
          <span>{index+1}</span><span>{stage}</span>
        </li>;
      })}
    </ol>
    {notice && <p className="order-notice" role="status">{notice}<button type="button" aria-label="Cerrar aviso" onClick={()=>setNotice("")}>×</button></p>}
    {error && <p role="alert" className="purchase-notice purchase-error">{error}</p>}
    {pendingAttempt && <div className="purchase-notice">
      <p>Hay un intento anterior por comprobar.</p>
      <button type="button" className="purchase-secondary" disabled={busy} onClick={recover}>Recuperar pedido</button>
      {" "}<Link to="/pedidos">Revisar mis pedidos</Link>
    </div>}
    {!options && !error && <p role="status">Consultando opciones…</p>}
    {options && !options.habilitado && <p>La compra simulada no está habilitada en este entorno.</p>}
    {options?.habilitado && <form className="purchase-layout" onSubmit={submit}>
      <div className="checkout-form-column">
        <section className="purchase-summary order-fields checkout-section">
        <h2>Datos de contacto</h2>
        {field("nombre","Nombre completo",{ required: true,maxLength:150,autoComplete:"name" })}
        {field("correo","Correo",{ required: true,type:"email",maxLength:255,autoComplete:"email" })}
        {field("telefono","Teléfono",{ required: true,type:"tel",maxLength:15,autoComplete:"tel",pattern:"[+0-9 \\-]{6,15}" })}
        </section>
        <section className="purchase-summary checkout-section">
          <DeliveryMethodCards value={delivery} onChange={(next)=>{setDelivery(next);setQuote(null);}}
            available={options.delivery} fee={options.tarifaDelivery} />
        {delivery === "DELIVERY" && <>
          {field("direccion","Dirección",{ required:true,maxLength:400,autoComplete:"street-address" })}
          {field("referencia","Referencia",{ maxLength:250 })}
          <p className="checkout-muted">La tarifa indicada es de demostración; el total final lo calcula UniShop.</p>
        </>}
        </section>
        <section className="purchase-summary checkout-section">
          {options.metodos.length ? <PaymentMethodCards value={method||options.metodos[0]} onChange={setMethod} available={options.metodos} />
            : <p role="status">No hay métodos de pago habilitados.</p>}
        </section>
      </div>
      <aside className="purchase-summary checkout-review">
        <span className="order-eyebrow">Resumen</span><h2>Tu compra</h2>
        {quote ? <>
          <ul>{quote.items.map((line) => <li key={line.id}>{line.cantidad} × {line.producto.nombre} · {formatPEN(line.precio)}</li>)}</ul>
          {field("cupon","Cupón de descuento",{ maxLength:50,autoComplete:"off",placeholder:"Ingresa tu código" })}
          <OrderTotals value={quote} />
        </> : <>
          <p>{cartLoading ? "Cargando el carrito…" : `${formatCartQuantity(cartCount)} en el carrito`}</p>
          {field("cupon","Cupón de descuento",{ maxLength:50,autoComplete:"off",placeholder:"Ingresa tu código" })}
        </>}
        <button type="submit" className="store-button" disabled={busy || !cartCount || !options.metodos.length || cartLoading}>
          {busy ? "Procesando…" : quote ? "Continuar al pago simulado" : "Revisar compra"}
        </button>
        <p><Link to="/pedidos">Mis pedidos</Link></p>
      </aside>
    </form>}
  </div>;
}
