import { useStoreEditorial } from "../store/storeContext.js";
import { Link } from "react-router-dom";
import StoreBrand from "../store/StoreBrand.jsx";

export default function Footer() {
  const identity=useStoreEditorial()?.data?.identidad;
  const year = new Date().getFullYear();
  return <footer className="store-footer">
    <div className="store-shell store-footer-grid">
      <div><StoreBrand /><p>{identity?.footer ?? "Tecnología y electrónica"}</p>
        {identity?.email && <a href={`mailto:${identity.email}`}>{identity.email}</a>}
        {identity?.telefono && <a href={`tel:${identity.telefono.replace(/[^+\d]/g,"")}`}>{identity.telefono}</a>}
      </div>
      {identity?.enlaces?.length > 0 && <nav aria-label="Enlaces comerciales">
        <h2>Información</h2>
        {identity.enlaces.map((link,index)=><div key={index}>
          {link.tipo==="RED" ? <a href={link.destino} rel="noopener noreferrer">{link.etiqueta}</a>
            : link.destino ? <Link to={link.destino}>{link.etiqueta}</Link> : <span>{link.etiqueta}</span>}
          {link.descripcion && <p>{link.descripcion}</p>}
        </div>)}
      </nav>}
      <nav aria-label="Información comercial">
        <h2>Explora UniShop</h2>
        <Link to="/">Inicio</Link><Link to="/catalogo">Catálogo de tecnología</Link>
        <Link to="/productos">Productos de la tienda</Link>
      </nav>
      <nav aria-label="Ayuda con la cuenta">
        <h2>Cuenta y ayuda</h2>
        <Link to="/perfil">Mi cuenta</Link><Link to="/recuperar-contrasena">Recuperar contraseña</Link>
      </nav>
    </div>
    <div className="store-shell store-footer-bottom">© {year} {identity?.nombre ?? "UniShop"}</div>
  </footer>;
}
