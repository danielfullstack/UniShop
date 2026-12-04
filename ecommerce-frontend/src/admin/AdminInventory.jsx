import { can } from "./modules.js";
import { useCallback, useRef, useState } from "react";
import { Link,useOutletContext,useSearchParams } from "react-router-dom";
import { adminErrorMessage } from "../services/api/admin.js";
import { useAdminQuery } from "./useAdminQuery.js";

const availability = { AGOTADO: "Agotado", STOCK_BAJO: "Stock bajo", DISPONIBLE: "Disponible" };
const movementTypes = { ENTRADA: "Entrada", SALIDA: "Salida", AJUSTE: "Ajuste por conteo" };
const movementLabels = { REPOSICION: "Reposición", AJUSTE: "Ajuste", DEVOLUCION: "Devolución", VENTA: "Venta" };
const pageParams = (page) => new URLSearchParams({ pagina: page });

function Pagination({ page, meta, setPage }) {
  if (!meta || (meta.paginas <= 1 && page === 1)) return null;
  return <div className="manage-actions manage-pagination">
    <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
    <span>Página {page} de {Math.max(meta.paginas, 1)}</span>
    <button type="button" disabled={page >= meta.paginas} onClick={() => setPage(page + 1)}>Siguiente</button>
  </div>;
}

function QueryState({ query, empty, children }) {
  if (query.loading) return <p role="status">Cargando…</p>;
  if (query.error) return <p role="alert" className="manage-error">{adminErrorMessage(query.error)}{" "}
    <button type="button" onClick={query.refresh}>Reintentar</button></p>;
  if (query.data?.data?.length === 0) return <p>{empty}</p>;
  return children;
}

