import { scaleLinear } from "d3-scale";
import { formatPEN } from "../utils/formatPEN.js";
import { orderStatusSeries, paymentSeries } from "./dashboardSeries.js";

const month = new Intl.DateTimeFormat("es-PE", { month:"short", year:"2-digit", timeZone:"UTC" });

function ChartHeading({ title, caption }) {
  return <figcaption><strong>{title}</strong><span>{caption}</span></figcaption>;
}

export function DashboardBars({ title, caption, rows, vertical = false, money = false }) {
  const max = Math.max(1, ...rows.map(({ value }) => Number(value)));
  const scale = scaleLinear([0,max],[0,100]);
  const display = (value) => money ? formatPEN(value) : Number(value).toLocaleString("es-PE");
  return <figure className="dashboard-card dashboard-chart">
    <ChartHeading title={title} caption={caption} />
    {rows.length ? <ul className={vertical ? "dashboard-bars is-vertical" : "dashboard-bars"}>
      {rows.map(({ name,value,simulated,color },index) => {
        const amount = display(value);
        const detail = simulated === undefined ? amount : `${amount} · Simulados ${formatPEN(simulated)}`;
        const percentage = scale(Number(value));
        const simulatedWidth = Number(value) > 0 ? Number(simulated ?? 0) / Number(value) * 100 : 0;
        return <li key={name+index} tabIndex={0} aria-label={`${name}: ${detail}`}
          style={{ "--size":`${percentage}%`, "--simulated":`${simulatedWidth}%`, "--bar":color || "#2563eb" }}>
          {vertical && <strong className="dashboard-bar-value" aria-hidden="true">{amount}</strong>}
          <span className="dashboard-bar-name" aria-hidden="true">{name}</span>
          <span className="dashboard-bar-track" aria-hidden="true"><span className="dashboard-bar-fill" /></span>
          {!vertical && <strong className="dashboard-bar-value" aria-hidden="true">{amount}</strong>}
          <span className="dashboard-tooltip" aria-hidden="true">{name}: {detail}</span>
        </li>;
      })}
    </ul> : <p className="dashboard-empty">Sin datos para estos filtros.</p>}
    {rows.some((row) => row.simulated !== undefined) && <div className="dashboard-legend">
      <span><i className="dashboard-sample" />Sin marca de simulación</span>
      <span><i className="dashboard-sample is-simulated" />Simulado</span>
    </div>}
  </figure>;
}

export function MonthlyRevenue({ rows }) {
  return <DashboardBars title="Ingresos por mes" caption="Pagos aprobados · PEN" vertical money rows={rows.map((row) => ({
    name:month.format(new Date(row.periodo+"-01T00:00:00Z")), value:row.aprobado, simulated:row.simulado,
  }))} />;
}

export function PaymentRevenue({ rows }) {
  return <DashboardBars title="Ingresos por método de pago" caption="Pagos aprobados · PEN" vertical money rows={paymentSeries(rows)} />;
}

export function OrderDonut({ rows }) {
  const { total, segments } = orderStatusSeries(rows);
  return <figure className="dashboard-card dashboard-chart">
    <ChartHeading title="Pedidos por estado" caption="Estado actual de los pedidos del periodo" />
    <div className="dashboard-donut-layout">
      <div className="dashboard-donut">
        <svg aria-hidden="true" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="47" fill="none" stroke="#e8edf5" strokeWidth="14" />
          {segments.filter((segment) => segment.value > 0).map(({ id,color,percent,start }) =>
            <circle key={id} cx="60" cy="60" r="47" fill="none" stroke={color} strokeWidth="14" pathLength="100"
              strokeDasharray={`${percent} ${100-percent}`} strokeDashoffset={-start} transform="rotate(-90 60 60)" />)}
        </svg>
        <div className="dashboard-donut-total"><strong>{total.toLocaleString("es-PE")}</strong><span>Pedidos</span></div>
      </div>
      <ul className="dashboard-statuses">
        {segments.map(({ id,name,value,percent,color }) => <li key={id} tabIndex={0} aria-label={`${name}: ${value} pedidos`}>
          <i style={{background:color}} /><span>{name}</span><strong>{value}</strong>
          <span className="dashboard-tooltip" aria-hidden="true">{name} · {percent.toFixed(1)} %</span>
        </li>)}
      </ul>
    </div>
  </figure>;
}
