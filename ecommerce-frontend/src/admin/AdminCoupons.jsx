import { can } from "./modules.js";
import { useCallback, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { adminErrorMessage } from "../services/api/admin.js";
import { formatPEN } from "../utils/formatPEN.js";
import { useAdminQuery } from "./useAdminQuery.js";
import "./AdminCoupons.css";

const types = { PORCENTAJE:"Porcentaje", MONTO_FIJO:"Monto fijo", ENVIO_GRATIS:"Envío gratis" };
const states = { ACTIVO:"Activo", INACTIVO:"Inactivo", PROGRAMADO:"Programado", VENCIDO:"Vencido" };
const local = new Intl.DateTimeFormat("sv-SE",{
  timeZone:"America/Lima",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",
});
const inputDate = (value) => value ? local.format(new Date(value)).replace(" ","T") : "";
const timestamp = (value,previous) => !value ? null
  : value===inputDate(previous) ? previous : `${value.length===16 ? value+":00" : value}-05:00`;
const showDate = (value) => value ? inputDate(value).replace("T"," ").slice(0,16) : "Sin fin";
const discount = (coupon) => coupon.tipo_descuento==="ENVIO_GRATIS" ? types.ENVIO_GRATIS :
  coupon.tipo_descuento==="PORCENTAJE" ? `${Number(coupon.valor)} %` : formatPEN(coupon.valor);

function CouponForm({ coupon,busy,onSave,onCancel }) {
  const [type,setType]=useState(coupon.tipo_descuento ?? "PORCENTAJE");
  const [value,setValue]=useState(coupon.valor ?? "");
  return <form className="manage-editor manage-form" onSubmit={(event)=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    onSave({
      codigo:data.get("codigo"),nombre:data.get("nombre"),descripcion:data.get("descripcion").trim() || null,
      tipo_descuento:type,valor:type==="ENVIO_GRATIS" ? "0" : value,compra_minima:data.get("compra_minima"),
      fecha_inicio:timestamp(data.get("inicio"),coupon.fecha_inicio),fecha_fin:timestamp(data.get("fin"),coupon.fecha_fin),
      activo:data.has("activo"),...(coupon.id && {version:coupon.version}),
    });
  }}>
    <h2>{coupon.id ? `Editar ${coupon.codigo}` : "Nuevo cupón"}</h2>
    <fieldset className="manage-fields" disabled={busy}>
      <label>Código<input name="codigo" required maxLength={50} readOnly={coupon.pedidos>0} defaultValue={coupon.codigo ?? ""} /></label>
      <label>Nombre<input name="nombre" required maxLength={100} defaultValue={coupon.nombre ?? ""} /></label>
      {coupon.pedidos>0 && <p className="manage-wide">El código está asociado a pedidos. Puedes editar las condiciones de futuros usos.</p>}
      <label>Tipo de descuento<select value={type} onChange={(event)=>setType(event.target.value)}>
        {Object.entries(types).map(([key,label])=><option value={key} key={key}>{label}</option>)}
      </select></label>
      {type!=="ENVIO_GRATIS" && <label>{type==="PORCENTAJE" ? "Porcentaje (%)" : "Monto (PEN)"}
        <input type="number" step=".01" min=".01" max={type==="PORCENTAJE" ? "100" : "9999999999.99"} required
          value={value} onChange={(event)=>setValue(event.target.value)} />
      </label>}
      <label>Compra mínima (PEN)<input name="compra_minima" type="number" min="0" max="9999999999.99" step=".01" required
        defaultValue={coupon.compra_minima ?? "0"} /></label>
      <label>Inicio (hora de Lima)<input name="inicio" type="datetime-local" step="1" required
        defaultValue={inputDate(coupon.fecha_inicio ?? new Date())} /></label>
      <label>Fin opcional (hora de Lima)<input name="fin" type="datetime-local" step="1" defaultValue={inputDate(coupon.fecha_fin)} /></label>
      <label className="coupon-activation"><input type="checkbox" name="activo" defaultChecked={coupon.activo ?? false} /> Habilitado para checkout durante la vigencia</label>
      <label className="manage-wide">Descripción<textarea name="descripcion" maxLength={2000} defaultValue={coupon.descripcion ?? ""} /></label>
    </fieldset>
    <div className="manage-actions">
      <button type="submit" className="manage-primary" disabled={busy}>{busy ? "Guardando…" : "Guardar cupón"}</button>
      <button type="button" disabled={busy} onClick={onCancel}>Cancelar</button>
    </div>
  </form>;
}

