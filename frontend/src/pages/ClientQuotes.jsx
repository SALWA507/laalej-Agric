import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle,
  Clock,
  Download,
  FileText,
  MapPin,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  X,
  XCircle,
} from 'lucide-react'

import api from '../services/api'
import './ClientQuotes.css'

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

const emptyForm = {
  customer_name: '',
  company_name: '',
  phone: '',
  email: '',
  region: '',
  city: '',
  address: '',
  component_name: '',
  machine_name: '',
  quantity: '1',
  description: '',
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

const getSavedUser = () => {
  try {
    return JSON.parse(localStorage.getItem('auth_user')) || {}
  } catch {
    return {}
  }
}

function ClientQuotes({ integrated = false }) {
  const [form, setForm] = useState(() => {
    const savedUser = getSavedUser()

    return {
      ...emptyForm,
      customer_name: [savedUser.first_name, savedUser.last_name].filter(Boolean).join(' ') || savedUser.name || '',
      company_name: savedUser.company_name || '',
      phone: savedUser.phone || '',
      email: savedUser.email || '',
      region: savedUser.city || '',
      city: savedUser.city || '',
    }
  })
  const [attachment, setAttachment] = useState(null)
  const [showForm, setShowForm] = useState(!integrated)
  const [sending, setSending] = useState(false)
  const [formMessage, setFormMessage] = useState('')
  const [formError, setFormError] = useState('')

  const [requests, setRequests] = useState([])
  const [filters, setFilters] = useState({ search: '', status: '' })
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [expanded, setExpanded] = useState(null)

  const fetchRequests = async (nextFilters = filters) => {
    setLoading(true)
    setListError('')

    try {
      const response = await api.get('/price-requests', {
        params: {
          search: nextFilters.search,
          status: nextFilters.status,
          per_page: 30,
        },
      })

      const payload = response.data?.data

      setRequests(Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [])
    } catch (err) {
      setListError(
        err.response?.data?.message ||
          'Impossible de charger vos demandes de devis.'
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .get('/price-requests', {
          params: {
            search: filters.search,
            status: filters.status,
            per_page: 30,
          },
        })
        .then((response) => {
          const payload = response.data?.data

          setRequests(
            Array.isArray(payload?.data)
              ? payload.data
              : Array.isArray(payload)
                ? payload
                : []
          )
        })
        .catch((err) =>
          setListError(
            err.response?.data?.message ||
              'Impossible de charger vos demandes de devis.'
          )
        )
        .finally(() => setLoading(false))
    }, 250)

    return () => clearTimeout(timer)
  }, [filters])

  const updateField = (field, value) =>
    setForm((current) => ({ ...current, [field]: value }))

  const submitRequest = async (event) => {
    event.preventDefault()
    setSending(true)
    setFormMessage('')
    setFormError('')

    try {
      const payload = new FormData()

      Object.entries(form).forEach(([key, value]) => {
        payload.append(key, value)
      })

      if (attachment) payload.append('attachment', attachment)

      const response = await api.post('/price-requests', payload)

      setFormMessage(response.data?.message || 'Votre demande a bien été envoyée.')
      setForm({ ...emptyForm })
      setAttachment(null)
      setShowForm(false)
      await fetchRequests()
    } catch (err) {
      setFormError(
        err.response?.data?.errors?.component_name?.[0] ||
          err.response?.data?.errors?.quantity?.[0] ||
          err.response?.data?.message ||
          'Impossible d’envoyer votre demande.'
      )
    } finally {
      setSending(false)
    }
  }

  const respondToQuote = async (request, response) => {
    setBusyId(request.id)

    try {
      await api.patch(`/price-requests/${request.id}/response`, { response })

      setRequests((current) =>
        current.map((item) =>
          item.id === request.id ? { ...item, status: response } : item
        )
      )
    } catch (err) {
      setListError(
        err.response?.data?.message ||
          'Impossible d’enregistrer votre réponse.'
      )
    } finally {
      setBusyId(null)
    }
  }

  const changeFilter = (field, value) => {
    setLoading(true)
    setListError('')
    setFilters((current) => ({ ...current, [field]: value }))
  }

  const Wrapper = integrated ? 'div' : 'main'
  const toggleLabel = integrated
    ? showForm
      ? 'Voir mes demandes'
      : 'Nouvelle demande'
    : showForm
      ? 'Masquer le formulaire'
      : 'Nouvelle demande'
  const ToggleIcon = integrated && showForm ? FileText : showForm ? X : Plus

  return (
    <Wrapper className="client-quotes-page">
      <header className="client-quotes-page-header">
        <div>
          <span>ESPACE CLIENT</span>
          <h1>Mes Demandes de devis</h1>
          <p>
            Décrivez la pièce ou l'équipement recherché. Notre équipe vous
            répond avec une proposition réelle et personnalisée.
          </p>
        </div>

        <div className="client-quotes-page-actions">
          {!integrated && <Link to="/mon-compte" className="secondary">Mon compte</Link>}
          <button
            type="button"
            className="client-quotes-new-button"
            onClick={() => setShowForm((current) => !current)}
          >
            <ToggleIcon size={16} />
            {toggleLabel}
          </button>
        </div>
      </header>

      {showForm && (
        <section className="client-quotes-form-card">
          <header>
            <div className="client-quotes-icon"><FileText size={18} /></div>
            <div>
              <h2>Nouvelle demande de devis</h2>
              <p>Tous les champs marqués d'un astérisque sont obligatoires.</p>
            </div>
          </header>

          <form onSubmit={submitRequest}>
            <div className="client-quotes-form-grid">
              <label>
                Nom ou société *
                <input
                  required
                  value={form.customer_name}
                  onChange={(event) => updateField('customer_name', event.target.value)}
                />
              </label>
              <label>
                Société (facultatif)
                <input
                  value={form.company_name}
                  onChange={(event) => updateField('company_name', event.target.value)}
                />
              </label>
              <label>
                Téléphone *
                <input
                  required
                  value={form.phone}
                  onChange={(event) => updateField('phone', event.target.value)}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => updateField('email', event.target.value)}
                />
              </label>
              <label>
                Région *
                <input
                  required
                  value={form.region}
                  onChange={(event) => updateField('region', event.target.value)}
                  placeholder="Ex. : Beni Mellal"
                />
              </label>
              <label>
                Ville / commune
                <input
                  value={form.city}
                  onChange={(event) => updateField('city', event.target.value)}
                />
              </label>
              <label className="client-quotes-form-full">
                Adresse
                <input
                  value={form.address}
                  onChange={(event) => updateField('address', event.target.value)}
                />
              </label>
              <label>
                Pièce recherchée *
                <input
                  required
                  value={form.component_name}
                  onChange={(event) => updateField('component_name', event.target.value)}
                  placeholder="Ex. : vérin hydraulique double effet"
                />
              </label>
              <label>
                Machine / équipement concerné *
                <input
                  required
                  value={form.machine_name}
                  onChange={(event) => updateField('machine_name', event.target.value)}
                  placeholder="Ex. : Massey Ferguson 290"
                />
              </label>
              <label>
                Quantité souhaitée *
                <input
                  required
                  type="number"
                  min="1"
                  value={form.quantity}
                  onChange={(event) => updateField('quantity', event.target.value)}
                />
              </label>
              <label className="client-quotes-form-full">
                Description détaillée du besoin *
                <textarea
                  required
                  rows="4"
                  value={form.description}
                  onChange={(event) => updateField('description', event.target.value)}
                  placeholder="Dimensions, référence, état de la machine, contraintes techniques..."
                />
              </label>
              <label className="client-quotes-form-full client-quotes-file">
                <Paperclip size={16} />
                Image ou document joint (JPG, PNG, PDF, DOC, DOCX — 5 Mo max)
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx"
                  onChange={(event) => setAttachment(event.target.files?.[0] || null)}
                />
              </label>
            </div>

            {formMessage && <div className="client-quotes-success"><CheckCircle size={16} /> {formMessage}</div>}
            {formError && <div className="client-quotes-error"><XCircle size={16} /> {formError}</div>}

            <div className="client-quotes-form-actions">
              <button type="button" className="secondary" onClick={() => setShowForm(false)}>
                Annuler
              </button>
              <button type="submit" disabled={sending}>
                <Send size={16} /> {sending ? 'Envoi en cours...' : 'Envoyer la demande'}
              </button>
            </div>
          </form>
        </section>
      )}

      {(!integrated || !showForm) && (
        <section className="client-quotes-list-card">
        <header>
          <div>
            <h2>Historique de mes demandes</h2>
            <p>Consultez vos propositions et répondez à l'équipe Laalej Agricole.</p>
          </div>
          <button type="button" onClick={() => fetchRequests()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'spinning' : ''} /> Actualiser
          </button>
        </header>

        <div className="client-quotes-filters">
          <label>
            <Search size={15} />
            <input
              value={filters.search}
              onChange={(event) => changeFilter('search', event.target.value)}
              placeholder="Rechercher une demande..."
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
        </div>

        {listError && <div className="client-quotes-error"><XCircle size={16} /> {listError}</div>}

        {loading && requests.length === 0 ? (
          <div className="client-quotes-state">Chargement de vos demandes...</div>
        ) : requests.length === 0 ? (
          <div className="client-quotes-state">
            <FileText size={26} />
            <strong>Aucune demande pour le moment</strong>
            <span>Utilisez le formulaire ci-dessus pour demander un devis sur-mesure.</span>
          </div>
        ) : (
          <div className="client-quotes-items">
            {requests.map((request) => {
              const isOpen = expanded === request.id
              const status = request.status || 'pending'

              return (
                <article key={request.id} className="client-quotes-item">
                  <div className="client-quotes-item-main">
                    <div className="client-quotes-icon"><FileText size={17} /></div>
                    <div className="client-quotes-item-info">
                      <div>
                        <strong>{getRequestNumber(request)}</strong>
                        <span className={`client-quotes-status status-${status}`}>
                          {getStatusLabel(status)}
                        </span>
                      </div>
                      <h3>{request.component_name || request.product?.name || 'Pièce sur-mesure'}</h3>
                      <p>
                        <span><MapPin size={13} /> {request.region || request.city || '—'}</span>
                        <span><Clock size={13} /> {formatDate(request.created_at, true)}</span>
                        <span>{request.machine_name || 'Machine non précisée'}</span>
                      </p>
                    </div>
                    <div className="client-quotes-item-amount">
                      <span>Prix proposé</span>
                      <strong>{formatPrice(request.quoted_amount)}</strong>
                    </div>
                  </div>

                  <div className="client-quotes-item-actions">
                    <button type="button" onClick={() => setExpanded(isOpen ? null : request.id)}>
                      {isOpen ? 'Masquer' : 'Détails'}
                    </button>

                    {status === 'quoted' && (
                      <>
                        <button
                          type="button"
                          className="accept"
                          disabled={busyId === request.id}
                          onClick={() => respondToQuote(request, 'accepted')}
                        >
                          <CheckCircle size={14} /> Accepter
                        </button>
                        <button
                          type="button"
                          className="refuse"
                          disabled={busyId === request.id}
                          onClick={() => respondToQuote(request, 'rejected')}
                        >
                          <XCircle size={14} /> Refuser
                        </button>
                      </>
                    )}
                  </div>

                  {isOpen && (
                    <div className="client-quotes-item-details">
                      <div>
                        <span>Description</span>
                        <p>{request.description || request.notes || 'Aucune description fournie.'}</p>
                      </div>
                      <div>
                        <span>Quantité</span>
                        <p>{request.quantity ?? '—'}</p>
                      </div>
                      <div>
                        <span>Conseiller</span>
                        <p>{request.advisor_name || '—'}</p>
                      </div>
                      <div>
                        <span>Valable jusqu'au</span>
                        <p>{formatDate(request.valid_until)}</p>
                      </div>
                      <div className="client-quotes-detail-full">
                        <span>Conditions / détails du devis</span>
                        <p>{request.quote_notes || request.admin_comment || 'Aucune condition communiquée.'}</p>
                      </div>
                      <div className="client-quotes-detail-full">
                        <span>Délai de livraison</span>
                        <p>{request.delivery_time || 'Non précisé'}</p>
                      </div>
                      <div className="client-quotes-detail-full">
                        <span>Conditions de paiement</span>
                        <p>{request.payment_terms || 'Non précisées'}</p>
                      </div>
                      {request.attachment_url && (
                        <a href={request.attachment_url} target="_blank" rel="noreferrer">
                          <Download size={14} /> Document joint
                        </a>
                      )}
                      {request.client_response_at && (
                        <div className="client-quotes-detail-full response">
                          <span>Votre réponse</span>
                          <p>
                            {getStatusLabel(status)} le {formatDate(request.client_response_at, true)}
                            {request.client_response_notes ? ` — ${request.client_response_notes}` : ''}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
        </section>
      )}
    </Wrapper>
  )
}

export default ClientQuotes
