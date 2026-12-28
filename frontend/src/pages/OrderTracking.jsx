import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  Clock3,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import api from '../services/api'
import './OrderTracking.css'

const TRACKING_STEPS = [
  { title: 'Validée', description: 'Commande reçue' },
  { title: 'En préparation', description: 'Dépôt Casablanca' },
  { title: 'Expédiée', description: 'En acheminement' },
  { title: 'Livrée', description: 'Remis en main propre' },
]

const STATUS_LABELS = {
  pending: 'En cours de préparation',
  confirmed: 'En préparation',
  processing: 'En préparation',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
}

const STEP_INDEX_BY_STATUS = {
  pending: 1,
  confirmed: 1,
  processing: 1,
  shipped: 2,
  delivered: TRACKING_STEPS.length,
  cancelled: -1,
}

const EXAMPLE_ORDERS = ['LA-71310', 'LA-8495', 'LA-8494']
const WHATSAPP_URL =
  'https://wa.me/212658491089?text=Bonjour%2C%20je%20souhaite%20suivre%20ma%20commande%20Laalej%20Agricole'
const PHONE_HREF = 'tel:+212658491089'

function formatPrice(price) {
  return `${Number(price || 0).toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  })} DH`
}

function formatDateTime(date) {
  if (!date) return 'Date non disponible'

  const parsedDate = new Date(date)

  if (Number.isNaN(parsedDate.getTime())) {
    return 'Date non disponible'
  }

  return `${parsedDate.toLocaleDateString('fr-FR')} à ${parsedDate.toLocaleTimeString(
    'fr-FR',
    {
      hour: '2-digit',
      minute: '2-digit',
    }
  )}`
}

