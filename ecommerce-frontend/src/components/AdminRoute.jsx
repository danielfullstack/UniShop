import { Link, Navigate, useLocation } from "react-router-dom";
import { useContext } from "react";
import { AuthContext } from "../context/AuthContext";

export function AdminLanding() {
  const {user}=useContext(AuthContext);
  const target=user?.role==="ADMINISTRADOR" ? "dashboard" : null;
  return <Navigate to={target ? `/admin/${target}` : "/"} replace />;
}

export default function AdminRoute({ children }) {
  const { user, loading } = useContext(AuthContext);
  const location = useLocation();
  if (loading) return <div className="route-loading" role="status">Cargando sesión…</div>;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (user.role !== "ADMINISTRADOR") return <section className="admin-locked">
    <h2>Acceso administrativo</h2><p>Tu cuenta no tiene permiso para abrir esta página.</p>
    <Link to="/">Volver a la tienda</Link>
  </section>;
  return children;
}
