
import { useEffect, useMemo, useState } from 'react'

import {
  Package,
  RefreshCw,
  Truck,
  CheckCircle,
  Clock,
  Eye,
  X,
  Search,
  Phone,
  Mail,
  MapPin,
  CreditCard,
} from 'lucide-react'

import api from '../services/api'
import './AdminOrders.css'

// ==========================================
// OPTIONS DES STATUTS
// ==========================================

const statusOptions = [
  { value: 'pending', label: 'En attente' },
  { value: 'processing', label: 'En préparation' },
  { value: 'shipped', label: 'Expédiée' },
  { value: 'delivered', label: 'Livrée' },
  { value: 'cancelled', label: 'Annulée' },
]

const statusTransitions = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
}

const paymentStatusOptions = [
  { value: 'pending', label: 'En attente' },
  { value: 'paid', label: 'Payé' },
  { value: 'failed', label: 'Échoué' },
  { value: 'refunded', label: 'Remboursé' },
]

const getAvailableStatuses = (currentStatus) => {
  return [
    currentStatus,
    ...(statusTransitions[currentStatus] || []),
  ]
}

// ==========================================
// LABELS
// ==========================================

const getStatusLabel = (status) => {
  return (
    statusOptions.find((item) => item.value === status)?.label ||
    status ||
    '—'
  )
}

const getPaymentStatusLabel = (status) => {
  return (
    paymentStatusOptions.find((item) => item.value === status)?.label ||
    status ||
    '—'
  )
}

const getPaymentMethodLabel = (method) => {
  const methods = {
    cash_on_delivery: 'Paiement à la livraison',
    bank_transfer: 'Virement bancaire',
  }

  return methods[method] || method || '—'
}

// ==========================================
// COMPONENT
// ==========================================

