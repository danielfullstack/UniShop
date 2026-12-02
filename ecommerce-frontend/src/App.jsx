import React, { useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Cart from "./pages/Cart";
import Products from "./pages/Products";
import { analytics } from "./firebase/firebaseConfig";
import LoginForm from "./pages/LoginForm";
import UserProfile from "./pages/UserProfile";
import Checkout from "./pages/Checkout";
import AdminPanel, { PendingAdminModule } from "./admin/AdminPanel";
import { adminModules } from "./admin/modules.js";
import AdminInventory from "./admin/AdminInventory";
import AdminProducts from "./admin/AdminProducts";
import AdminCategories from "./admin/AdminCategories";
import Wishlist from "./pages/Wishlist";
import Home from "./pages/Home";
import PasswordReset from "./pages/PasswordReset";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import { experimentalCatalog } from "./config/catalog";

function CatalogOnly() {
  return <p className="route-loading" role="status">Catálogo experimental de solo lectura. Esta operación está deshabilitada.</p>;
}

function App() {
  useEffect(() => {
    if (analytics) {
      console.log("Firebase Analytics inicializado:", analytics);
    } else {
      console.log("Firebase Analytics no disponible (faltan credenciales o entorno no compatible)");
    }
  }, []);
  return (
    <Router>
      <Navbar />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Home />} />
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
            <Route path="inventario" element={<AdminInventory />} />
            <Route path="categorias" element={<AdminCategories />} />
            {adminModules.filter(([, , enabled]) => !enabled).map(([path, name]) => (
              <Route key={path} path={path} element={<PendingAdminModule name={name} />} />
            ))}
          </Route>
          <Route path="/admin-fb" element={<Navigate to="/admin" replace />} />
          <Route path="*" element={<h2>Página no encontrada</h2>} />
        </Routes>
      </main>
      <Footer />
    </Router>
  );
}

export default App;