function ProductInventory({ product, api, onAccessError, onChange,writable }) {
  const [tipo, setType] = useState("ENTRADA");
  const [cantidad, setQuantity] = useState("");
  const [motivo, setReason] = useState("");
  const [version, setVersion] = useState(product.version);
  const [stock, setStock] = useState(product.stock);
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const id = product.id_producto;
  const load = useCallback((signal) => api.movements(id, pageParams(page), signal), [api, id, page]);
  const history = useAdminQuery(load, onAccessError);
  const quantity = Number(cantidad);
  const validQuantity = cantidad !== "" && Number.isInteger(quantity) && quantity <= 2147483647
    && quantity >= (tipo === "AJUSTE" ? 0 : 1);
  const nextStock = tipo === "ENTRADA" ? stock + quantity : tipo === "SALIDA" ? stock - quantity : quantity;
  const canSubmit = validQuantity && nextStock >= 0 && nextStock <= 2147483647
    && nextStock !== stock && motivo.trim() && !saving && !blocked;
  async function submit(event) {
    event.preventDefault();
    if (!canSubmit || inFlight.current || !window.confirm(`¿Registrar el movimiento de ${product.producto}? Stock: ${stock} → ${nextStock}.`)) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = await api.recordMovement(id, { tipo, cantidad: quantity, motivo, version });
      setVersion(result.version);
      setStock(result.stock_nuevo);
      setQuantity("");
      setReason("");
      setMessage("Movimiento registrado.");
      setPage(1);
      history.refresh();
      onChange();
    } catch (failure) {
      onAccessError(failure);
      setError(adminErrorMessage(failure));
      if (failure?.code === "STALE_INVENTORY" || !failure?.status || failure.status >= 500) {
        setBlocked(true);
        history.refresh();
        onChange();
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <section className="manage-editor" aria-label={`Inventario de ${product.producto}`}>
    <h2>{product.producto}</h2>
    {writable && <form onSubmit={submit}>
      <fieldset className="manage-fields" disabled={saving || blocked}>
        <label>Movimiento<select value={tipo} onChange={(event) => setType(event.target.value)}>
          {Object.entries(movementTypes).map(([type, label]) => <option value={type} key={type}>{label}</option>)}
        </select></label>
        <label>{tipo === "AJUSTE" ? "Unidades contadas" : "Cantidad"}<input type="number" step="1"
          min={tipo === "AJUSTE" ? 0 : 1} max="2147483647" required value={cantidad}
          onChange={(event) => setQuantity(event.target.value)} /></label>
        <label className="manage-wide">Motivo<textarea required maxLength={1000} value={motivo}
          onChange={(event) => setReason(event.target.value)} /></label>
      </fieldset>
      <p>Stock actual: {stock}. Stock resultante: {validQuantity ? nextStock : "—"}.</p>
      {validQuantity && nextStock < 0 && <p>La salida supera el stock disponible.</p>}
      <button type="submit" className="manage-primary" disabled={!canSubmit}>{saving ? "Registrando…" : "Registrar movimiento"}</button>
      {error && <p className="manage-error" role="alert">{error}</p>}
      {blocked && <p>Revisa el historial. Vuelve a seleccionar el producto en la tabla para obtener su versión actual.</p>}
      {message && <p className="manage-success" role="status">{message}</p>}
    </form>}
    <h3>Historial</h3>
    <QueryState query={history} empty="Todavía no hay movimientos.">
      <div className="manage-table-scroll inventory-table-scroll" role="region" aria-label="Historial de movimientos" tabIndex={0}>
        <table className="manage-table">
        <thead><tr><th>Fecha</th><th>Tipo</th><th>Anterior</th><th>Nuevo</th><th>Motivo</th><th>Usuario ID</th></tr></thead>
        <tbody>{history.data?.data.map((row) => <tr key={row.id_movimiento}>
          <td>{new Date(row.fecha_movimiento).toLocaleString("es-PE")}</td><td>{movementLabels[row.tipo_movimiento]}</td>
          <td>{row.stock_anterior}</td><td>{row.stock_nuevo}</td><td>{row.motivo}</td><td>{row.id_usuario ?? "—"}</td>
        </tr>)}</tbody>
      </table></div>
      <Pagination page={page} meta={history.data?.meta} setPage={setPage} />
    </QueryState>
  </section>;
}

export default function AdminInventory() {
  const { api, onAccessError,grants } = useOutletContext();
  const [searchParams]=useSearchParams();
  const target=searchParams.get("producto");
  const productId=/^[1-9]\d{0,9}$/.test(target ?? "") && Number(target)<=2147483647 ? target : "";
  const [search, setSearch] = useState("");
  const [queryText, setQueryText] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [alertPage, setAlertPage] = useState(1);
  const [selection, setSelection] = useState(null);
  const load = useCallback((signal) => {
    const params = pageParams(page);
    if (productId) params.set("producto",productId);
    if (queryText) params.set("q", queryText);
    if (filter) params.set("disponibilidad", filter);
    return api.inventory(params, signal);
  }, [api, queryText, filter, page, productId]);
  const loadAlerts = useCallback((signal) => api.stockAlerts(pageParams(alertPage), signal), [api, alertPage]);
  const list = useAdminQuery(load, onAccessError);
  const summary = useAdminQuery(api.inventorySummary, onAccessError);
  const alerts = useAdminQuery(loadAlerts, onAccessError);
  const refresh = () => { list.refresh(); summary.refresh(); alerts.refresh(); };

  return <section className="manage-card inventory-card">
    <h1>Inventario</h1>
    {productId && <p>Producto #{productId} · <Link to="/admin/inventario">Ver todo el inventario</Link></p>}
    <QueryState query={summary}>
      {summary.data && <dl className="manage-fields inventory-summary">
        {Object.entries({ productos: "Productos", unidades: "Unidades", disponibles: "Disponibles",
          stock_bajo: "Stock bajo", agotados: "Agotados", alertas_activas: "Alertas activas" }).map(([key, label]) =>
          <div key={key}><dt>{label}</dt><dd>{summary.data[key]}</dd></div>)}
      </dl>}
    </QueryState>
    <form className="manage-filters" onSubmit={(event) => {
      event.preventDefault();
      setQueryText(search.trim());
      setPage(1);
    }}>
      <label>Nombre, SKU o categoría<input value={search} maxLength={150} onChange={(event) => setSearch(event.target.value)} /></label>
      <label>Disponibilidad<select value={filter} onChange={(event) => { setFilter(event.target.value); setPage(1); }}>
        <option value="">Todas</option>
        {Object.entries(availability).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <button type="submit">Buscar</button>
    </form>
    <QueryState query={list} empty="No hay productos para estos filtros.">
      <div className="manage-table-scroll inventory-table-scroll" role="region" aria-label="Productos de inventario" tabIndex={0}>
        <table className="manage-table">
        <thead><tr><th>Acción</th><th>Producto</th><th>Categoría</th><th>Stock</th><th>Mínimo</th><th>Disponibilidad</th></tr></thead>
        <tbody>{list.data?.data.map((row) => <tr key={row.id_producto}>
          <td><button type="button" onClick={() => setSelection((previous) => ({
            product: row, revision: (previous?.revision ?? 0) + 1,
          }))}>Gestionar<span className="inventory-sr-only"> {row.producto}</span></button></td>
          <th scope="row">{row.producto}<small>{row.sku}</small></th><td>{row.categoria}</td>
          <td>{row.stock}</td><td>{row.stock_minimo}</td><td>{availability[row.disponibilidad]}</td>
        </tr>)}</tbody>
      </table></div>
    </QueryState>
    <Pagination page={page} meta={list.data?.meta} setPage={setPage} />
    {selection && <ProductInventory key={selection.revision} product={selection.product}
      api={api} onAccessError={onAccessError} onChange={refresh} writable={can(grants,"inventario.ajustar")} />}
    <h2>Alertas activas</h2>
    <QueryState query={alerts} empty="No hay alertas activas en esta página.">
      <div className="manage-table-scroll inventory-table-scroll" role="region" aria-label="Alertas de inventario" tabIndex={0}>
        <table className="manage-table">
          <thead><tr><th>Producto</th><th>Alerta</th><th>Stock detectado</th><th>Mínimo</th></tr></thead>
          <tbody>{alerts.data?.data.map((row) => <tr key={row.id_alerta}>
            <th scope="row">{row.nombre}<small>{row.sku}</small></th><td>{row.mensaje}</td>
            <td>{row.stock_detectado}</td><td>{row.stock_minimo}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </QueryState>
    <Pagination page={alertPage} meta={alerts.data?.meta} setPage={setAlertPage} />
  </section>;
}
