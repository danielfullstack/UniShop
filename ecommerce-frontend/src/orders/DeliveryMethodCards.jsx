import StoreIcon from '../store/StoreIcon.jsx';
import { formatPEN } from '../utils/formatPEN.js';

const choices = [
  { value: 'DELIVERY', title: 'Delivery a domicilio', description: 'Recibe tu pedido en la dirección indicada.', icon: 'truck' },
  { value: 'RECOJO_EN_TIENDA', title: 'Recojo en tienda', description: 'Te avisaremos cuando esté listo para recoger.', icon: 'store' },
];

export function DeliveryMethodCards({ value, onChange, available, fee, disabled = false }) {
  return <fieldset className="delivery-methods" disabled={disabled}>
    <legend>Método de entrega</legend>
    <div className="delivery-method-grid">{choices.map((choice) => {
      const enabled = choice.value === 'RECOJO_EN_TIENDA' || available;
      return <label key={choice.value} className="delivery-method" data-selected={value === choice.value}
        data-disabled={!enabled}>
        <input type="radio" name="delivery-method" value={choice.value} checked={value === choice.value}
          disabled={!enabled} onChange={() => onChange(choice.value)} />
        <StoreIcon name={choice.icon} size={22} />
        <span className="delivery-method-copy"><strong>{choice.title}</strong><small>{choice.description}</small>
          <b className={choice.value === 'RECOJO_EN_TIENDA' ? 'delivery-free' : ''}>
            {choice.value === 'RECOJO_EN_TIENDA' ? 'Gratis' : enabled ? `${formatPEN(fee)} · tarifa de demostración` : 'No disponible en este entorno'}
          </b>
        </span>
        <span className="delivery-method-indicator" aria-hidden="true" />
      </label>;
    })}</div>
  </fieldset>;
}
