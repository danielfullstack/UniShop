import { useContext, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CartContext } from "../context/CartContext";
import { AuthContext } from "../context/AuthContext";
import { WishlistContext } from "../context/WishlistContext";
import { ProductContext } from "../context/ProductContext";
import { experimentalCatalog } from "../config/catalog";
import StoreBrand from "../store/StoreBrand.jsx";
import StoreIcon from "../store/StoreIcon.jsx";
import { catalogLink, featuredCategories } from "../store/storeData.js";
import { useStoreCategories } from "../store/storeContext.js";


function StoreSearch({ initialValue, legacy, onSearch }) {
  const [value, setValue] = useState(initialValue);
  return <form className="store-search" role="search" onSubmit={(event) => {
    event.preventDefault();
    onSearch(value.trim());
  }}>
    <input type="search" value={value} maxLength={150} aria-label="Buscar productos"
      placeholder={legacy ? "Buscar en productos" : "Buscar productos, marcas o categorías…"}
      onChange={(event) => setValue(event.target.value)} />
    <button type="submit" aria-label="Buscar"><StoreIcon name="search" size={21} /></button>
  </form>;
}

export default function Navbar() {
  const { cartCount } = useContext(CartContext);
  const { wishlistCount } = useContext(WishlistContext);
  const { isAuthenticated, isAdmin, logout } = useContext(AuthContext);
  const { filters, updateFilters } = useContext(ProductContext);
  const { data: categories } = useStoreCategories();
  const location = useLocation();
  const navigate = useNavigate();
  const legacy = location.pathname.replace(/\/$/, "") === "/productos";
  const initial = legacy ? filters.searchTerm : new URLSearchParams(location.search).get("q") ?? "";
  const [openMenu, setOpenMenu] = useState(null);
  const menuButton = useRef(null);
  const categoryButton = useRef(null);
  const activeMenu = openMenu?.key === location.key ? openMenu.type : null;
  const toggle = (type) => setOpenMenu(activeMenu === type ? null : { key: location.key, type });
  const close = () => setOpenMenu(null);
  const handleSearch = (term) => {
    if (legacy) {
      updateFilters({ searchTerm: term });
    } else {
      navigate(catalogLink({ q: term }));
    }
    close();
  };

  return <header className="store-header" onKeyDown={(event) => {
    if (event.key === "Escape" && activeMenu) {
      close();
      (activeMenu === "main" ? menuButton : categoryButton).current?.focus();
    }
  }}>
    <a href="#contenido" className="store-skip">Ir al contenido</a>
    <div className="store-shell store-header-main">
      <StoreBrand onClick={close} />
      <StoreSearch key={`${location.key}:${initial}`} initialValue={initial} legacy={legacy} onSearch={handleSearch} />
      <nav className="store-account-nav" aria-label="Cuenta y compras">
        <Link to={isAuthenticated ? "/perfil" : "/login"} onClick={close} aria-label={isAuthenticated ? "Mi cuenta" : "Mi cuenta, iniciar sesión"}>
          <StoreIcon name="user" /><span>Mi cuenta<small>{isAuthenticated ? "Ver perfil" : "Iniciar sesión"}</small></span>
        </Link>
        {!experimentalCatalog && <>
          <Link to="/favoritos" aria-label={`Favoritos, ${wishlistCount}`} onClick={close}>
            <StoreIcon name="heart" /><span>Favoritos</span>{wishlistCount > 0 && <sup>{wishlistCount}</sup>}
          </Link>
          <Link to="/carrito" aria-label={`Carrito, ${cartCount}`} onClick={close}>
            <StoreIcon name="cart" /><span>Carrito</span><sup>{cartCount}</sup>
          </Link>
        </>}
        <button ref={menuButton} type="button" aria-label="Menú de navegación" aria-expanded={activeMenu === "main"}
          aria-controls="store-menu" onClick={() => toggle("main")}><StoreIcon name="menu" size={21} /></button>
      </nav>
      <nav id="store-menu" className="store-header-menu" aria-label="Más opciones" hidden={activeMenu !== "main"}>
        <Link to="/" onClick={close}>Inicio</Link>
        <Link to="/catalogo" onClick={close}>Catálogo</Link>
        <Link to="/productos" onClick={close}>Productos de la tienda</Link>
        {isAdmin && <Link to="/admin" onClick={close}>Administración</Link>}
        {isAuthenticated && <button className="logout-button" type="button" onClick={() => { logout(); close(); }}>Cerrar sesión</button>}
      </nav>
    </div>
    <div className="store-category-bar">
      <nav className="store-shell store-category-nav" aria-label="Categorías del catálogo">
        <button ref={categoryButton} className="store-button" type="button" aria-expanded={activeMenu === "categories"}
          aria-controls="store-category-menu" onClick={() => toggle("categories")}>
          <StoreIcon name="menu" size={18} />Categorías<span aria-hidden="true">▾</span>
        </button>
        <div className="store-category-strip">
          {featuredCategories(categories).map(({ id, nombre }) => <Link key={id} to={catalogLink({ categoria: id })} onClick={close}>{nombre}</Link>)}
        </div>
        <Link className="store-category-all" to="/catalogo" onClick={close}>Ver catálogo</Link>
        <ul id="store-category-menu" className="store-category-menu" hidden={activeMenu !== "categories"}>
          <li><Link to="/catalogo" onClick={close}>Todas las categorías</Link></li>
          {categories?.map(({ id, nombre }) => <li key={id}><Link to={catalogLink({ categoria: id })} onClick={close}>{nombre}</Link></li>)}
        </ul>
      </nav>
    </div>
  </header>;
}
