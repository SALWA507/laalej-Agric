
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  ShoppingBag,
  FileText,
  CreditCard,
  Boxes,
  Package,
  AlertTriangle,
  Users,
  UserRound,
  Settings,
  Store,
  LogOut,
  Menu,
  Download,
  Search,
  Plus,
  Bell,
  MapPin,
  ChevronDown,
} from 'lucide-react'
import api from '../services/api'
import './AdminLayout.css'

const navigation = [
  {
    section: 'TABLEAU DE BORD',
    items: [
      { label: "Vue d'ensemble", path: '/admin', icon: LayoutDashboard },
    ],
  },
  {
    section: 'COMMERCE & VENTES',
    items: [
      { label: 'Commandes', path: '/admin/commandes', icon: ShoppingBag, count: '4' },
      { label: 'Demandes de Devis', path: '/admin/devis', icon: FileText, count: '3' },
      { label: 'Caisse & Vente Directe', path: '/admin/caisse', icon: CreditCard },
    ],
  },
  {
    section: 'LOGISTIQUE & STOCK',
    items: [
      { label: 'Gestion des Stocks & Entrepôts', path: '/admin/stock', icon: Boxes, tag: 'Flux' },
      { label: 'Catalogue & Pièces', path: '/admin/catalogue', icon: Package, count: '25' },
      { label: 'Alertes Stock', path: '/admin/alertes', icon: AlertTriangle, count: '2' },
    ],
  },
  {
    section: 'RELATIONS CLIENTS & ÉQUIPE',
    items: [
      { label: 'CRM & Cuisine Interne', path: '/admin/crm', icon: UserRound, count: '7' },
      { label: 'Clients & Exploitations', path: '/admin/clients', icon: Users },
    ],
  },
  {
    section: 'CONFIGURATION',
    items: [
      { label: 'Paramètres', path: '/admin/parametres', icon: Settings },
    ],
  },
]

function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [depotLabel, setDepotLabel] = useState('Chargement des dépôts...')
  const navigate = useNavigate()

  useEffect(() => {
    let active = true

    api
      .get('/admin/stock/overview')
      .then((response) => {
        if (!active) return

        const warehouses = response.data?.data?.warehouses || []

        if (!warehouses.length) {
          setDepotLabel('Aucun dépôt actif')
          return
        }

        const names = warehouses
          .slice(0, 2)
          .map((warehouse) => warehouse.name)
          .filter(Boolean)

        setDepotLabel(
          `${warehouses.length} dépôt${warehouses.length > 1 ? 's' : ''}${names.length ? ` · ${names.join(' · ')}${warehouses.length > 2 ? ' · …' : ''}` : ''}`
        )
      })
      .catch(() => {
        if (active) setDepotLabel('Dépôts indisponibles')
      })

    return () => {
      active = false
    }
  }, [])

  const logout = async () => {
    try {
      await api.post('/logout')
    } catch {
      // La session locale sera supprimée même si l'API échoue.
    } finally {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')
      navigate('/login', { replace: true })
    }
  }

  const exportOrders = async () => {
    try {
      const response = await api.get('/admin/orders')
      const orders = response.data.data || []

      const columns = ['Référence', 'Client', 'Ville', 'Téléphone', 'Date', 'Montant', 'Statut']
      const rows = orders.map((order) => [
        order.order_number,
        order.shipping_name,
        order.shipping_city,
        order.shipping_phone,
        order.created_at,
        order.total,
        order.status,
      ])

      const csv = [columns, ...rows]
        .map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(';'))
        .join('\n')

      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'laalej-commandes.csv'
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      window.alert('Impossible d’exporter les commandes.')
    }
  }

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="admin-brand">
          <div className="admin-brand-name">laalej<span>.</span></div>
          <span className="admin-pro-label">ADMIN PRO</span>
        </div>

        <nav className="admin-navigation">
          {navigation.map((group) => (
            <div className="admin-nav-group" key={group.section}>
              <p className="admin-nav-section">{group.section}</p>

              {group.items.map((item) => {
                const Icon = item.icon

                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/admin'}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `admin-nav-link ${isActive ? 'active' : ''}`
                    }
                  >
                    <Icon size={18} />
                    <span>{item.label}</span>

                    {item.count && (
                      <small className="admin-nav-count">{item.count}</small>
                    )}

                    {item.tag && (
                      <small className="admin-nav-tag">{item.tag}</small>
                    )}
                  </NavLink>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="admin-sidebar-bottom">
          <NavLink to="/" className="admin-side-action">
            <Store size={17} />
            Voir la boutique
          </NavLink>

          <button className="admin-side-logout" onClick={logout}>
            <LogOut size={17} />
            Déconnexion
          </button>

          <div className="admin-profile">
            <div className="admin-profile-avatar">AD</div>
            <div className="admin-profile-info">
              <strong>Admin Laalej</strong>
              <span>Directeur Général</span>
            </div>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <button
          className="admin-sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-label="Fermer le menu"
        />
      )}

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-title">
            <button
              className="admin-menu-toggle"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={21} />
            </button>

            <div>
              <h1>Vue d'ensemble</h1>
              <p>Plateforme intégrée E-Commerce & ERP Laalej Agricole Maroc</p>
            </div>
          </div>

          <div className="admin-topbar-actions">
            <button className="admin-export-button" onClick={exportOrders}>
              <Download size={16} />
              Exporter
              <ChevronDown size={14} />
            </button>

            <label className="admin-search">
              <Search size={17} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Rechercher une pièce, client, commande..."
              />
            </label>

            <button
              className="admin-new-product"
              onClick={() => navigate('/admin/catalogue')}
            >
              <Plus size={18} />
              Nouveau produit
            </button>

            <button
              className="admin-notification-button"
              aria-label="Notifications"
              onClick={() => navigate('/admin/alertes')}
            >
              <Bell size={19} />
              <span />
            </button>

            <div className="admin-depots-badge" title={depotLabel}>
              <MapPin size={15} />
              {depotLabel}
            </div>
          </div>
        </header>

        <div className="admin-page-content">
          <Outlet context={{ search }} />
        </div>
      </div>
    </div>
  )
}

export default AdminLayout