function getProductImage(item) {
  const image =
    item?.product?.image_url ||
    item?.product?.image ||
    item?.product?.image_path ||
    item?.image_url ||
    item?.image ||
    null

  if (!image) return null
  if (/^https?:\/\//i.test(image)) return image

  const cleanPath = String(image)
    .replace(/^\/+/, '')
    .replace(/^storage\//, '')

  return `http://127.0.0.1:8000/storage/${cleanPath}`
}

function normalizeOrderNumber(value) {
  return String(value || '').trim().toUpperCase()
}

function getStatusLabel(status) {
  return STATUS_LABELS[status] || 'Statut en cours de mise à jour'
}

function getTrackingIndex(status) {
  return STEP_INDEX_BY_STATUS[status] ?? 0
}

function getPaymentMethodLabel(method) {
  if (method === 'cash_on_delivery') return 'Paiement à la livraison'
  if (method === 'bank_transfer') return 'Virement bancaire'
  return 'Non renseigné'
}

function getCarrierLabel(status, trackingIndex) {
  if (status === 'cancelled') return 'Commande annulée'
  if (trackingIndex >= 2) return 'Logistique Laalej Express (J+1)'
  return "En cours d'assignation"
}

export default function OrderTracking() {
  const navigate = useNavigate()
  const [orderNumber, setOrderNumber] = useState('')
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)

  const searchOrder = async (rawValue) => {
    const value = normalizeOrderNumber(rawValue)

    if (!value) {
      setError('Veuillez saisir un numéro de commande.')
      setOrder(null)
      setHasSearched(true)
      return
    }

    if (!/^LA-[A-Z0-9]{4,12}$/.test(value)) {
      setError(
        "Ce numéro de commande n'est pas valide. Le format attendu est LA- suivi de 4 à 12 caractères."
      )
      setOrder(null)
      setHasSearched(true)
      return
    }

    setLoading(true)
    setError('')
    setOrder(null)
    setHasSearched(true)

    try {
      const response = await api.get('/orders', {
        params: { order_number: value, per_page: 1 },
      })
      const results = response.data?.data
      const foundOrder = Array.isArray(results) ? results[0] : null

      if (!foundOrder) {
        setError(
          `Aucune commande ne correspond au numéro ${value}. Vérifiez la saisie ou contactez notre équipe logistique.`
        )
        return
      }

      setOrder(foundOrder)
    } catch (err) {
      if (err.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        navigate('/login')
        return
      }

      setError(
        'Le suivi est momentanément indisponible. Veuillez réessayer dans quelques instants.'
      )
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    searchOrder(orderNumber)
  }

  const handleExample = (value) => {
    setOrderNumber(value)
    searchOrder(value)
  }

  const items = Array.isArray(order?.items) ? order.items : []
  const trackingIndex = getTrackingIndex(order?.status)
  const isCancelled = trackingIndex === -1
  const isDelivered = trackingIndex === TRACKING_STEPS.length
  const addressParts = [
    order?.shipping_address,
    order?.shipping_city,
    order?.shipping_postal_code,
  ].filter(Boolean)

  return (
    <main className="tracking-page">
      <section className="tracking-hero">
        <span className="tracking-badge">
          <Truck size={14} />
          Livraison Express partout au Maroc
        </span>

        <h1>Suivi de votre commande</h1>
        <p>
          Saisissez votre numéro de commande pour connaître en temps réel
          l'avancement de votre expédition et la date estimée de livraison.
        </p>

        <span className="tracking-secure-note">
          <ShieldCheck size={14} />
          Suivi sécurisé : seules vos commandes sont accessibles.
        </span>

        <form className="tracking-search" onSubmit={handleSubmit}>
          <div className="tracking-input-wrap">
            <Search size={18} />
            <input
              type="text"
              value={orderNumber}
              onChange={(event) => setOrderNumber(event.target.value)}
              placeholder="Ex. : LA-24455"
              aria-label="Numéro de commande"
              autoComplete="off"
            />
          </div>

          <button className="tracking-submit" type="submit" disabled={loading}>
            <Search size={17} />
            {loading ? 'Recherche...' : 'Suivre ma commande'}
          </button>
        </form>

        <div className="tracking-examples">
          <span>Exemples :</span>
          {EXAMPLE_ORDERS.map((number) => (
            <button
              className="tracking-example"
              type="button"
              key={number}
              onClick={() => handleExample(number)}
            >
              {number}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="tracking-alert" role="alert" aria-live="polite">
          <Search size={18} />
          <span>{error}</span>
        </div>
      )}

      {!hasSearched && !loading && (
        <section className="tracking-placeholder">
          <Package size={34} />
          <h2>Votre suivi apparaîtra ici</h2>
          <p>
            Saisissez votre numéro de commande pour afficher l'état de votre
            expédition.
          </p>
        </section>
      )}

      {order && (
        <section className="tracking-result" aria-live="polite">
          <div className="tracking-result-head">
            <div>
              <span className="tracking-eyebrow">SUIVI EN TEMPS RÉEL</span>
              <h2>Commande #{order.order_number}</h2>
              <p className="tracking-order-date">
                Passée le {formatDateTime(order.created_at)}
              </p>
            </div>

            <span className={`tracking-status tracking-status--${order.status}`}>
              Statut : {getStatusLabel(order.status)}.
            </span>
          </div>

          <div className="tracking-timeline-card">
            <div className="tracking-card-title">
              <Truck size={18} />
              <h3>Avancement de la livraison</h3>
            </div>

            {isCancelled && (
              <p className="tracking-cancelled-note">
                Cette commande a été annulée. Le suivi de livraison est arrêté.
              </p>
            )}

            <div className="tracking-timeline">
              {TRACKING_STEPS.map((step, index) => {
                let state = 'upcoming'

                if (isCancelled) {
                  state = 'cancelled'
                } else if (isDelivered || index < trackingIndex) {
                  state = 'done'
                } else if (index === trackingIndex) {
                  state = 'current'
                }

                const StepIcon =
                  state === 'done' ? Check : state === 'current' ? Clock3 : Package

                return (
                  <div
                    className={`tracking-step tracking-step--${state}`}
                    key={step.title}
                  >
                    <span className="tracking-step-icon">
                      <StepIcon size={17} />
                    </span>
                    <div className="tracking-step-copy">
                      <strong>{step.title}</strong>
                      <span>{step.description}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="tracking-content-grid">
            <section className="tracking-card tracking-items-card">
              <div className="tracking-card-title">
                <Package size={18} />
                <h3>Articles commandés</h3>
              </div>

              <div className="tracking-items-head">
                <span>Produit</span>
                <span>Quantité</span>
                <span>Prix unitaire</span>
                <span>Total</span>
              </div>

              {items.length ? (
                <div className="tracking-items-list">
                  {items.map((item) => {
                    const image = getProductImage(item)
                    const name = item.product_name || item.product?.name || 'Produit'

                    return (
                      <div
                        className="tracking-item"
                        key={item.id || item.product_id || name}
                      >
                        <div className="tracking-item-product">
                          {image ? (
                            <img src={image} alt={name} />
                          ) : (
                            <span className="tracking-item-placeholder">
                              <Package size={19} />
                            </span>
                          )}
                          <div>
                            <strong>{name}</strong>
                            {item.product_reference && (
                              <small>Réf. {item.product_reference}</small>
                            )}
                          </div>
                        </div>
                        <span className="tracking-item-qty">{item.quantity}</span>
                        <span className="tracking-item-price">
                          {formatPrice(item.unit_price)}
                        </span>
                        <strong className="tracking-item-total">
                          {formatPrice(item.line_total)}
                        </strong>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="tracking-empty-items">
                  Aucun article disponible pour cette commande.
                </p>
              )}

              <div className="tracking-items-total">
                <span>Total des articles</span>
                <strong>{formatPrice(order.subtotal)}</strong>
              </div>
            </section>

            <aside className="tracking-side">
              <section className="tracking-card tracking-summary-card">
                <div className="tracking-card-title">
                  <ShieldCheck size={18} />
                  <h3>Résumé de la commande</h3>
                </div>

                <div className="tracking-summary-row">
                  <span>Sous-total</span>
                  <strong>{formatPrice(order.subtotal)}</strong>
                </div>
                <div className="tracking-summary-row">
                  <span>Livraison</span>
                  <strong
                    className={
                      Number(order.shipping_cost) === 0 ? 'is-free' : undefined
                    }
                  >
                    {Number(order.shipping_cost) === 0
                      ? 'Gratuite'
                      : formatPrice(order.shipping_cost)}
                  </strong>
                </div>
                <div className="tracking-summary-total">
                  <span>Total TTC</span>
                  <strong>{formatPrice(order.total)}</strong>
                </div>
              </section>

              <section className="tracking-card tracking-delivery-card">
                <div className="tracking-card-title">
                  <MapPin size={18} />
                  <h3>Détails de livraison</h3>
                </div>

                <dl className="tracking-delivery-list">
                  <div>
                    <dt>Destinataire</dt>
                    <dd>{order.shipping_name}</dd>
                  </div>
                  <div>
                    <dt>Téléphone</dt>
                    <dd>{order.shipping_phone}</dd>
                  </div>
                  <div>
                    <dt>Adresse de livraison</dt>
                    <dd>{addressParts.join(', ')}</dd>
                  </div>
                  <div>
                    <dt>Mode de règlement</dt>
                    <dd>{getPaymentMethodLabel(order.payment_method)}</dd>
                  </div>
                  <div>
                    <dt>Transporteur assigné</dt>
                    <dd>{getCarrierLabel(order.status, trackingIndex)}</dd>
                  </div>
                </dl>
              </section>
            </aside>
          </div>

          <Link to="/mon-compte" className="tracking-back">
            <ArrowLeft size={16} />
            Retour à mon compte
          </Link>
        </section>
      )}

      <section className="tracking-contact">
        <div>
          <span className="tracking-eyebrow">SUPPORT LOGISTIQUE</span>
          <h2>Une question sur votre expédition ?</h2>
          <p>
            Notre équipe logistique est disponible 7j/7 pour vous renseigner.
          </p>
        </div>

        <div className="tracking-contact-actions">
          <a className="tracking-contact-btn" href={PHONE_HREF}>
            <Phone size={17} />
            Appeler le +212 6 58 49 10 89
          </a>
          <a
            className="tracking-contact-btn tracking-contact-btn--whatsapp"
            href={WHATSAPP_URL}
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={17} />
            WhatsApp
          </a>
        </div>
      </section>
    </main>
  )
}
