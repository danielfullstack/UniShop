import { useContext,useEffect,useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext.jsx';
import { getOrder,orderError } from '../orders/orderApi.js';
import { orderReference } from '../orders/orderPresentation.js';
import { AccountLayout } from './AccountLayout.jsx';

const typeNames={PEDIDO_CONFIRMADO:'Compra registrada',PAGO_APROBADO:'Pago aprobado',PAGO_RECHAZADO:'Pago rechazado',ESTADO_PEDIDO:'Actualización de tu compra'};
const localDate=(value)=>new Intl.DateTimeFormat('es-PE',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Lima'}).format(new Date(value));

export default function CustomerNotifications() {
  const {apiUser}=useContext(AuthContext);
  const [read,setRead]=useState('all');
  const [page,setPage]=useState(1);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    const query=new URLSearchParams({pagina:String(page),...(read!=='all'&&{leida:read})});
    setLoading(true);setError('');
    getOrder(apiUser,'/notificaciones',controller.signal,query).then(setResult,(failure)=>{
      if(!controller.signal.aborted)setError(orderError(failure));
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[apiUser,page,read,retry]);
  function filter(value){setRead(value);setPage(1);}
  return <AccountLayout title="Notificaciones">
    <section className="account-panel customer-notification-panel">
      <div className="account-section-title"><div><span className="account-eyebrow">Actividad de tu cuenta</span>
        <h2>Actualizaciones de tus compras</h2><p>Solo aparecen notificaciones asociadas a tus propios pedidos.</p></div>
        <label className="account-filter">Estado
          <select value={read} onChange={(event)=>filter(event.target.value)}>
            <option value="all">Todas</option><option value="false">No leídas</option><option value="true">Leídas</option>
          </select>
        </label>
      </div>
      {loading&&<p role="status" className="account-muted">Cargando notificaciones…</p>}
      {error&&<div className="account-feedback account-feedback--error" role="alert">{error}
        <button type="button" onClick={()=>setRetry((value)=>value+1)}>Reintentar</button></div>}
      {!loading&&!error&&result&&(!result.items.length?<div className="account-empty"><h3>No hay notificaciones</h3>
        <p>Cuando haya actualizaciones de tus compras, las verás aquí.</p></div>:
        <ul className="customer-notification-list">{result.items.map((notice)=><li key={notice.id} className={!notice.leida?'is-unread':''}>
          <div className="customer-notification-icon" aria-hidden="true">{notice.leida?'✓':'•'}</div>
          <div className="customer-notification-copy"><div><strong>{typeNames[notice.tipo]??notice.titulo}</strong>
            <span className="customer-notification-read">{notice.leida?'Leída':'No leída'}</span></div>
            <p>{notice.mensaje}</p><time dateTime={notice.fecha_creacion}>{localDate(notice.fecha_creacion)}</time>
            {notice.id_pedido&&<Link to={`/pedidos/${notice.id_pedido}`}>Ver {orderReference(notice.id_pedido)}</Link>}
          </div>
        </li>)}</ul>)}
      {result&&result.items.length>0&&<nav className="account-pagination" aria-label="Páginas de notificaciones">
        <button type="button" className="purchase-secondary" disabled={page===1||loading} onClick={()=>setPage((value)=>value-1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" className="purchase-secondary" disabled={!result.siguiente||loading} onClick={()=>setPage((value)=>value+1)}>Siguiente</button>
      </nav>}
    </section>
  </AccountLayout>;
}
