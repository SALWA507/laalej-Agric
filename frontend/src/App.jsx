
import { Navigate, Route, Routes } from 'react-router-dom'

import AppLayout from './components/AppLayout'
import AdminLayout from './components/AdminLayout'
import ShopLayout from './components/ShopLayout'
import Hero from './components/Hero'
import Catalogue from './pages/Catalogue'
import ProductDetails from './pages/ProductDetails'
import Promotions from './pages/Promotions'
import Favorites from './pages/Favorites'
import Cart from './pages/Cart'
import Login from './pages/Login'
import Register from './pages/Register'
import ClientDashboard from './pages/ClientDashboard'
import OrderTracking from './pages/OrderTracking'
import ClientQuotes from './pages/ClientQuotes'
import AdminDashboard from './pages/AdminDashboard'
import AdminOrders from './pages/AdminOrders'
import AdminPriceRequests from './pages/AdminPriceRequests'
import AdminCaisse from './pages/AdminCaisse'
import AdminStock from './pages/AdminStock'
import AdminCatalogue from './pages/AdminCatalogue'
import AdminAlerts from './pages/AdminAlerts'
import AdminCrm from './pages/AdminCrm'
import AdminCustomers from './pages/AdminCustomers'
import AdminSettings from './pages/AdminSettings'

import './App.css'

function getAuthUser() {
  try {
    return JSON.parse(localStorage.getItem('auth_user'))
  } catch {
    return null
  }
}

function ClientRoute() {
  const token = localStorage.getItem('auth_token')
  const user = getAuthUser()

  if (!token) return <Navigate to="/login" replace />

  if (user?.role === 'admin') {
    return <Navigate to="/admin" replace />
  }

  return <ClientDashboard />
}

function ClientOnlyRoute({ children }) {
  const token = localStorage.getItem('auth_token')
  const user = getAuthUser()

  if (!token) return <Navigate to="/login" replace />

  if (user?.role === 'admin') {
    return <Navigate to="/admin" replace />
  }

  return children
}

function AdminRoute({ children }) {
  const token = localStorage.getItem('auth_token')
  const user = getAuthUser()

  if (!token) return <Navigate to="/login" replace />

  if (user?.role !== 'admin') {
    return <Navigate to="/" replace />
  }

  return children
}

function AdminModulePlaceholder() {
  return (
    <div style={{ padding: '35px', background: '#fff', borderRadius: '10px' }}>
      <h2>Module en préparation</h2>
      <p>Cette fonctionnalité sera disponible prochainement.</p>
    </div>
  )
}

function App() {
  return (
    <Routes>
      {/* Boutique */}
      <Route path="/" element={<AppLayout />}>
        <Route index element={<Hero />} />

        <Route element={<ShopLayout />}>
          <Route path="catalogue" element={<Catalogue />} />
          <Route path="produit/:id" element={<ProductDetails />} />
          <Route path="promotions" element={<Promotions />} />
          <Route path="favorites" element={<Favorites />} />
        </Route>

        <Route path="panier" element={<Cart />} />
        <Route
          path="suivi-colis"
          element={
            <ClientOnlyRoute>
              <OrderTracking />
            </ClientOnlyRoute>
          }
        />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route
          path="mes-demandes-de-devis"
          element={
            <ClientOnlyRoute>
              <ClientQuotes />
            </ClientOnlyRoute>
          }
        />
        <Route path="mon-compte" element={<ClientRoute />} />
      </Route>

      {/* Espace administrateur */}
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        }
      >
        <Route index element={<AdminDashboard />} />
        <Route path="commandes" element={<AdminOrders />} />

        <Route path="devis" element={<AdminPriceRequests />} />
        <Route path="caisse" element={<AdminCaisse />} />
        <Route path="stock" element={<AdminStock />} />
        <Route path="catalogue" element={<AdminCatalogue />} />
        <Route path="alertes" element={<AdminAlerts />} />
        <Route path="crm" element={<AdminCrm />} />
        <Route path="clients" element={<AdminCustomers />} />
        <Route path="parametres" element={<AdminSettings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