export default function AdminCoupons() {
  const {api,onAccessError,grants}=useOutletContext();
  const writable=can(grants,"cupones.gestionar");
  const [filters,setFilters]=useState({});
  const [page,setPage]=useState(1);
  const [editor,setEditor]=useState(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [confirm,setConfirm]=useState(null);
  const load=useCallback((signal)=>api.coupons(new URLSearchParams({...filters,pagina:page}),signal),[api,filters,page]);
  const query=useAdminQuery(load,onAccessError);
  const edit=(coupon)=>{ setEditor(coupon);setError("");setNotice("");setConfirm(null); };
  async function mutate(operation,success) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved=await operation();
      setNotice(success(saved));
      setEditor(null);
      setConfirm(null);
      query.refresh();
    } catch (failure) {
      onAccessError(failure);
      setError(adminErrorMessage(failure));
      if (["STALE_VERSION","COUPON_CODE_IN_USE"].includes(failure?.code)) {
        setConfirm(null);
        setEditor(null);
        query.refresh();
      }
    } finally { setBusy(false); }
  }

  return <section className="manage-card coupon-page">
    <header className="manage-title">
      <div><h1>Cupones</h1><p>Gestiona descuentos y consulta su rendimiento en pedidos pagados.</p></div>
      {writable && <button className="manage-primary" type="button" disabled={busy} onClick={()=>edit({})}>Nuevo cupón</button>}
    </header>
    {notice && <p role="status" className="manage-success">{notice}</p>}
    {error && <p role="alert" className="manage-error">{error}</p>}
    {editor && <CouponForm key={editor.id ?? "new"} coupon={editor} busy={busy} onCancel={()=>edit(null)}
      onSave={(body)=>mutate(()=>api.saveCoupon(editor.id,body),(saved)=>`Cupón ${saved.codigo} guardado.`)} />}
    <form className="coupon-filters" onSubmit={(event)=>{
      event.preventDefault();
      setFilters(Object.fromEntries([...new FormData(event.currentTarget)].filter(([,value])=>value.trim())));
      setPage(1);
    }} onReset={()=>{setFilters({});setPage(1);}}>
      <label>Buscar por código o nombre<input type="search" name="q" maxLength={100} /></label>
      <label>Estado<select name="estado"><option value="">Todos</option>
        {Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Tipo<select name="tipo"><option value="">Todos</option>
        {Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <button type="submit" className="manage-primary">Buscar</button>
      <button type="reset">Limpiar</button>
    </form>
    {confirm && <div className="manage-editor" role="group" aria-label="Confirmar cambio de estado">
      <p>¿{confirm.activo ? "Desactivar" : "Activar"} {confirm.codigo}?</p>
      <div className="manage-actions">
        <button type="button" className="manage-primary" disabled={busy} onClick={()=>mutate(
          ()=>api.setCouponState(confirm.id,{activo:!confirm.activo,version:confirm.version}),
          (saved)=>`Cupón ${saved.codigo} ${saved.activo ? "habilitado" : "desactivado"}.`)}>Confirmar</button>
        <button type="button" disabled={busy} onClick={()=>setConfirm(null)}>Cancelar</button>
      </div>
    </div>}
    {query.loading && <p role="status">Cargando cupones…</p>}
    {query.error && <div className="manage-actions"><p role="alert">{adminErrorMessage(query.error)}</p>
      <button type="button" onClick={query.refresh}>Reintentar</button></div>}
    {query.data && <>
      <p className="coupon-caption">Vigencia en America/Lima. Los usos contabilizan pedidos con pago aprobado e incluyen operaciones simuladas.</p>
      {!query.data.items.length ? <p>No se encontraron cupones.</p> :
        <div className="manage-table-scroll" tabIndex={0} role="region" aria-label="Tabla de cupones">
          <table className="manage-table coupon-table">
            <thead><tr><th scope="col">Código y nombre</th><th scope="col">Descuento</th><th scope="col">Vigencia</th>
              <th scope="col">Estado</th><th scope="col">Rendimiento histórico</th><th scope="col">Acciones</th></tr></thead>
            <tbody>{query.data.items.map((coupon)=><tr key={coupon.id}>
              <th scope="row">{coupon.codigo}<small>{coupon.nombre}</small></th>
              <td>{discount(coupon)}<small>Mínimo {formatPEN(coupon.compra_minima)}</small></td>
              <td>{showDate(coupon.fecha_inicio)}<small>{showDate(coupon.fecha_fin)}</small></td>
              <td><span className={`coupon-state is-${coupon.estado.toLowerCase()}`}>{states[coupon.estado]}</span></td>
              <td><strong>{coupon.usos} usos</strong><small>{coupon.pedidos} pedidos asociados</small>
                <small>{formatPEN(coupon.descuentos)} de descuento</small>
                <small>{formatPEN(coupon.aprobado)} aprobado</small>
                <small>{formatPEN(coupon.simulado)} simulado</small>
              </td>
              <td>{writable && <div className="coupon-row-actions">
                <button type="button" disabled={busy} aria-label={`Editar ${coupon.codigo}`} onClick={()=>edit(coupon)}>Editar</button>
                <button type="button" disabled={busy} onClick={()=>{setConfirm(coupon);setEditor(null);}}
                  aria-label={`${coupon.activo ? "Desactivar" : "Activar"} ${coupon.codigo}`}>
                  {coupon.activo ? "Desactivar" : "Activar"}</button>
              </div>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      <nav className="manage-actions coupon-pages" aria-label="Páginas de cupones">
        <button type="button" disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" disabled={!query.data.siguiente} onClick={()=>setPage(page+1)}>Siguiente</button>
      </nav>
    </>}
  </section>;
}
