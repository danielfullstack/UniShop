import { useOutletContext } from "react-router-dom";
import { adminErrorMessage } from "../services/api/admin.js";
import { useAdminQuery } from "./useAdminQuery.js";
import "./AdminOperations.css";

export default function AdminRoles() {
  const { api, onAccessError } = useOutletContext();
  const roles = useAdminQuery(api.adminRoles, onAccessError);

  return <section className="manage-card operations-page">
    <h1>Roles y permisos</h1>
    <p>UniShop utiliza únicamente los roles CLIENTE y ADMINISTRADOR. PostgreSQL conserva el rol de cada cuenta; no se crean roles personalizados desde esta pantalla.</p>
    {roles.loading && <p role="status">Cargando roles…</p>}
    {roles.error && <p role="alert">{adminErrorMessage(roles.error)}{" "}<button type="button" onClick={roles.refresh}>Reintentar</button></p>}
    {roles.data && <>
      <h2>Roles existentes</h2>
      <ul className="operational-list">{roles.data.roles.map((role) => <li key={role.id}>
        <strong>{role.nombre} · {role.id}</strong><span>{role.descripcion}</span>
      </li>)}</ul>
      <h2>Matriz de capacidades</h2>
      <div className="manage-table-scroll" role="region" aria-label="Matriz de capacidades" tabIndex={0}>
        <table className="manage-table operations-table">
          <thead><tr><th scope="col">Capacidad</th><th scope="col">CLIENTE</th><th scope="col">ADMINISTRADOR</th></tr></thead>
          <tbody>{roles.data.matrix.map((permission) => <tr key={permission.nombre}>
            <th scope="row">{permission.nombre}</th><td>{permission.cliente}</td><td>{permission.administrador}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p>Los clientes solo acceden a sus propios datos comerciales. Las rutas administrativas requieren una cuenta activa con rol ADMINISTRADOR.</p>
    </>}
  </section>;
}