function AdminOrders() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [updating, setUpdating] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [search, setSearch] = useState('')
  const [selectedOrder, setSelectedOrder] = useState(null)

  // ========================================
  // CHARGER LES COMMANDES
  // ========================================

  const fetchOrders = async () => {
    try {
      setError('')
      setRefreshing(true)

      const response = await api.get('/admin/orders')
      const data = response.data

      setOrders(Array.isArray(data.data) ? data.data : [])
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Impossible de charger les commandes.'
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    fetchOrders()
  }, [])

  // ========================================
  // SYNCHRONISER UNE COMMANDE
  // ========================================

  const syncOrder = (updatedOrder, orderId) => {
    if (!updatedOrder) return

    setOrders((currentOrders) =>
      currentOrders.map((order) =>
        order.id === orderId
          ? { ...order, ...updatedOrder }
          : order
      )
    )

    setSelectedOrder((current) =>
      current?.id === orderId
        ? { ...current, ...updatedOrder }
        : current
    )
  }

  // ========================================
  // MODIFIER LE STATUT DE LA COMMANDE
  // ========================================

  const updateStatus = async (orderId, status) => {
    const currentOrder = orders.find(
      (order) => order.id === orderId
    )

    if (!currentOrder) return

    const allowedStatuses = getAvailableStatuses(
      currentOrder.status
    )

    if (!allowedStatuses.includes(status)) {
      setError('Cette transition de statut n’est pas autorisée.')
      return
    }

    try {
      setUpdating(orderId)
      setError('')
      setSuccess('')

      const response = await api.patch(
        `/admin/orders/${orderId}/status`,
        { status }
      )

      const updatedOrder = response.data.data

      syncOrder(updatedOrder, orderId)

      setSuccess(
        `Commande mise à jour : ${getStatusLabel(status)}.`
      )
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Impossible de modifier le statut de la commande.'
      )
    } finally {
      setUpdating(null)
    }
  }

  // ========================================
  // MODIFIER LE STATUT DU PAIEMENT
  // ========================================

  const updatePaymentStatus = async (
    orderId,
    payment_status
  ) => {
    try {
      setUpdating(orderId)
      setError('')
      setSuccess('')

      const response = await api.patch(
        `/admin/orders/${orderId}/payment-status`,
        { payment_status }
      )

      const updatedOrder = response.data.data

      syncOrder(updatedOrder, orderId)

      setSuccess(response.data?.message || 'Statut du paiement mis à jour.')
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Impossible de modifier le statut du paiement.'
      )
    } finally {
      setUpdating(null)
    }
  }

  // ========================================
  // FORMATAGE
  // ========================================

  const formatPrice = (price) =>
    `${Number(price || 0).toLocaleString('fr-FR')} DH`

  const formatDate = (date) =>
    date
      ? new Date(date).toLocaleDateString('fr-FR', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
      : '—'

  // ========================================
  // RECHERCHE
  // ========================================

  const filteredOrders = useMemo(() => {
    const value = search.trim().toLowerCase()

    if (!value) return orders

    return orders.filter((order) => {
      const customer = order.shipping_name || order.user?.name || ''
      const city = order.shipping_city || ''
      const number = order.order_number || ''
      const phone = order.shipping_phone || ''

      return (
        String(number).toLowerCase().includes(value) ||
        String(customer).toLowerCase().includes(value) ||
        String(city).toLowerCase().includes(value) ||
        String(phone).toLowerCase().includes(value)
      )
    })
  }, [orders, search])

  // ========================================
  // STATISTIQUES
  // ========================================

  const statistics = useMemo(() => ({
    total: orders.length,
    pending: orders.filter((o) => o.status === 'pending').length,
    shipped: orders.filter((o) => o.status === 'shipped').length,
    delivered: orders.filter((o) => o.status === 'delivered').length,
  }), [orders])

  // ========================================
  // LOADING
  // ========================================

  if (loading) {
    return (
      <div className="admin-orders-loading">
        Chargement des commandes...
      </div>
    )
  }

  // ========================================
  // INTERFACE
  // ========================================

  return (
    <main className="admin-orders-page">

      {/* HEADER */}

      <div className="admin-orders-header">
        <div>
          <span className="admin-orders-eyebrow">
            ADMINISTRATION
          </span>

          <h1>Gestion des commandes</h1>

          <p>
            Suivez les commandes, les paiements et les livraisons de vos clients.
          </p>
        </div>

        <button
          className="admin-refresh-button"
          onClick={fetchOrders}
          type="button"
          disabled={refreshing}
        >
          <RefreshCw
            size={17}
            className={refreshing ? 'admin-spin' : ''}
          />
          Actualiser
        </button>
      </div>

      {/* STATISTIQUES */}

      <div className="admin-orders-summary">

        <div className="admin-summary-card">
          <Package size={22} />
          <div>
            <strong>{statistics.total}</strong>
            <span>Commandes affichées</span>
          </div>
        </div>

        <div className="admin-summary-card">
          <Clock size={22} />
          <div>
            <strong>{statistics.pending}</strong>
            <span>En attente</span>
          </div>
        </div>

        <div className="admin-summary-card">
          <Truck size={22} />
          <div>
            <strong>{statistics.shipped}</strong>
            <span>Expédiées</span>
          </div>
        </div>

        <div className="admin-summary-card">
          <CheckCircle size={22} />
          <div>
            <strong>{statistics.delivered}</strong>
            <span>Livrées</span>
          </div>
        </div>

      </div>

      {/* MESSAGES */}

      {error && (
        <div className="admin-orders-error">
          {error}
        </div>
      )}

      {success && (
        <div className="admin-orders-success">
          {success}
        </div>
      )}

      {/* TABLE DES COMMANDES */}

      <section className="admin-orders-table-card">

        <div className="admin-table-heading">
          <div>
            <h2>Liste des commandes</h2>
            <span>{filteredOrders.length} commande(s)</span>
          </div>

          <div className="admin-orders-search">
            <Search size={17} />

            <input
              type="text"
              placeholder="Rechercher une commande..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="admin-orders-empty">
            Aucune commande trouvée.
          </div>
        ) : (
          <div className="admin-orders-table-wrapper">
            <table className="admin-orders-table">

              <thead>
                <tr>
                  <th>Commande</th>
                  <th>Client / Société</th>
                  <th>Contact & Ville</th>
                  <th>Date</th>
                  <th>Montant</th>
                  <th>Paiement</th>
                  <th>Statut</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {filteredOrders.map((order) => (
                  <tr key={order.id}>

                    <td>
                      <strong>{order.order_number}</strong>
                      <small>ID #{order.id}</small>
                    </td>

                    <td>
                      <strong>
                        {order.shipping_name || order.user?.name || 'Client'}
                      </strong>
                      <small>
                        {order.shipping_email || order.user?.email || '—'}
                      </small>
                    </td>

                    <td>
                      <strong>{order.shipping_phone || '—'}</strong>
                      <small>{order.shipping_city || '—'}</small>
                    </td>

                    <td>{formatDate(order.created_at)}</td>

                    <td className="admin-order-price">
                      {formatPrice(order.total)}
                    </td>

                    <td>
                      <strong className="admin-payment-method">
                        {getPaymentMethodLabel(order.payment_method)}
                      </strong>

                      <span
                        className={`admin-payment-badge ${order.payment_status || 'pending'}`}
                      >
                        {getPaymentStatusLabel(order.payment_status)}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`admin-status-badge ${order.status}`}
                      >
                        {getStatusLabel(order.status)}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="admin-manage-button"
                        onClick={() => {
                          setSelectedOrder(order)
                          setError('')
                          setSuccess('')
                        }}
                      >
                        <Eye size={15} />
                        Gérer
                      </button>
                    </td>

                  </tr>
                ))}
              </tbody>

            </table>
          </div>
        )}
      </section>

      {/* MODAL DETAILS COMMANDE */}

      {selectedOrder && (
        <div
          className="admin-order-modal-overlay"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="admin-order-modal"
            onClick={(e) => e.stopPropagation()}
          >

            {/* HEADER */}

            <div className="admin-order-modal-header">
              <h2>
                Commande #{selectedOrder.order_number}
                {' - '}
                {selectedOrder.shipping_name ||
                  selectedOrder.user?.name ||
                  'Client'}
              </h2>

              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setSelectedOrder(null)}
                aria-label="Fermer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="admin-order-modal-body">

              {/* CLIENT + ADRESSE */}

              <div className="admin-order-info-row">

                <section className="admin-order-modal-section">
                  <h3>CLIENT</h3>

                  <div className="admin-client-info">
                    <strong>
                      {selectedOrder.shipping_name ||
                        selectedOrder.user?.name ||
                        '—'}
                    </strong>

                    {(selectedOrder.company_name ||
                      selectedOrder.user?.company_name) && (
                      <span>
                        {selectedOrder.company_name ||
                          selectedOrder.user?.company_name}
                      </span>
                    )}

                    <span>
                      <Phone size={14} />
                      {selectedOrder.shipping_phone || '—'}
                    </span>

                    {(selectedOrder.shipping_email ||
                      selectedOrder.user?.email) && (
                      <span>
                        <Mail size={14} />
                        {selectedOrder.shipping_email ||
                          selectedOrder.user?.email}
                      </span>
                    )}
                  </div>
                </section>

                <section className="admin-order-modal-section">
                  <h3>ADRESSE DE LIVRAISON</h3>

                  <p className="admin-order-address-text">
                    <MapPin size={15} />
                    {selectedOrder.shipping_address || '—'}
                    {selectedOrder.shipping_city
                      ? `, ${selectedOrder.shipping_city}`
                      : ''}
                    {selectedOrder.shipping_postal_code
                      ? `, ${selectedOrder.shipping_postal_code}`
                      : ''}
                  </p>

                  <p className="admin-order-payment-line">
                    <CreditCard size={15} />
                    Paiement :{' '}
                    <strong>
                      {getPaymentMethodLabel(selectedOrder.payment_method)}
                    </strong>
                  </p>
                </section>

              </div>

              {/* ARTICLES COMMANDÉS */}

              <section className="admin-order-modal-section">
                <h3>ARTICLES COMMANDÉS</h3>

                <div className="admin-orders-table-wrapper">
                  <table className="admin-order-products">

                    <thead>
                      <tr>
                        <th>Article</th>
                        <th>Quantité</th>
                        <th>Prix unitaire</th>
                        <th>Total</th>
                      </tr>
                    </thead>

                    <tbody>
                      {(selectedOrder.items || []).map((item) => (
                        <tr key={item.id}>
                          <td>
                            <strong>
                              {item.product_name ||
                                item.product?.name ||
                                'Produit'}
                              {item.product?.brand
                                ? ` (${item.product.brand})`
                                : ''}
                            </strong>
                          </td>

                          <td>{item.quantity}</td>

                          <td>{formatPrice(item.unit_price)}</td>

                          <td>
                            <strong>
                              {formatPrice(item.line_total)}
                            </strong>
                          </td>
                        </tr>
                      ))}

                      {(!selectedOrder.items ||
                        selectedOrder.items.length === 0) && (
                        <tr>
                          <td colSpan="4">
                            Aucun article trouvé.
                          </td>
                        </tr>
                      )}

                      <tr className="admin-delivery-row">
                        <td>
                          <strong>Livraison partout au Maroc :</strong>
                        </td>

                        <td colSpan="3">
                          <strong>
                            {Number(selectedOrder.shipping_cost || 0) === 0
                              ? 'Gratuite'
                              : formatPrice(selectedOrder.shipping_cost)}
                          </strong>
                        </td>
                      </tr>
                    </tbody>

                  </table>
                </div>

                <div className="admin-order-total">
                  <span>TOTAL COMMANDE :</span>
                  <strong>{formatPrice(selectedOrder.total)}</strong>
                </div>
              </section>

              {/* MODIFIER ETAT */}

              <section className="admin-order-modal-section">
                <h3>MODIFIER L'ÉTAT DE LA COMMANDE</h3>

                <div className="admin-order-management">

                  <div>
                    <label>Statut de la commande</label>

                    <select
                      value={selectedOrder.status || 'pending'}
                      disabled={
                        updating === selectedOrder.id ||
                        getAvailableStatuses(selectedOrder.status).length <= 1
                      }
                      onChange={(e) =>
                        updateStatus(selectedOrder.id, e.target.value)
                      }
                    >
                      {getAvailableStatuses(selectedOrder.status).map(
                        (statusValue) => {
                          const status = statusOptions.find(
                            (item) => item.value === statusValue
                          )

                          return (
                            <option
                              key={statusValue}
                              value={statusValue}
                            >
                              {status?.label || statusValue}
                            </option>
                          )
                        }
                      )}
                    </select>

                    {getAvailableStatuses(selectedOrder.status).length <= 1 && (
                      <small>
                        Cette commande ne peut plus changer de statut.
                      </small>
                    )}
                  </div>

                  <div>
                    <label>Statut du paiement</label>

                    <select
                      value={selectedOrder.payment_status || 'pending'}
                      disabled={updating === selectedOrder.id}
                      onChange={(e) =>
                        updatePaymentStatus(
                          selectedOrder.id,
                          e.target.value
                        )
                      }
                    >
                      {paymentStatusOptions.map((status) => (
                        <option
                          key={status.value}
                          value={status.value}
                        >
                          {status.label}
                        </option>
                      ))}
                    </select>
                  </div>

                </div>

                {updating === selectedOrder.id && (
                  <small className="admin-updating">
                    Mise à jour en cours...
                  </small>
                )}
              </section>

              {/* NOTES */}

              {selectedOrder.notes && (
                <section className="admin-order-modal-section">
                  <h3>NOTES DE LA COMMANDE</h3>
                  <p>{selectedOrder.notes}</p>
                </section>
              )}

            </div>
          </div>
        </div>
      )}

    </main>
  )
}

export default AdminOrders
