import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Boxes,
  CheckCircle,
  Clock,
  CreditCard,
  Eye,
  Package,
  RefreshCw,
  ShoppingBag,
  X,
} from 'lucide-react'

import api from '../services/api'
import './AdminDashboard.css'

const STATUS_LABELS = {
  pending: 'En attente',
  processing: 'En préparation',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
}

const PAYMENT_LABELS = {
  pending: 'En attente',
  paid: 'Payé',
  failed: 'Échoué',
  refunded: 'Remboursé',
}

const PAYMENT_METHODS = {
  cash_on_delivery: 'Paiement à la livraison',
  bank_transfer: 'Virement bancaire',
}

const PERIODS = [
  { value: '7d', label: '7J' },
  { value: '30d', label: '30J' },
  { value: '90d', label: '90J' },
  { value: 'year', label: 'Année' },
]

const formatNumber = (value) =>
  new Intl.NumberFormat('fr-FR').format(Number(value || 0))

const formatPrice = (value) => `${formatNumber(value)} DH`

const formatGrowth = (value) => {
  if (value === null || value === undefined) return 'Premier mois suivi'

  const formatted = Number(value).toLocaleString('fr-FR', {
    maximumFractionDigits: 1,
  })

  return `${Number(value) > 0 ? '+' : ''}${formatted} % / mois précédent`
}

const formatDate = (value, withTime = false) => {
  if (!value) return '—'

  return new Date(value).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

const getStatusLabel = (status) => STATUS_LABELS[status] || status || '—'

const getPaymentLabel = (status) => PAYMENT_LABELS[status] || status || '—'

const getPaymentMethodLabel = (method) =>
  PAYMENT_METHODS[method] || method || '—'

const formatAxisValue = (value) => {
  if (value >= 1000) {
    return `${(value / 1000).toLocaleString('fr-FR', {
      maximumFractionDigits: 0,
    })}k`
  }

  return formatNumber(value)
}

function SalesChart({ chart, loading, error }) {
  const width = 760
  const height = 250
  const padding = { top: 18, right: 18, bottom: 30, left: 46 }
  const baseY = height - padding.bottom
  const plotHeight = height - padding.top - padding.bottom
  const plotWidth = width - padding.left - padding.right

  const labels = chart?.labels || []
  const sales = chart?.series?.[0]?.data || []
  const orders = chart?.series?.[1]?.data || []

  const maxSales = Math.max(...sales, 1)
  const maxOrders = Math.max(...orders, 1)

  const salesPoints = sales.map((value, index) => ({
    x: padding.left + (index / Math.max(sales.length - 1, 1)) * plotWidth,
    y: baseY - (Number(value || 0) / maxSales) * plotHeight,
  }))

  const orderPoints = orders.map((value, index) => ({
    x: padding.left + (index / Math.max(orders.length - 1, 1)) * plotWidth,
    y: baseY - (Number(value || 0) / maxOrders) * plotHeight,
  }))

  const toPath = (points) =>
    points
      .map(
        (point, index) =>
          `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
      )
      .join(' ')

  const salesLine = toPath(salesPoints)
  const orderLine = toPath(orderPoints)

  const salesArea =
    salesPoints.length > 0
      ? `${salesLine} L ${salesPoints[salesPoints.length - 1].x.toFixed(2)} ${baseY} L ${salesPoints[0].x.toFixed(2)} ${baseY} Z`
      : ''

  const labelStep = Math.max(1, Math.ceil(labels.length / 6))

  if (loading && !chart) {
    return <div className="admin-overview-chart-state">Chargement du graphique...</div>
  }

  if (error) {
    return <div className="admin-overview-chart-state error">{error}</div>
  }

  if (salesPoints.length === 0) {
    return <div className="admin-overview-chart-state">Aucune donnée de vente disponible.</div>
  }

  return (
    <div className={`admin-overview-chart ${loading ? 'is-loading' : ''}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Évolution des ventes et des commandes"
      >
        <defs>
          <linearGradient id="adminSalesArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e51d3f" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#e51d3f" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = baseY - ratio * plotHeight

          return (
            <g key={ratio}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                className="admin-overview-grid-line"
              />
              <text x={padding.left - 10} y={y + 4} textAnchor="end" className="admin-overview-axis-label">
                {formatAxisValue(maxSales * ratio)}
              </text>
            </g>
          )
        })}

        <path d={salesArea} fill="url(#adminSalesArea)" />
        <path d={salesLine} className="admin-overview-sales-line" />
        <path d={orderLine} className="admin-overview-orders-line" />

        {labels.map((label, index) => {
          const shouldShow =
            index % labelStep === 0 || index === labels.length - 1

          if (!shouldShow) return null

          const x =
            padding.left +
            (index / Math.max(labels.length - 1, 1)) * plotWidth

          return (
            <text
              key={`${label}-${index}`}
              x={x}
              y={height - 8}
              textAnchor="middle"
              className="admin-overview-axis-label"
            >
              {label}
            </text>
          )
        })}
      </svg>
    </div>
  )
}

