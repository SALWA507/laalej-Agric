
import { useCallback, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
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
  ClipboardList,
} from 'lucide-react'
import api, {
  dedupedGet,
  fetchAdminCrmOverview,
  fetchAdminStockOverview,
} from '../services/api'
import './AdminLayout.css'

const formatNotificationTime = (value) => {
  if (!value) return ''

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return ''

  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000))

  if (minutes < 1) return "À l'instant"
  if (minutes < 60) return `Il y a ${minutes} min`

  const hours = Math.floor(minutes / 60)

  if (hours < 24) return `Il y a ${hours} h`

  const days = Math.floor(hours / 24)

  if (days < 7) return `Il y a ${days} j`

  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
}

const formatNotificationFullDate = (value) => {
  if (!value) return ''

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const TEST_NOTIFICATION_MARKERS = [
  'TEST-NOTIF-POLL',
  'TEST-NOTIF-CRM',
  'TEST-NOTIF-DEVIS',
  'Test Notification',
]

const isTestNotification = (notification) => {
  const text = `${notification?.title || ''} ${notification?.detail || ''}`.toLowerCase()
  return TEST_NOTIFICATION_MARKERS.some((marker) => text.includes(marker.toLowerCase()))
}

const getDepotShortName = (warehouse = {}) => {
  const code = String(warehouse.code || '').toUpperCase()
  if (code === 'CAS') return 'Casa'
  if (code === 'MEK') return 'Meknès'
  return warehouse.name || null
}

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
      { label: 'Catalogue & Pièces', path: '/admin/catalogue', icon: Package },
      { label: 'Alertes Stock', path: '/admin/alertes', icon: AlertTriangle },
    ],
  },
  {
    section: "RELATIONS CLIENTS & ÉQUIPE",
    items: [
      { label: 'CRM & Cuisine Interne', path: '/admin/crm', icon: UserRound },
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
  const [catalogueCount, setCatalogueCount] = useState('')
  const [alertCount, setAlertCount] = useState('')
  const [crmCount, setCrmCount] = useState('')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0)
  const [notificationsLoading, setNotificationsLoading] = useState(true)
  const [notificationsError, setNotificationsError] = useState('')
  const notificationsRef = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()

  const loadNotifications = useCallback(async () => {
    try {
      const response = await dedupedGet('/admin/notifications')
      const rawItems = Array.isArray(response.data?.data) ? response.data.data : []
      const items = rawItems.filter((item) => !isTestNotification(item))
      const backendUnread = Number.isFinite(Number(response.data?.unread_count))
        ? Number(response.data.unread_count)
        : items.filter((item) => item.unread).length
      const testUnread = rawItems.filter(
        (item) => item.unread && isTestNotification(item)
      ).length
      setNotifications(items)
      setUnreadNotificationsCount(Math.max(0, backendUnread - testUnread))
      setNotificationsError('')
    } catch {
      setNotificationsError('Notifications indisponibles.')
    } finally {
      setNotificationsLoading(false)
    }
  }, [])

  useEffect(() => {
    const initialLoadId = window.setTimeout(loadNotifications, 0)
    const intervalId = window.setInterval(loadNotifications, 15000)
    return () => {
      window.clearTimeout(initialLoadId)
      window.clearInterval(intervalId)
    }
  }, [loadNotifications])

  useEffect(() => {
    function handleOutside(event) {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setNotificationsOpen(false)
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') setNotificationsOpen(false)
    }

    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  const getNotificationIcon = (type) => {
    if (type === 'order') return ShoppingBag
    if (type === 'stock') return AlertTriangle
    if (type === 'quote') return FileText
    return ClipboardList
  }

  const markNotificationRead = async (id) => {
    try {
      const response = await api.post(`/admin/notifications/${id}/read`)
      setNotifications((prev) => prev.map((item) => (
        item.id === id ? { ...item, unread: false } : item
      )))
      setUnreadNotificationsCount(
        Number.isFinite(Number(response.data?.unread_count))
          ? Number(response.data.unread_count)
          : (current) => Math.max(0, current - 1)
      )
    } catch {
      setNotificationsError('Impossible de marquer la notification comme lue.')
    }
  }

  const markAllNotificationsRead = async () => {
    try {
      const response = await api.post('/admin/notifications/read-all')
      setNotifications((prev) => prev.map((item) => ({ ...item, unread: false })))
      setUnreadNotificationsCount(
        Number.isFinite(Number(response.data?.unread_count))
          ? Number(response.data.unread_count)
          : 0
      )
    } catch {
      setNotificationsError('Impossible de marquer les notifications comme lues.')
    }
  }

  const handleNotificationClick = async (notification) => {
    setNotificationsOpen(false)

    if (notification.unread) {
      await markNotificationRead(notification.id)
    }

    navigate(notification.path)
  }

    const pageTitle = (() => {
    const path = location.pathname
    const titles = [
      { path: '/admin', label: "Vue d'ensemble", exact: true },
      { path: '/admin/commandes', label: 'Commandes' },
      { path: '/admin/devis', label: 'Demandes de Devis' },
      { path: '/admin/caisse', label: 'Caisse & Vente Directe' },
      { path: '/admin/stock', label: 'Gestion des Stocks & Entrepôts' },
      { path: '/admin/catalogue', label: 'Catalogue des 9 Pièces Officielles' },
      { path: '/admin/alertes', label: 'Pièces Sous Seuil Critique de Réapprovisionnement' },
      { path: '/admin/crm', label: "La Cuisine Interne de l'Équipe (Tâches & Mémos d'Atelier)" },
      { path: '/admin/clients', label: 'Répertoire des Clients & Coopératives' },
      { path: '/admin/parametres', label: 'Paramètres' },
    ]
    const match = titles.find((item) => item.exact ? (path === item.path || path === item.path + '/') : (path === item.path || path.startsWith(item.path + '/')))
    return match?.label || "Vue d'ensemble"
  })()

  useEffect(() => {
    let active = true

    fetchAdminStockOverview()
      .then((response) => {
        if (!active) return

        const overview = response?.data || {}
        const warehouses = overview.warehouses || []
        const productsCount = Number(overview.stats?.products_count)
        const lowStockCount = Number(overview.stats?.low_stock_count || 0)
        const outOfStockCount = Number(overview.stats?.out_of_stock_count || 0)
        const alertsTotal = lowStockCount + outOfStockCount

        if (Number.isFinite(productsCount)) {
          setCatalogueCount(new Intl.NumberFormat('fr-FR').format(productsCount))
        }
        setAlertCount(alertsTotal > 0 ? String(alertsTotal) : '')

        if (!warehouses.length) {
          setDepotLabel('Aucun dépôt actif')
          return
        }

        const names = warehouses
          .slice(0, 2)
          .map((warehouse) => getDepotShortName(warehouse))
          .filter(Boolean)

        setDepotLabel(
          `${warehouses.length} dépôt${warehouses.length > 1 ? 's' : ''}${names.length ? ` · ${names.join(' · ')}${warehouses.length > 2 ? ' · …' : ''}` : ''}`
        )
      })
      .catch(() => {
        if (active) {
          setDepotLabel('Dépôts indisponibles')
          setAlertCount('')
        }
      })

    fetchAdminCrmOverview()
      .then((response) => {
        if (!active) return
        const activeTasks = Number(response?.data?.active_tasks || 0)
        setCrmCount(activeTasks > 0 ? String(activeTasks) : '')
      })
      .catch(() => {
        if (active) setCrmCount('')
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
                const itemCount =
                  item.path === '/admin/catalogue'
                    ? catalogueCount
                    : item.path === '/admin/alertes'
                      ? alertCount
                      : item.path === '/admin/crm'
                        ? crmCount
                        : item.count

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

                    {itemCount && (
                      <small className="admin-nav-count">{itemCount}</small>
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
              <h1>{pageTitle}</h1>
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
              onClick={() => navigate('/admin/catalogue', { state: { openCreate: true } })}
            >
              <Plus size={18} />
              Nouveau produit
            </button>

            <div className="admin-notification-wrap" ref={notificationsRef}>
              <button
                className={`admin-notification-button${notificationsOpen ? ' open' : ''}`}
                aria-label="Notifications"
                aria-haspopup="dialog"
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((prev) => !prev)}
              >
                <Bell size={19} />
                {unreadNotificationsCount > 0 && <span className="admin-notification-dot" aria-hidden="true" />}
              </button>

              {notificationsOpen && (
                <div className="admin-notification-panel" role="dialog" aria-label="Notifications">
                  <div className="admin-notification-panel-head">
                    <p className="admin-notification-panel-title">Notifications en direct</p>
                    <span className="admin-notification-panel-badge">
                      {unreadNotificationsCount} nouvelle{unreadNotificationsCount > 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="admin-notification-list">
                    {notificationsLoading ? (
                      <p className="admin-notification-empty">Chargement...</p>
                    ) : notificationsError ? (
                      <p className="admin-notification-empty">{notificationsError}</p>
                    ) : notifications.length === 0 ? (
                      <p className="admin-notification-empty">Aucune notification.</p>
                    ) : (
                      notifications.map((item) => {
                        const Icon = getNotificationIcon(item.type)

                        return (
                          <button
                            type="button"
                            key={item.id}
                            className={`admin-notification-item${item.unread ? ' unread' : ''}`}
                            title={formatNotificationFullDate(item.created_at)}
                            onClick={() => handleNotificationClick(item)}
                          >
                            <span className={`admin-notification-icon ${item.type}`}>
                              <Icon size={16} />
                            </span>

                            <span className="admin-notification-content">
                              <span className="admin-notification-text">
                                <strong>{item.title}</strong> {item.detail}
                              </span>
                              <span className="admin-notification-time">{formatNotificationTime(item.created_at)}</span>
                            </span>

                            {item.unread && (
                              <span className="admin-notification-unread" aria-label="Non lue" />
                            )}
                          </button>
                        )
                      })
                    )}
                  </div>

                  <div className="admin-notification-panel-foot">
                    <button
                      type="button"
                      className="admin-notification-readall"
                      onClick={markAllNotificationsRead}
                      disabled={unreadNotificationsCount === 0}
                    >
                      Tout marquer comme lu
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="admin-depots-badge" title={depotLabel}>
              <MapPin size={15} />
              {depotLabel}
            </div>
          </div>
        </header>

        <div
  className={`admin-page-content ${['/admin/catalogue', '/admin/alertes', '/admin/crm', '/admin/clients'].some((p) => location.pathname === p || location.pathname.startsWith(p + '/')) ? 'admin-page-content-compact' : ''}`}
>
  <Outlet context={{ search, openSidebar: () => setSidebarOpen(true) }} />
</div>
      </div>
    </div>
  )
}

export default AdminLayout

