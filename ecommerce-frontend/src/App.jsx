import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute, { AdminLanding } from "./components/AdminRoute";
import { PurchaseNotice } from "./purchase/PurchaseActions.jsx";

import { StoreCatalogProvider } from "./store/StoreCatalogProvider.jsx";
import { StoreEditorialProvider } from "./store/StoreEditorialProvider.jsx";
import "./store/store.css";

const AdminDashboard = lazy(() => import("./admin/AdminReports.jsx").then((m) => ({ default:m.AdminDashboard })));
const AdminReports = lazy(() => import("./admin/AdminReports.jsx").then((m) => ({ default:m.AdminReports })));
const AdminPanel = lazy(() => import("./admin/AdminPanel.jsx"));
const LoginForm = lazy(() => import("./pages/LoginForm.jsx"));
const UserProfile = lazy(() => import("./pages/UserProfile.jsx"));
const UserProfileData = lazy(() => import("./pages/UserProfileData.jsx"));
const CustomerNotifications = lazy(() => import("./pages/CustomerNotifications.jsx"));
const PasswordReset = lazy(() => import("./pages/PasswordReset.jsx"));
const StoreCatalog = lazy(() => import("./store/StoreCatalog.jsx"));
const StoreDetail = lazy(() => import("./store/StoreDetail.jsx"));
const AdminCms = lazy(() => import("./admin/AdminCms"));
const AdminInventory = lazy(() => import("./admin/AdminInventory"));
const AdminProducts = lazy(() => import("./admin/AdminProducts"));
const AdminNotifications = lazy(() => import("./admin/AdminNotifications.jsx"));
const AdminRoles = lazy(() => import("./admin/AdminRoles.jsx"));
const AdminCustomers = lazy(() => import("./admin/AdminCustomers.jsx").then((m)=>({default:m.AdminCustomers})));
const AdminCustomerDetail = lazy(() => import("./admin/AdminCustomers.jsx").then((m)=>({default:m.AdminCustomerDetail})));
const AdminCoupons = lazy(() => import("./admin/AdminCoupons.jsx"));
const AdminCategories = lazy(() => import("./admin/AdminCategories"));

const PurchaseCart = lazy(() => import("./purchase/PurchasePages.jsx").then((m)=>({default:m.PurchaseCart})));
const PurchaseFavorites = lazy(() => import("./purchase/PurchasePages.jsx").then((m)=>({default:m.PurchaseFavorites})));
const Checkout = lazy(() => import("./orders/Checkout.jsx"));
const OrderList = lazy(() => import("./orders/Orders.jsx").then((m) => ({ default: m.OrderList })));
const OrderDetail = lazy(() => import("./orders/Orders.jsx").then((m) => ({ default: m.OrderDetail })));

function App() {
  const { pathname } = useLocation();
  const administrative = /^\/admin(?:\/|$)/.test(pathname) && pathname !== "/admin/login";
  return (
    <StoreCatalogProvider>
      <StoreEditorialProvider>
      {!administrative && <><Navbar /><PurchaseNotice /></>}
      <main className="app-main" id="contenido">
        <Suspense fallback={<p className="store-shell" role="status">Cargando página…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/catalogo" element={<StoreCatalog />} />
            <Route path="/catalogo/:id" element={<StoreDetail />} />
            <Route path="/productos" element={<Navigate to="/catalogo" replace />} />
            <Route path="/favoritos" element={<PurchaseFavorites />} />
            <Route path="/carrito" element={<PurchaseCart />} />
            <Route path="/checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
            <Route path="/pedidos" element={<ProtectedRoute><OrderList /></ProtectedRoute>} />
            <Route path="/pedidos/:id" element={<ProtectedRoute><OrderDetail /></ProtectedRoute>} />
            <Route path="/login" element={<LoginForm />} />
            <Route path="/registro" element={<LoginForm mode="register" />} />
            <Route path="/recuperar-contrasena" element={<PasswordReset />} />
            <Route path="/admin/login" element={<LoginForm audience="admin" />} />
            <Route path="/perfil" element={<ProtectedRoute><UserProfile /></ProtectedRoute>} />
            <Route path="/perfil/datos" element={<ProtectedRoute><UserProfileData /></ProtectedRoute>} />
            <Route path="/notificaciones" element={<ProtectedRoute><CustomerNotifications /></ProtectedRoute>} />
            <Route path="/admin" element={<AdminRoute><AdminPanel /></AdminRoute>}>
              <Route index element={<AdminLanding />} />
              <Route path="dashboard" element={<AdminDashboard />} />
              <Route path="informes" element={<AdminReports />} />
              <Route path="productos" element={<AdminProducts />} />
              <Route path="contenido-web/*" element={<AdminCms />} />
              <Route path="pedidos" element={<OrderList key="orders" admin />} />
              <Route path="pedidos/:id" element={<OrderDetail admin />} />
              <Route path="pagos" element={<OrderList key="payments" admin payments />} />
              <Route path="inventario" element={<AdminInventory />} />
              <Route path="notificaciones" element={<AdminNotifications />} />
              <Route path="roles-permisos" element={<AdminRoles />} />
              <Route path="clientes" element={<AdminCustomers />} />
              <Route path="clientes/:id" element={<AdminCustomerDetail />} />
              <Route path="cupones" element={<AdminCoupons />} />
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