function OrderDetailsModal({ order, onClose }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="admin-overview-modal-backdrop" onClick={onClose}>
      <div
        className="admin-overview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Commande ${order.order_number}`}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="admin-overview-modal-close" onClick={onClose} aria-label="Fermer">
          <X size={18} />
        </button>

        <div className="admin-overview-modal-heading">
          <span>Commande</span>
          <h2>{order.order_number}</h2>
          <p>Passée le {formatDate(order.created_at, true)}</p>
        </div>

        <div className="admin-overview-modal-grid">
          <div>
            <span>Client</span>
            <strong>{order.customer_name}</strong>
            <small>{order.customer_phone}</small>
          </div>
          <div>
            <span>Livraison</span>
            <strong>{order.customer_city}</strong>
            <small>{order.address}</small>
          </div>
          <div>
            <span>Paiement</span>
            <strong>{getPaymentMethodLabel(order.payment_method)}</strong>
            <small>{getPaymentLabel(order.payment_status)}</small>
          </div>
          <div>
            <span>Statut</span>
            <strong className={`admin-overview-status admin-overview-status-${order.status || 'pending'}`}>
              {getStatusLabel(order.status)}
            </strong>
            <small>{formatNumber(order.items_count)} article(s)</small>
          </div>
        </div>

        <h3>Articles commandés</h3>

        <ul className="admin-overview-modal-items">
          {order.items?.length ? (
            order.items.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <span>
                  {item.name} <small>× {item.quantity}</small>
                </span>
                <strong>{formatPrice(item.line_total)}</strong>
              </li>
            ))
          ) : (
            <li className="empty">Détails d'articles indisponibles.</li>
          )}
        </ul>

        <div className="admin-overview-modal-total">
          <span>Total de la commande</span>
          <strong>{formatPrice(order.total)}</strong>
        </div>

        <Link to="/admin/commandes" className="admin-overview-modal-link" onClick={onClose}>
          Ouvrir dans la gestion des commandes
        </Link>
      </div>
    </div>
  )
}

