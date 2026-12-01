import { useCallback, useContext, useMemo, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { adminErrorMessage, createAdminApi } from "../services/api/admin.js";
import { adminModules } from "./modules.js";
import "./AdminPanel.css";

export function PendingAdminModule({ name }) {
  return <section className="manage-card"><h1>{name}</h1><p>Módulo pendiente de implementación.</p></section>;
}

export default function AdminPanel() {
  const { user, apiUser, logout, retryProfile } = useContext(AuthContext);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accessError, setAccessError] = useState(null);
  const api = useMemo(() => createAdminApi(apiUser), [apiUser]);
  const onAccessError = useCallback((error) => {
    if ([401, 403].includes(error?.status) ||
        ["auth/user-token-expired", "auth/user-disabled", "auth/invalid-user-token"].includes(error?.code)) {
      setAccessError(error?.status ? error : { status: 401 });
    }
  }, []);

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
    <div className="manage-shell">
      <header className="manage-header">
        <div>
          <p className="manage-kicker">UniShop</p>
          <div className="manage-heading">Administración</div>
        </div>
        <div className="manage-identity"><strong>{user.displayName}</strong><span>{user.email}</span></div>
        <button type="button" className="manage-menu-toggle" aria-expanded={menuOpen} aria-controls="manage-nav"
          onClick={() => setMenuOpen((open) => !open)}>{menuOpen ? "Cerrar menú" : "Menú administrativo"}</button>
      </header>
      <div className="manage-layout">
        <nav id="manage-nav" aria-label="Módulos administrativos" className={menuOpen ? "manage-nav is-open" : "manage-nav"}>
          {adminModules.map(([path, label, enabled]) => (
            <NavLink key={path} to={path} onClick={() => setMenuOpen(false)}>
              <span>{label}</span>{!enabled && <small>Pendiente</small>}
            </NavLink>
          ))}
        </nav>
        <div className="manage-content"><Outlet context={{ api, onAccessError }} /></div>
      </div>
    </div>
  );
}
