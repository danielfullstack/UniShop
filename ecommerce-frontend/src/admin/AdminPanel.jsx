import { useCallback, useContext, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { adminErrorMessage, createAdminApi } from "../services/api/admin.js";
import { useAdminNotifications } from "./useAdminNotifications.js";
import { adminGroups } from "./modules.js";
import StoreBrand from "../store/StoreBrand.jsx";
import StoreIcon from "../store/StoreIcon.jsx";
import "./AdminPanel.css";

export default function AdminPanel() {
  const { pathname } = useLocation();
  const { user, apiUser, logout, retryProfile } = useContext(AuthContext);
  const current = adminGroups.flatMap(([, items])=>items).find(([path])=>`/admin/${path}`===pathname.replace(/\/$/,"") || (path==="clientes" && /^\/admin\/clientes\/\d+/.test(pathname)));
  const menuButton = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accessError, setAccessError] = useState(null);
  const noticeAllowed=user?.role==="ADMINISTRADOR";
  const api = useMemo(() => createAdminApi(apiUser), [apiUser]);
  const onAccessError = useCallback((error) => {
    if ([401, 403].includes(error?.status) ||
        ["auth/user-token-expired", "auth/user-disabled", "auth/invalid-user-token"].includes(error?.code)) {
      setAccessError(error?.status ? error : { status: 401 });
    }
  }, []);

  const {noticeCount,refreshNotifications}=useAdminNotifications(api,onAccessError,noticeAllowed);

  if (accessError) {
    return (
      <section className="manage-access manage-card">
        <h1>Acceso administrativo</h1>
        <p role="alert">{adminErrorMessage(accessError)}</p>
        <div className="manage-actions">
          <button className="manage-primary" type="button" onClick={() => retryProfile({ checkEmail: true })}>Verificar sesión</button>
          <button type="button" onClick={logout}>Cerrar sesión</button>
        </div>
      </section>
    );
  }

  return (
    <div className="manage-shell" onKeyDown={(event)=>{
      if(event.key==="Escape" && menuOpen) { setMenuOpen(false); menuButton.current?.focus(); }
    }}>
      <header className="manage-header">
        <div className="manage-brand"><StoreBrand /><span>Administración</span></div>
        <div className="manage-header-actions">
          <div className="manage-identity"><strong>{user?.displayName || "Administrador"}</strong><span>{user?.email}</span></div>
          {noticeAllowed && <Link to="/admin/notificaciones" className="manage-notification-bell"
            aria-label={noticeCount===null ? "Notificaciones" : `Notificaciones, ${noticeCount} sin leer`}>
            <StoreIcon name="bell" size={21} />
            {noticeCount>0 && <span aria-hidden="true">{noticeCount>99 ? "99+" : noticeCount}</span>}
          </Link>}
          <button type="button" onClick={logout}>Cerrar sesión</button>
          <button type="button" className="manage-menu-toggle" ref={menuButton} aria-expanded={menuOpen} aria-controls="manage-nav"
            onClick={() => setMenuOpen((open) => !open)}><StoreIcon name="menu" size={18} />{menuOpen ? "Cerrar menú" : "Menú"}</button>
        </div>
      </header>
      <div className="manage-layout">
        <aside id="manage-nav" className={menuOpen ? "manage-nav is-open" : "manage-nav"}>
          <nav aria-label="Módulos administrativos">
            {adminGroups.map(([title,items])=><div className="manage-nav-group" key={title}>
              <h2>{title}</h2>
              {items.map(([path,label,icon])=><NavLink key={path} to={"/admin/"+path} end onClick={()=>setMenuOpen(false)}>
                <StoreIcon name={icon} size={19} /><span>{label}</span>
              </NavLink>)}
            </div>)}
          </nav>
        </aside>
        <div className="manage-content">
          {current && <nav className="manage-breadcrumb" aria-label="Ruta administrativa"><Link to="/admin">Administración</Link>
            <StoreIcon name="chevron" size={14} /><span aria-current="page">{current[1]}</span></nav>}
          <Outlet context={{api,onAccessError,noticeCount,refreshNotifications,grants:user?.role}} />
        </div>
      </div>
    </div>
  );
}