function AdminDashboard() {
  const [overview, setOverview] = useState(null)
  const [chart, setChart] = useState(null)
  const [period, setPeriod] = useState('30d')
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [loading, setLoading] = useState(true)
  const [chartLoading, setChartLoading] = useState(true)
  const [error, setError] = useState('')
  const [chartError, setChartError] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)
  const chartRequestRef = useRef(0)

  const loadOverview = useCallback(async () => {
    try {
      const response = await api.get('/admin/dashboard/overview')
      setOverview(response.data)
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Impossible de charger la vue d’ensemble.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  const loadChart = useCallback(async (nextPeriod, nextYear) => {
    const requestId = ++chartRequestRef.current

    try {
      const params = { period: nextPeriod }

      if (nextPeriod === 'year') params.year = nextYear

      const response = await api.get('/admin/dashboard/chart', { params })

      if (requestId === chartRequestRef.current) setChart(response.data)
    } catch (err) {
      if (requestId === chartRequestRef.current) {
        setChartError(
          err.response?.data?.message ||
            'Impossible de charger le graphique.'
        )
      }
    } finally {
      if (requestId === chartRequestRef.current) setChartLoading(false)
    }
  }, [])

  useEffect(() => {
    api
      .get('/admin/dashboard/overview')
      .then((response) => setOverview(response.data))
      .catch((err) =>
        setError(
          err.response?.data?.message ||
            'Impossible de charger la vue d’ensemble.'
        )
      )
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const requestId = ++chartRequestRef.current
    const params = { period }

    if (period === 'year') params.year = year

    api
      .get('/admin/dashboard/chart', { params })
      .then((response) => {
        if (requestId === chartRequestRef.current) setChart(response.data)
      })
      .catch((err) => {
        if (requestId === chartRequestRef.current) {
          setChartError(
            err.response?.data?.message ||
              'Impossible de charger le graphique.'
          )
        }
      })
      .finally(() => {
        if (requestId === chartRequestRef.current) setChartLoading(false)
      })
  }, [period, year])

  const handleRefresh = async () => {
    setLoading(true)
    setChartLoading(true)
    setError('')
    setChartError('')

    await Promise.all([loadOverview(), loadChart(period, year)])
  }

  const handlePeriodChange = (nextPeriod) => {
    setChartLoading(true)
    setChartError('')
    setPeriod(nextPeriod)
  }

  const handleYearChange = (nextYear) => {
    setChartLoading(true)
    setChartError('')
    setYear(nextYear)
  }

  const kpis = useMemo(
    () => [
      {
        label: 'Chiffre d’affaires',
        value: formatPrice(overview?.monthly_revenue),
        meta: formatGrowth(overview?.revenue_growth),
        icon: CreditCard,
        tone: 'red',
      },
      {
        label: 'Commandes du mois',
        value: formatNumber(overview?.monthly_orders),
        meta: 'Commandes réellement enregistrées',
        icon: ShoppingBag,
        tone: 'blue',
      },
      {
        label: 'En attente de préparation',
        value: formatNumber(overview?.monthly_pending_orders),
        meta: 'Statut réel : en attente',
        icon: Clock,
        tone: 'orange',
      },
      {
        label: 'Valeur du stock',
        value: formatPrice(overview?.stock_value),
        meta: `${formatNumber(overview?.stock_quantity)} pièces en stock`,
        icon: Boxes,
        tone: 'green',
      },
    ],
    [overview]
  )

  const alerts = overview?.stock_alerts || []
  const activities = overview?.activities || []
  const recentOrders = overview?.recent_orders || []
  const availableYears = overview?.years?.length
    ? overview.years
    : [new Date().getFullYear()]
  const hasActivity = activities.some((item) => Number(item.value) > 0)

  return (
    <main className="admin-dashboard">
      <header className="admin-dashboard-header">
        <div>
          <span className="admin-dashboard-eyebrow">TABLEAU DE BORD</span>
          <h1>Vue d'ensemble</h1>
          <p>
            Activité réelle de Laalej Agricole : ventes, commandes, stock et
            alertes en cours.
          </p>
        </div>

        <button
          type="button"
          className="admin-dashboard-refresh"
          onClick={handleRefresh}
          disabled={loading || chartLoading}
        >
          <RefreshCw size={16} className={loading || chartLoading ? 'spinning' : ''} />
          Actualiser
        </button>
      </header>

      {error && (
        <div className="admin-overview-error">
          <span>{error}</span>
          <button type="button" onClick={loadOverview}>
            Réessayer
          </button>
        </div>
      )}

      <section className="admin-dashboard-stats" aria-label="Indicateurs clés">
        {kpis.map(({ label, value, meta, icon: Icon, tone }) => (
          <article key={label} className={`admin-dashboard-stat tone-${tone}`}>
            <div className="admin-dashboard-stat-icon">
              <Icon size={20} />
            </div>
            <div className="admin-dashboard-stat-body">
              <span>{label}</span>
              <strong>{loading && !overview ? '—' : value}</strong>
              <small>{meta}</small>
            </div>
          </article>
        ))}
      </section>

      <section className="admin-overview-main-grid">
        <article className="admin-overview-panel admin-overview-chart-panel">
          <header className="admin-overview-panel-header">
            <div>
              <h2>Évolution des Ventes &amp; Commandes</h2>
              <p>
                Données calculées à partir des commandes enregistrées, hors
                annulations et paiements échoués.
              </p>
            </div>

            <div className="admin-overview-filters">
              <div className="admin-overview-periods">
                {PERIODS.map((item) => (
                  <button
                    type="button"
                    key={item.value}
                    className={period === item.value ? 'active' : ''}
                    onClick={() => handlePeriodChange(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {period === 'year' && (
                <select value={year} onChange={(event) => handleYearChange(Number(event.target.value))} aria-label="Année">
                  {availableYears.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </header>

          <SalesChart chart={chart} loading={chartLoading} error={chartError} />

          <div className="admin-overview-legend">
            <span><i className="legend-sales" /> Ventes</span>
            <span><i className="legend-orders" /> Commandes</span>
          </div>
        </article>

        <div className="admin-overview-side">
          <article className="admin-overview-panel admin-overview-alerts">
            <header className="admin-overview-panel-header">
              <div>
                <h2>Alertes stock</h2>
                <p>
                  {formatNumber(overview?.stock_alert_count || 0)} produit(s) à
                  surveiller
                </p>
              </div>
              <Link to="/admin/alertes" className="admin-overview-see-all">
                Voir tout
              </Link>
            </header>

            {alerts.length ? (
              <ul className="admin-overview-alert-list">
                {alerts.map((product) => (
                  <li key={product.id}>
                    <div className={`admin-overview-alert-icon ${product.level}`}>
                      <AlertTriangle size={16} />
                    </div>
                    <div className="admin-overview-alert-info">
                      <strong>{product.name}</strong>
                      <span>
                        {product.reference || 'Sans référence'}
                        {product.brand ? ` · ${product.brand}` : ''}
                      </span>
                    </div>
                    <span className={`admin-overview-stock ${product.level}`}>
                      {formatNumber(product.stock)} en stock
                    </span>
                    <Link to="/admin/alertes" className="admin-overview-restock">
                      {product.level === 'critical' ? 'Commander' : 'Réassort'}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="admin-overview-empty">
                <CheckCircle size={22} />
                <strong>Aucune alerte stock</strong>
                <span>Tous les produits actifs ont un stock suffisant.</span>
              </div>
            )}
          </article>

          <article className="admin-overview-panel admin-overview-activity">
            <header className="admin-overview-panel-header">
              <div>
                <h2>Activités internes</h2>
                <p>Tâches réelles à traiter</p>
              </div>
            </header>

            {hasActivity ? (
              <div className="admin-overview-activity-grid">
                {activities.map((item) => (
                  <div key={item.label} className={`activity-item tone-${item.tone}`}>
                    <strong>{formatNumber(item.value)}</strong>
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="admin-overview-empty">
                <CheckCircle size={22} />
                <strong>Aucune action requise</strong>
                <span>Commandes et stock sont à jour.</span>
              </div>
            )}

            <Link to="/admin/commandes" className="admin-overview-activity-link">
              Gérer les commandes
            </Link>
          </article>
        </div>
      </section>

      <section className="admin-overview-panel admin-overview-orders">
        <header className="admin-overview-panel-header">
          <div>
            <h2>Dernières commandes</h2>
            <p>Les 5 commandes les plus récentes, issues de la base réelle.</p>
          </div>
          <Link to="/admin/commandes" className="admin-overview-see-all">
            Voir toutes les commandes
          </Link>
        </header>

        <div className="admin-overview-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Référence</th>
                <th>Client</th>
                <th>Date</th>
                <th>Articles</th>
                <th>Montant</th>
                <th>Paiement</th>
                <th>Statut</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {recentOrders.length ? (
                recentOrders.map((order) => (
                  <tr key={order.id}>
                    <td className="reference">{order.order_number}</td>
                    <td>
                      <strong>{order.customer_name}</strong>
                      <small>{order.customer_city}</small>
                    </td>
                    <td>{formatDate(order.created_at, true)}</td>
                    <td>{formatNumber(order.items_count)}</td>
                    <td className="amount">{formatPrice(order.total)}</td>
                    <td>
                      <span className="admin-overview-payment">
                        {getPaymentMethodLabel(order.payment_method)}
                      </span>
                      <small>{getPaymentLabel(order.payment_status)}</small>
                    </td>
                    <td>
                      <span className={`admin-overview-status admin-overview-status-${order.status || 'pending'}`}>
                        {getStatusLabel(order.status)}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="admin-overview-detail"
                        onClick={() => setSelectedOrder(order)}
                      >
                        <Eye size={15} /> Détails
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8" className="empty">
                    <Package size={20} /> Aucune commande enregistrée.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedOrder && (
        <OrderDetailsModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />
      )}
    </main>
  )
}

export default AdminDashboard
