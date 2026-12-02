import { Link } from "react-router-dom";
import StoreBrand from "../store/StoreBrand.jsx";

export default function Footer() {
  const year = new Date().getFullYear();
  return <footer className="store-footer">
    <div className="store-shell store-footer-grid">
      <div><StoreBrand /><p>Tecnología y electrónica</p></div>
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
    <div className="store-shell store-footer-bottom">© {year} UniShop</div>
  </footer>;
}
