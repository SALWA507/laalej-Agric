
import { Navigate, Route, Routes } from 'react-router-dom'

import AppLayout from './components/AppLayout'
import Hero from './components/Hero'
import Catalogue from './pages/Catalogue'
import Promotions from './pages/Promotions'
import Favorites from './pages/Favorites'
import Cart from './pages/Cart'
import Login from './pages/Login'
import Register from './pages/Register'

import './App.css'

function App() {
  return (
    <Routes>
      <Route path="/" element={<AppLayout />}>
        <Route index element={<Hero />} />

        <Route path="catalogue" element={<Catalogue />} />
        <Route path="promotions" element={<Promotions />} />
        <Route path="favorites" element={<Favorites />} />
        <Route path="panier" element={<Cart />} />

        {/* Pages d'authentification */}
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
