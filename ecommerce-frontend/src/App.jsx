import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import { experimentalCatalog } from "./config/catalog";

import { StoreCatalogProvider } from "./store/StoreCatalogProvider.jsx";
import { StoreEditorialProvider } from "./store/StoreEditorialProvider.jsx";
import "./store/store.css";

const AdminPanel = lazy(() => import("./admin/AdminPanel.jsx"));
const Cart = lazy(() => import("./pages/Cart.jsx"));
const Products = lazy(() => import("./pages/Products.jsx"));
const LoginForm = lazy(() => import("./pages/LoginForm.jsx"));
const UserProfile = lazy(() => import("./pages/UserProfile.jsx"));
const Wishlist = lazy(() => import("./pages/Wishlist.jsx"));
const PasswordReset = lazy(() => import("./pages/PasswordReset.jsx"));
const StoreCatalog = lazy(() => import("./store/StoreCatalog.jsx"));
const StoreDetail = lazy(() => import("./store/StoreDetail.jsx"));
const Checkout = lazy(() => import("./pages/Checkout"));
const AdminCms = lazy(() => import("./admin/AdminCms"));
const AdminInventory = lazy(() => import("./admin/AdminInventory"));
const AdminProducts = lazy(() => import("./admin/AdminProducts"));
const AdminCategories = lazy(() => import("./admin/AdminCategories"));

function CatalogOnly() {
  return <p className="route-loading" role="status">Catálogo experimental de solo lectura. Esta operación está deshabilitada.</p>;
}

function App() {
  const { pathname } = useLocation();
  const administrative = /^\/admin(?:\/|$)/.test(pathname) && pathname !== "/admin/login";
  return (
    <StoreCatalogProvider>
      <StoreEditorialProvider>
      {!administrative && <Navbar />}
      <main className="app-main" id="contenido">
        <Suspense fallback={<p className="store-shell" role="status">Cargando página…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/catalogo" element={<StoreCatalog />} />
            <Route path="/catalogo/:id" element={<StoreDetail />} />
            <Route path="/productos" element={<Products />} />
            <Route path="/favoritos" element={experimentalCatalog ? <CatalogOnly /> : <Wishlist />} />
            <Route path="/carrito" element={experimentalCatalog ? <CatalogOnly /> : <Cart />} />
            <Route path="/checkout" element={experimentalCatalog ? <CatalogOnly /> : <Checkout />} />
            <Route path="/login" element={<LoginForm />} />
            <Route path="/registro" element={<LoginForm mode="register" />} />
            <Route path="/recuperar-contrasena" element={<PasswordReset />} />
            <Route path="/admin/login" element={<LoginForm audience="admin" />} />
            <Route path="/perfil" element={<ProtectedRoute><UserProfile /></ProtectedRoute>} />
            <Route path="/admin" element={<AdminRoute><AdminPanel /></AdminRoute>}>
              <Route index element={<Navigate to="productos" replace />} />
              <Route path="productos" element={<AdminProducts />} />
              <Route path="contenido-web/*" element={<AdminCms />} />
              <Route path="inventario" element={<AdminInventory />} />
              <Route path="categorias" element={<AdminCategories />} />
              <Route path="*" element={<Navigate to="productos" replace />} />
            </Route>
            <Route path="/admin-fb" element={<Navigate to="/admin" replace />} />
            <Route path="*" element={<h2>Página no encontrada</h2>} />
          </Routes>
        </Suspense>
      </main>
      {!administrative && <Footer />}
      </StoreEditorialProvider>
    </StoreCatalogProvider>
  );
}

export default App;
