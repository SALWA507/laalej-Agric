import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Download,
  Eye,
  FileText,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  Phone,
  X,
} from 'lucide-react'

import api from '../services/api'
import './AdminPriceRequests.css'

const STATUS_LABELS = {
  pending: 'À traiter',
  processing: 'En cours de traitement',
  quoted: 'Devis envoyé',
  accepted: 'Accepté',
  rejected: 'Refusé',
  expired: 'Expiré',
}

const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
]

const formatDate = (value, withTime = false) => {
  if (!value) return '—'

  return new Date(value).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

const formatPrice = (value) => {
  if (value === null || value === undefined || value === '') return '—'

  return `${Number(value).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} DH`
}

const getStatusLabel = (status) => STATUS_LABELS[status] || status || '—'

const getRequestNumber = (request) =>
  request?.request_number ||
  (request?.id ? `DEV-${String(request.id).padStart(3, '0')}` : '—')

const getCustomerName = (request) =>
  request?.company_name ||
  request?.customer_name ||
  request?.user?.company_name ||
  [request?.user?.first_name, request?.user?.last_name].filter(Boolean).join(' ') ||
  request?.user?.name ||
  '—'

const getPhone = (request) =>
  request?.phone || request?.user?.phone || '—'

const getRegion = (request) =>
  request?.region || request?.city || request?.user?.city || '—'

const getComponent = (request) =>
  request?.component_name || request?.product?.name || '—'

const getMachine = (request) => request?.machine_name || '—'

const hasQuote = (request) =>
  Boolean(request?.quote_number || request?.quoted_amount)

const buildParams = (currentFilters, currentPage) => ({
  search: currentFilters.search,
  status: currentFilters.status,
  region: currentFilters.region,
  page: currentPage,
  per_page: 15,
})

function DetailsModal({ request, onClose, onReply, onStatusChange, busy }) {
  return (
    <div className="admin-quotes-modal-backdrop" onClick={onClose}>
      <div
        className="admin-quotes-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Demande ${getRequestNumber(request)}`}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="admin-quotes-modal-close" onClick={onClose} aria-label="Fermer">
          <X size={18} />
        </button>

        <div className="admin-quotes-modal-heading">
          <span>DEMANDE SUR-MESURE</span>
          <h2>{getRequestNumber(request)}</h2>
          <p>Créée le {formatDate(request.created_at, true)}</p>
        </div>

        <div className={`admin-quotes-status admin-quotes-status-${request.status || 'pending'}`}>
          {getStatusLabel(request.status)}
        </div>

        <div className="admin-quotes-detail-grid">
          <div>
            <span>Agriculteur / Société</span>
            <strong>{getCustomerName(request)}</strong>
          </div>
          <div>
            <span>Téléphone</span>
            <strong>{getPhone(request)}</strong>
          </div>
          <div>
            <span>Email</span>
            <strong>{request.email || request.user?.email || '—'}</strong>
          </div>
          <div>
            <span>Région</span>
            <strong>{getRegion(request)}</strong>
          </div>
          <div>
            <span>Composant recherché</span>
            <strong>{getComponent(request)}</strong>
          </div>
          <div>
            <span>Machine / équipement</span>
            <strong>{getMachine(request)}</strong>
          </div>
          <div>
            <span>Quantité</span>
            <strong>{request.quantity ?? '—'}</strong>
          </div>
          <div>
            <span>Adresse</span>
            <strong>{request.address || '—'}</strong>
          </div>
        </div>

        <div className="admin-quotes-detail-block">
          <h3>Description du besoin</h3>
          <p>{request.description || request.notes || 'Aucune description fournie.'}</p>
        </div>

        {request.attachment_url && (
          <a className="admin-quotes-attachment" href={request.attachment_url} target="_blank" rel="noreferrer">
            <FileText size={15} /> Consulter le document joint
          </a>
        )}

        {hasQuote(request) && (
          <div className="admin-quotes-detail-block quote">
            <h3>Proposition envoyée</h3>
            <div className="admin-quotes-quote-grid">
              <div>
                <span>N° devis</span>
                <strong>{request.quote_number || '—'}</strong>
              </div>
              <div>
                <span>Prix proposé</span>
                <strong>{formatPrice(request.quoted_amount)}</strong>
              </div>
              <div>
                <span>Envoyé le</span>
                <strong>{formatDate(request.quoted_at)}</strong>
              </div>
              <div>
                <span>Valable jusqu'au</span>
                <strong>{formatDate(request.valid_until)}</strong>
              </div>
            </div>
            <p>{request.quote_notes || request.admin_comment || 'Aucune condition renseignée.'}</p>
            {request.client_response_at && (
              <p className="admin-quotes-client-response">
                {`Réponse client (${formatDate(request.client_response_at, true)}) : ${STATUS_LABELS[request.status] || request.status}${request.client_response_notes ? ` — ${request.client_response_notes}` : ''}`}
              </p>
            )}
          </div>
        )}

        <div className="admin-quotes-modal-actions">
          <label>
            Statut
            <select
              value={request.status || 'pending'}
              onChange={(event) => onStatusChange(request.id, event.target.value)}
              disabled={busy}
            >
              {STATUS_OPTIONS.filter((item) => item.value).map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <button type="button" onClick={() => onReply(request)} disabled={busy}>
            {hasQuote(request) ? 'Modifier le devis' : 'Répondre à la demande'}
          </button>
        </div>
      </div>
    </div>
  )
}

function ReplyModal({ request, form, setForm, onClose, onSubmit, busy, error }) {
  const update = (field, value) =>
    setForm((current) => ({ ...current, [field]: value }))

  return (
    <div className="admin-quotes-modal-backdrop" onClick={onClose}>
      <div
        className="admin-quotes-modal admin-quotes-reply-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`Répondre à ${getRequestNumber(request)}`}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="admin-quotes-modal-close" onClick={onClose} aria-label="Fermer">
          <X size={18} />
        </button>

        <div className="admin-quotes-modal-heading">
          <span>PROPOSITION COMMERCIALE</span>
          <h2>Répondre à {getRequestNumber(request)}</h2>
          <p>{getCustomerName(request)} · {getComponent(request)}</p>
        </div>

        <div className="admin-quotes-reply-context">
          <div><span>Machine</span><strong>{getMachine(request)}</strong></div>
          <div><span>Quantité</span><strong>{request.quantity ?? '—'}</strong></div>
          <div><span>Région</span><strong>{getRegion(request)}</strong></div>
          <div><span>Téléphone</span><strong>{getPhone(request)}</strong></div>
        </div>

        <div className="admin-quotes-form-grid">
          <label>
            Prix proposé (DH) *
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.quoted_amount}
              onChange={(event) => update('quoted_amount', event.target.value)}
            />
          </label>
          <label>
            N° de devis
            <input
              value={form.quote_number}
              onChange={(event) => update('quote_number', event.target.value)}
              placeholder="Généré automatiquement"
            />
          </label>
          <label>
            Conseiller
            <input
              value={form.advisor_name}
              onChange={(event) => update('advisor_name', event.target.value)}
            />
          </label>
          <label>
            Valable jusqu'au
            <input
              type="date"
              value={form.valid_until}
              onChange={(event) => update('valid_until', event.target.value)}
            />
          </label>
          <label>
            Délai de livraison estimé
            <input
              value={form.delivery_time}
              onChange={(event) => update('delivery_time', event.target.value)}
              placeholder="Ex. : 7 à 10 jours"
            />
          </label>
          <label>
            Conditions de paiement
            <input
              value={form.payment_terms}
              onChange={(event) => update('payment_terms', event.target.value)}
              placeholder="Ex. : 50 % à la commande"
            />
          </label>
          <label className="admin-quotes-form-full">
            Détails du devis
            <textarea
              rows="4"
              value={form.quote_notes}
              onChange={(event) => update('quote_notes', event.target.value)}
              placeholder="Description de l'offre, références proposées, garanties..."
            />
          </label>
          <label className="admin-quotes-form-full">
            Commentaire interne / conditions
            <textarea
              rows="3"
              value={form.admin_comment}
              onChange={(event) => update('admin_comment', event.target.value)}
            />
          </label>
        </div>

        {error && <div className="admin-quotes-form-error">{error}</div>}

        <div className="admin-quotes-modal-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => onSubmit(false)}
            disabled={busy || !form.quoted_amount}
          >
            Enregistrer le brouillon
          </button>
          <button
            type="button"
            onClick={() => onSubmit(true)}
            disabled={busy || !form.quoted_amount}
          >
            <Send size={15} /> Envoyer le devis
          </button>
        </div>
      </div>
    </div>
  )
}

function AdminPriceRequests() {
  const [requests, setRequests] = useState([])
  const [summary, setSummary] = useState(null)
  const [filters, setFilters] = useState({ search: '', status: '', region: '' })
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [modalError, setModalError] = useState('')
  const [busy, setBusy] = useState(false)
  const [replyForm, setReplyForm] = useState({
    quoted_amount: '',
    quote_number: '',
    advisor_name: '',
    valid_until: '',
    delivery_time: '',
    payment_terms: '',
    quote_notes: '',
    admin_comment: '',
  })

  const fetchRequests = async (nextFilters = filters, nextPage = page) => {
    setLoading(true)
    setError('')

    try {
      const response = await api.get('/admin/price-requests', {
        params: buildParams(nextFilters, nextPage),
      })

      setRequests(response.data?.data?.data || [])
      setPagination(response.data?.data || null)
      setSummary(response.data?.summary || null)
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Impossible de charger les demandes de devis.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .get('/admin/price-requests', { params: buildParams(filters, page) })
        .then((response) => {
          setRequests(response.data?.data?.data || [])
          setPagination(response.data?.data || null)
          setSummary(response.data?.summary || null)
        })
        .catch((err) =>
          setError(
            err.response?.data?.message ||
              'Impossible de charger les demandes de devis.'
          )
        )
        .finally(() => setLoading(false))
    }, 250)

    return () => clearTimeout(timer)
  }, [filters, page])

  const changeFilter = (field, value) => {
    setLoading(true)
    setError('')
    setPage(1)
    setFilters((current) => ({ ...current, [field]: value }))
  }

  const openDetails = async (request) => {
    setModal({ type: 'details', request })
    setDetailLoading(true)
    setModalError('')

    try {
      const response = await api.get(`/admin/price-requests/${request.id}`)
      setModal({ type: 'details', request: response.data.data })
    } catch (err) {
      setModalError(
        err.response?.data?.message ||
          'Impossible de charger les détails de la demande.'
      )
    } finally {
      setDetailLoading(false)
    }
  }

  const openReply = async (request) => {
    setDetailLoading(true)
    setModalError('')

    try {
      const response = await api.get(`/admin/price-requests/${request.id}`)
      const data = response.data.data

      setReplyForm({
        quoted_amount: data.quoted_amount ?? '',
        quote_number: data.quote_number || '',
        advisor_name: data.advisor_name || '',
        valid_until: data.valid_until
          ? new Date(data.valid_until).toISOString().slice(0, 10)
          : '',
        delivery_time: data.delivery_time || '',
        payment_terms: data.payment_terms || '',
        quote_notes: data.quote_notes || '',
        admin_comment: data.admin_comment || '',
      })
      setModal({ type: 'reply', request: data })
    } catch (err) {
      setModalError(
        err.response?.data?.message ||
          'Impossible de charger la demande.'
      )
    } finally {
      setDetailLoading(false)
    }
  }

  const closeModal = () => {
    setModal(null)
    setModalError('')
  }

  const submitReply = async (send) => {
    if (!modal?.request) return

    setBusy(true)
    setModalError('')

    try {
      await api.patch(`/admin/price-requests/${modal.request.id}/reply`, {
        ...replyForm,
        quoted_amount: Number(replyForm.quoted_amount),
        send,
      })

      closeModal()
      await fetchRequests()
    } catch (err) {
      setModalError(
        err.response?.data?.message ||
          err.response?.data?.errors?.quoted_amount?.[0] ||
          'Impossible d’enregistrer la proposition.'
      )
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async (id, status) => {
    setBusy(true)
    setModalError('')

    try {
      await api.patch(`/admin/price-requests/${id}/status`, { status })

      if (modal?.request) {
        setModal({ ...modal, request: { ...modal.request, status } })
      }

      await fetchRequests()
    } catch (err) {
      setModalError(
        err.response?.data?.message ||
          'Impossible de modifier le statut.'
      )
    } finally {
      setBusy(false)
    }
  }

  const exportRequests = async () => {
    setError('')

    try {
      const response = await api.get('/admin/price-requests/export', {
        params: buildParams(),
        responseType: 'blob',
      })

      const url = URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement('a')
      link.href = url
      link.download = 'demandes-devis.csv'
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('Impossible d’exporter les demandes de devis.')
    }
  }

  const summaryCards = [
    { label: 'Total des demandes', value: summary?.total, icon: FileText, tone: 'gray' },
    { label: 'À traiter', value: summary?.pending, icon: Clock, tone: 'orange' },
    { label: 'Devis envoyés', value: summary?.quoted, icon: Send, tone: 'blue' },
    { label: 'Acceptés', value: summary?.accepted, icon: CheckCircle, tone: 'green' },
  ]

  return (
    <main className="admin-quotes-page">
      <header className="admin-quotes-header">
        <div>
          <span className="admin-quotes-eyebrow">COMMERCE &amp; VENTES</span>
          <h1>Demandes de Devis (Sur-mesure)</h1>
          <p>Plateforme intégrée E-Commerce &amp; ERP Laalej Agricole Maroc</p>
        </div>

        <div className="admin-quotes-header-actions">
          <span className="admin-quotes-depots">
            <MapPin size={15} /> Dépôts Connectés (Casa · Meknès)
          </span>
          <button type="button" className="admin-quotes-export" onClick={exportRequests}>
            <Download size={16} /> Exporter
          </button>
          <Link to="/admin/catalogue" className="admin-quotes-new-product">
            <Plus size={16} /> Nouveau produit
          </Link>
        </div>
      </header>

      <section className="admin-quotes-summary">
        {summaryCards.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className={`admin-quotes-summary-card tone-${tone}`}>
            <div className="admin-quotes-icon"><Icon size={18} /></div>
            <div>
              <span>{label}</span>
              <strong>{loading && !summary ? '—' : (value ?? 0)}</strong>
            </div>
          </article>
        ))}
      </section>

      {error && (
        <div className="admin-quotes-error">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => fetchRequests()}>Réessayer</button>
        </div>
      )}

      <section className="admin-quotes-panel">
        <header className="admin-quotes-panel-header">
          <div>
            <h2>Demandes de Devis Spécifiques (Agriculteurs &amp; Coopératives)</h2>
            <p>Demandes de pièces tracteurs, pompes ou herses nécessitant une offre sur-mesure.</p>
          </div>
          <button type="button" onClick={() => fetchRequests()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spinning' : ''} /> Actualiser
          </button>
        </header>

        <div className="admin-quotes-filters">
          <label className="admin-quotes-search">
            <Search size={16} />
            <input
              value={filters.search}
              onChange={(event) => changeFilter('search', event.target.value)}
              placeholder="N° demande, nom, société ou composant..."
            />
          </label>

          <select
            value={filters.status}
            onChange={(event) => changeFilter('status', event.target.value)}
            aria-label="Filtrer par statut"
          >
            {STATUS_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>

          <input
            className="admin-quotes-region"
            value={filters.region}
            onChange={(event) => changeFilter('region', event.target.value)}
            placeholder="Région"
            aria-label="Filtrer par région"
          />

          {(filters.search || filters.status || filters.region) && (
            <button
              type="button"
              className="admin-quotes-reset"
              onClick={() => {
                setLoading(true)
                setPage(1)
                setFilters({ search: '', status: '', region: '' })
              }}
            >
              <X size={14} /> Réinitialiser
            </button>
          )}
        </div>

        <div className="admin-quotes-table-wrap">
          <table>
            <thead>
              <tr>
                <th>N° Demande</th>
                <th>Agriculteur / Société</th>
                <th>Téléphone</th>
                <th>Région</th>
                <th>Composant recherché</th>
                <th>Machine</th>
                <th>Date demande</th>
                <th>Statut</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && requests.length === 0 ? (
                <tr><td colSpan="9" className="admin-quotes-empty">Chargement des demandes...</td></tr>
              ) : requests.length === 0 ? (
                <tr><td colSpan="9" className="admin-quotes-empty">Aucune demande ne correspond aux filtres.</td></tr>
              ) : (
                requests.map((request) => (
                  <tr key={request.id}>
                    <td className="admin-quotes-reference">{getRequestNumber(request)}</td>
                    <td>
                      <strong>{getCustomerName(request)}</strong>
                      {request.company_name && request.customer_name && (
                        <small>{request.customer_name}</small>
                      )}
                    </td>
                    <td><span className="admin-quotes-phone"><Phone size={13} /> {getPhone(request)}</span></td>
                    <td>{getRegion(request)}</td>
                    <td className="admin-quotes-component">{getComponent(request)}</td>
                    <td>{getMachine(request)}</td>
                    <td>{formatDate(request.created_at, true)}</td>
                    <td>
                      <span className={`admin-quotes-status admin-quotes-status-${request.status || 'pending'}`}>
                        {getStatusLabel(request.status)}
                      </span>
                    </td>
                    <td>
                      <div className="admin-quotes-actions">
                        <button type="button" onClick={() => openDetails(request)}>
                          <Eye size={14} /> Détails
                        </button>
                        <button
                          type="button"
                          className="primary"
                          onClick={() => hasQuote(request) ? openDetails(request) : openReply(request)}
                        >
                          {hasQuote(request) ? 'Voir devis' : 'Répondre'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination && pagination.last_page > 1 && (
          <div className="admin-quotes-pagination">
            <span>
              Page {pagination.current_page} / {pagination.last_page} · {pagination.total} demande(s)
            </span>
            <div>
              <button
                type="button"
                disabled={pagination.current_page <= 1}
                onClick={() => { setLoading(true); setPage((current) => current - 1) }}
              >
                Précédent
              </button>
              <button
                type="button"
                disabled={pagination.current_page >= pagination.last_page}
                onClick={() => { setLoading(true); setPage((current) => current + 1) }}
              >
                Suivant
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="admin-quotes-note">
        <Package size={16} />
        <span>
          Les propositions sont enregistrées dans la base et envoyées au client depuis cette interface.
        </span>
        <Link to="/admin/commandes">Voir les commandes</Link>
      </section>

      {modal?.type === 'details' && (
        <DetailsModal
          request={modal.request}
          onClose={closeModal}
          onReply={openReply}
          onStatusChange={changeStatus}
          busy={busy || detailLoading}
        />
      )}

      {modal?.type === 'reply' && (
        <ReplyModal
          request={modal.request}
          form={replyForm}
          setForm={setReplyForm}
          onClose={closeModal}
          onSubmit={submitReply}
          busy={busy}
          error={modalError}
        />
      )}

      {(detailLoading || modalError) && modal?.type === 'details' && (
        <div className="admin-quotes-modal-message">
          {detailLoading ? 'Chargement des détails...' : modalError}
        </div>
      )}
    </main>
  )
}

export default AdminPriceRequests
