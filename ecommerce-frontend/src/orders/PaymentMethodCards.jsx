import { methods } from "./orderApi.js";

const descriptions={
  STRIPE_SIMULADO:"Tarjeta",
  PAYPAL_SIMULADO:"Cuenta digital",
  YAPE_SIMULADO:"Pago móvil",
};

export function PaymentMethodCards({ value,onChange,available=Object.keys(methods),disabled=false }) {
  return <fieldset className="payment-methods" disabled={disabled}>
    <legend>Selecciona tu método de pago</legend>
    <div className="payment-method-grid">{available.map((method)=>
      <label className={`payment-method payment-method--${method.split("_")[0].toLowerCase()}`} key={method} data-selected={value===method}>
        <input type="radio" name="payment-method" value={method} checked={value===method}
          onChange={()=>onChange(method)} />
        <span className="payment-method-brand">{methods[method]??method}</span>
        <span className="payment-method-description">{descriptions[method]??"Pago simulado"}</span>
        <span className="payment-method-indicator" aria-hidden="true" />
      </label>)}</div>
  </fieldset>;
}

export function PaymentOutcomeCards({ value,onChange,disabled=false,name="payment-outcome" }) {
  return <fieldset className="payment-outcomes" disabled={disabled}>
    <legend>Resultado de demostración</legend>
    <div>{[["approved","Pago aprobado","El intento se aprobará"],["rejected","Pago rechazado","El intento será rechazado"]].map(([id,title,description])=><label key={id}>
      <input type="radio" name={name} value={id} checked={value===id} onChange={()=>onChange(id)} />
      <span><strong>{title}</strong><small>{description}</small></span>
    </label>)}</div>
  </fieldset>;
}
