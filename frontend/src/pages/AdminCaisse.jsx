import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  CreditCard,
  FileText,
  MapPin,
  Minus,
  Package,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'

import api from '../services/api'
import './AdminCaisse.css'

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Espèces' },
  { value: 'card', label: 'Carte bancaire' },
  { value: 'transfer', label: 'Virement' },
]

const PAYMENT_LABELS = Object.fromEntries(
  PAYMENT_METHODS.map((method) => [method.value, method.label])
)

const API_STORAGE_URL = 'http://127.0.0.1:8000/storage/'

const createIdempotencyKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `pos-${Date.now()}-${Math.random().toString(36).slice(2)}`

const formatMoney = (value) => {
  const amount = Number(value || 0)

  return `${amount.toLocaleString('fr-FR', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} DH`
}

const formatDate = (value, withTime = false) => {
  if (!value) return '—'

  return new Date(value).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100

const describeApiError = (error) => {
  const status = error?.response?.status
  const data = error?.response?.data

  if (!error?.response) {
    return 'Serveur Laravel injoignable : vérifiez la connexion à l’API.'
  }

  if (status === 401) {
    return 'Session expirée ou invalide : reconnectez-vous en tant qu’administrateur.'
  }

  if (status === 403) {
    return 'Accès refusé : votre compte n’a pas le rôle administrateur.'
  }

  const validationMessages = Object.entries(data?.errors || {}).flatMap(
    ([field, messages]) => {
      const label = field === 'items'
        ? 'Produits'
        : field.startsWith('items.')
          ? 'Ligne de vente'
          : field

      return (Array.isArray(messages) ? messages : [messages]).map(
        (message) => `${label} : ${message}`
      )
    }
  )

  if (validationMessages.length) return validationMessages.join(' · ')

  if (data?.message && data.message !== 'The given data was invalid.') {
    return data.message
  }

  return `Erreur HTTP ${status} : ${error.message || 'requête refusée'}`
}

const getImageUrl = (product) => {
  const value = product?.image_url || product?.image || ''

  if (!value) return ''

  if (/^https?:\/\//i.test(value)) return value

  return `${API_STORAGE_URL}${String(value).replace(/^\/+/, '')}`
}

const escapeHtml = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')

const normalizeProducts = (payload) => {
  const data = payload?.data

  return Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : []
}

const fetchSalesSummary = async () => {
  const response = await api.get('/admin/pos-sales', { params: { per_page: 1 } })

  return response.data?.summary || {}
}

const fetchRecentSales = async () => {
  const response = await api.get('/admin/pos-sales', { params: { per_page: 10 } })
  const data = response.data?.data

  return Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : []
}

const POS_STATUS_LABELS = {
  completed: 'Encaissée',
  cancelled: 'Annulée',
}

const saleCustomerLabel = (sale) =>
  sale.customer?.company_name ||
  sale.customer?.name ||
  sale.customer_name ||
  'Client comptoir'

const saleItemCount = (sale) =>
  (sale.items || []).reduce((count, item) => count + Number(item.quantity || 0), 0)

const saleReturnedQuantity = (sale) =>
  (sale.items || []).reduce(
    (count, item) => count + Number(item.returned_quantity || 0),
    0
  )

const itemRemainingQuantity = (item) =>
  Math.max(0, Number(item.quantity || 0) - Number(item.returned_quantity || 0))

const saleHasRemainingReturns = (sale) =>
  (sale.items || []).some((item) => itemRemainingQuantity(item) > 0)

const buildReturnQuantities = (sale) =>
  Object.fromEntries((sale.items || []).map((item) => [item.id, 0]))

function AdminCaisse() {
  const idempotencyKeyRef = useRef(createIdempotencyKey())
  const submittingRef = useRef(false)

  const [products, setProducts] = useState([])
  const [loadingProducts, setLoadingProducts] = useState(true)
  const [failedImages, setFailedImages] = useState({})
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState([])
  const [customers, setCustomers] = useState([])
  const [customerMode, setCustomerMode] = useState('counter')
  const [customerId, setCustomerId] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [counterName, setCounterName] = useState('')
  const [counterPhone, setCounterPhone] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [notes, setNotes] = useState('')
  const [summary, setSummary] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sales, setSales] = useState([])
  const [salesLoading, setSalesLoading] = useState(true)
  const [salesError, setSalesError] = useState('')
  const [saleAction, setSaleAction] = useState(null)
  const [returnQuantities, setReturnQuantities] = useState({})
  const [saleActionError, setSaleActionError] = useState('')
  const [processingSaleAction, setProcessingSaleAction] = useState(false)
  const saleActionKeyRef = useRef(createIdempotencyKey())

  const totals = useMemo(() => {
    const subtotal = cart.reduce(
      (total, line) => total + Number(line.product.price) * line.quantity,
      0
    )
    const taxAmount = round2(subtotal * 0.2)

    return {
      subtotal: round2(subtotal),
      taxAmount,
      total: round2(subtotal + taxAmount),
      itemCount: cart.reduce((count, line) => count + line.quantity, 0),
    }
  }, [cart])

  const lowStockCount = Number(summary.low_stock_count ?? 0)

  const loadRecentSales = useCallback(async () => {
    setSalesLoading(true)

    try {
      const rows = await fetchRecentSales()
      setSales(rows)
      setSalesError('')
    } catch (err) {
      console.error('[Caisse] Chargement de l’historique des ventes impossible', {
        status: err.response?.status,
        data: err.response?.data,
        message: err.message,
      })
      setSalesError('Impossible de charger l’historique des ventes récentes.')
    } finally {
      setSalesLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    fetchRecentSales()
      .then((rows) => {
        if (!active) return

        setSales(rows)
        setSalesError('')
      })
      .catch((err) => {
        if (!active) return

        console.error('[Caisse] Chargement de l’historique des ventes impossible', {
          status: err.response?.status,
          data: err.response?.data,
          message: err.message,
        })
        setSalesError('Impossible de charger l’historique des ventes récentes.')
      })
      .finally(() => {
        if (active) setSalesLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .get('/products', { params: { search, per_page: 50 } })
        .then((response) => {
          setProducts(normalizeProducts(response.data))
          setFailedImages({})
        })
        .catch(() => setError('Impossible de charger les produits disponibles.'))
        .finally(() => setLoadingProducts(false))
    }, 250)

    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    api
      .get('/admin/pos-sales/customers', { params: { search: customerSearch } })
      .then((response) => setCustomers(response.data?.data || []))
      .catch(() => setCustomers([]))
  }, [customerSearch])

  useEffect(() => {
    fetchSalesSummary()
      .then(setSummary)
      .catch(() => setSummary({}))
  }, [])

  useEffect(() => {
    if (!receipt) return undefined

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setReceipt(null)
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [receipt])

  const resetTicket = () => {
    setCart([])
    setCustomerMode('counter')
    setCustomerId('')
    setCounterName('')
    setCounterPhone('')
    setPaymentMethod('cash')
    setNotes('')
    setMessage('')
    setError('')
    idempotencyKeyRef.current = createIdempotencyKey()
  }

  const addToCart = (product) => {
    if (Number(product.stock) <= 0) {
      setError(`Stock épuisé pour ${product.name}.`)
      return
    }

    const existing = cart.find((line) => line.product.id === product.id)

    if (existing && existing.quantity >= Number(product.stock)) {
      setError(`Stock disponible insuffisant pour ${product.name}.`)
      return
    }

    setCart((current) => {
      const line = current.find((item) => item.product.id === product.id)

      if (line) {
        return current.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      }

      return [...current, { product, quantity: 1 }]
    })

    setMessage('')
    setError('')
    idempotencyKeyRef.current = createIdempotencyKey()
  }

  const changeQuantity = (productId, delta) => {
    const line = cart.find((item) => item.product.id === productId)

    if (!line) return

    const nextQuantity = line.quantity + delta

    if (nextQuantity < 1) {
      removeFromCart(productId)
      return
    }

    if (nextQuantity > Number(line.product.stock)) {
      setError(`Stock disponible insuffisant pour ${line.product.name}.`)
      return
    }

    setCart((current) =>
      current.map((item) =>
        item.product.id === productId ? { ...item, quantity: nextQuantity } : item
      )
    )
    setMessage('')
    setError('')
    idempotencyKeyRef.current = createIdempotencyKey()
  }

  const removeFromCart = (productId) => {
    setCart((current) => current.filter((item) => item.product.id !== productId))
    setMessage('')
    setError('')
    idempotencyKeyRef.current = createIdempotencyKey()
  }

  const checkout = async () => {
    if (submittingRef.current) return

    if (cart.length === 0) {
      setError('Ajoutez au moins un produit au ticket.')
      return
    }

    const unavailableLine = cart.find(
      (line) => line.quantity > Number(line.product.stock)
    )

    if (unavailableLine) {
      setError(
        `Stock insuffisant pour ${unavailableLine.product.name}. Quantité disponible : ${unavailableLine.product.stock}.`
      )
      return
    }

    if (!paymentMethod || !PAYMENT_LABELS[paymentMethod]) {
      setError('Sélectionnez un mode de règlement.')
      return
    }

    if (customerMode === 'registered' && !customerId) {
      setError('Sélectionnez un client existant.')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    setError('')
    setMessage('')

    try {
      const response = await api.post('/admin/pos-sales', {
        items: cart.map((line) => ({
          product_id: line.product.id,
          quantity: line.quantity,
        })),
        customer_id: customerMode === 'registered' ? Number(customerId) : null,
        customer_name: customerMode === 'counter' ? counterName || null : null,
        customer_phone: customerMode === 'counter' ? counterPhone || null : null,
        payment_method: paymentMethod,
        notes: notes || null,
        idempotency_key: idempotencyKeyRef.current,
      })

      setReceipt(response.data?.data || null)
      setMessage(response.data?.message || 'Vente encaissée avec succès.')
      setCart([])
      setCounterName('')
      setCounterPhone('')
      setCustomerId('')
      setCustomerMode('counter')
      setNotes('')
      idempotencyKeyRef.current = createIdempotencyKey()

      api
        .get('/products', { params: { search, per_page: 50 } })
        .then((productResponse) => {
          setProducts(normalizeProducts(productResponse.data))
          setFailedImages({})
        })
        .catch(() => {})

      fetchSalesSummary()
        .then(setSummary)
        .catch(() => {})

      loadRecentSales()
    } catch (err) {
      console.error('[Caisse] Validation de la vente refusée', {
        status: err.response?.status,
        data: err.response?.data,
        message: err.message,
      })
      setError(describeApiError(err))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const openSaleAction = (sale, mode) => {
    if (mode === 'cancel' && sale.status === 'cancelled') return
    if (mode === 'return' && !saleHasRemainingReturns(sale)) return

    saleActionKeyRef.current = createIdempotencyKey()
    setSaleAction({ sale, mode })
    setReturnQuantities(buildReturnQuantities(sale))
    setSaleActionError('')
    setMessage('')
    setError('')
  }

  const closeSaleAction = () => {
    if (processingSaleAction) return

    setSaleAction(null)
    setReturnQuantities({})
    setSaleActionError('')
  }

  const updateReturnQuantity = (item, value) => {
    const remaining = itemRemainingQuantity(item)
    const quantity = Math.min(
      remaining,
      Math.max(0, Number.parseInt(value, 10) || 0)
    )

    setReturnQuantities((current) => ({
      ...current,
      [item.id]: quantity,
    }))
  }

  const fillAllReturnQuantities = () => {
    if (!saleAction) return

    setReturnQuantities(
      Object.fromEntries(
        (saleAction.sale.items || []).map((item) => [
          item.id,
          itemRemainingQuantity(item),
        ])
      )
    )
  }

  const clearReturnQuantities = () => {
    if (!saleAction) return

    setReturnQuantities(buildReturnQuantities(saleAction.sale))
  }

  const confirmSaleAction = async () => {
    if (!saleAction || processingSaleAction) return

    const items = Object.entries(returnQuantities)
      .map(([itemId, quantity]) => ({
        pos_sale_item_id: Number(itemId),
        quantity: Number(quantity),
      }))
      .filter((line) => line.quantity > 0)

    if (saleAction.mode === 'return' && items.length === 0) {
      setSaleActionError('Saisissez au moins une quantité réellement retournée.')
      return
    }

    setProcessingSaleAction(true)
    setSaleActionError('')

    try {
      const payload = {
        items,
        idempotency_key: saleActionKeyRef.current,
      }

      const response = saleAction.mode === 'cancel'
        ? await api.patch(`/admin/pos-sales/${saleAction.sale.id}/cancel`, payload)
        : await api.post(`/admin/pos-sales/${saleAction.sale.id}/returns`, payload)

      setMessage(response.data?.message || 'Opération enregistrée.')
      setSaleAction(null)
      setReturnQuantities({})
      await loadRecentSales()

      fetchSalesSummary()
        .then(setSummary)
        .catch(() => {})

      api
        .get('/products', { params: { search, per_page: 50 } })
        .then((productResponse) => {
          setProducts(normalizeProducts(productResponse.data))
          setFailedImages({})
        })
        .catch(() => {})
    } catch (err) {
      console.error('[Caisse] Opération sur la vente refusée', {
        status: err.response?.status,
        data: err.response?.data,
        message: err.message,
      })
      setSaleActionError(describeApiError(err))
    } finally {
      setProcessingSaleAction(false)
    }
  }

  const printReceipt = (sale) => {
    const printWindow = window.open('', '_blank', 'width=420,height=760')

    if (!printWindow) {
      setError('Autorisez les fenêtres contextuelles pour imprimer le ticket.')
      return
    }

    const rows = (sale.items || [])
      .map(
        (item) => `
          <tr>
            <td>${escapeHtml(item.product_name)}</td>
            <td class="center">${escapeHtml(item.quantity)}</td>
            <td class="right">${escapeHtml(formatMoney(item.unit_price))}</td>
            <td class="right">${escapeHtml(formatMoney(item.line_total))}</td>
          </tr>`
      )
      .join('')

    const customerLabel =
      sale.customer?.company_name ||
      sale.customer?.name ||
      sale.customer_name ||
      'Client comptoir'

    printWindow.document.write(`
      <!doctype html>
      <html lang="fr">
        <head>
          <meta charset="utf-8" />
          <title>Ticket ${escapeHtml(sale.sale_number)}</title>
          <style>
            * { box-sizing: border-box; }
            body {
              width: 80mm;
              margin: 0 auto;
              padding: 12px;
              color: #172033;
              font-family: Arial, sans-serif;
              font-size: 11px;
            }
            .brand { border-bottom: 2px solid #e51d3f; padding-bottom: 10px; text-align: center; }
            .brand strong { display: block; color: #c8102e; font-size: 18px; }
            .brand small, .muted { color: #78859a; }
            .meta { margin: 12px 0; }
            .meta div { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
            table { width: 100%; border-collapse: collapse; margin: 12px 0; }
            th, td { padding: 6px 3px; border-bottom: 1px dashed #dce3ed; }
            th { color: #78859a; font-size: 9px; text-transform: uppercase; text-align: left; }
            .center { text-align: center; }
            .right { text-align: right; }
            .totals { margin-top: 10px; }
            .totals div { display: flex; justify-content: space-between; margin-bottom: 5px; }
            .totals .grand { margin-top: 8px; padding-top: 8px; border-top: 1px solid #172033; font-size: 14px; font-weight: bold; }
            .footer { margin-top: 18px; border-top: 1px dashed #dce3ed; padding-top: 10px; text-align: center; }
            @media print { body { padding: 5px; } }
          </style>
        </head>
        <body>
          <div class="brand">
            <strong>Laalej Agricole</strong>
            <small>Caisse &amp; Vente Directe au Comptoir</small>
            <small>Dépôt : Casablanca</small>
          </div>
          <div class="meta">
            <div><span>Ticket</span><strong>${escapeHtml(sale.sale_number)}</strong></div>
            <div><span>Date</span><span>${escapeHtml(formatDate(sale.created_at, true))}</span></div>
            <div><span>Client</span><span>${escapeHtml(customerLabel)}</span></div>
            <div><span>Caissier</span><span>${escapeHtml(sale.cashier?.name || '—')}</span></div>
            <div><span>Règlement</span><span>${escapeHtml(PAYMENT_LABELS[sale.payment_method] || sale.payment_method)}</span></div>
          </div>
          <table>
            <thead>
              <tr><th>Produit</th><th class="center">Qté</th><th class="right">PU</th><th class="right">Total</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="totals">
            <div><span>Sous-total HT</span><span>${escapeHtml(formatMoney(sale.subtotal))}</span></div>
            <div><span>TVA 20 %</span><span>${escapeHtml(formatMoney(sale.tax_amount))}</span></div>
            <div class="grand"><span>TOTAL TTC</span><span>${escapeHtml(formatMoney(sale.total))}</span></div>
          </div>
          <div class="footer">Merci pour votre confiance.</div>
          <script>window.onload = () => window.print()</script>
        </body>
      </html>`
    )

    printWindow.document.close()
  }

  return (
    <main className="admin-caisse-page">
      <header className="admin-caisse-header">
        <div>
          <span>COMMERCE & VENTES</span>
          <h1>Caisse &amp; Vente Directe au Comptoir</h1>
          <p>Encaissement rapide pour les clients se déplaçant au comptoir physique du magasin</p>
        </div>

        <div className="admin-caisse-header-actions">
          <div className="admin-caisse-status">
            <span className="admin-caisse-dot" />
            Caisse Ouverte
          </div>
          <div className="admin-caisse-depot">
            <MapPin size={14} />
            Dépôt : Casablanca
          </div>
          <button type="button" onClick={resetTicket}>
            <RefreshCw size={14} />
            Nouvelle vente
          </button>
        </div>
      </header>

      <section className="admin-caisse-summary">
        <div className="admin-caisse-summary-card">
          <div className="admin-caisse-icon"><ShoppingCart size={18} /></div>
          <div>
            <span>Articles au ticket</span>
            <strong>{totals.itemCount}</strong>
          </div>
        </div>
        <div className="admin-caisse-summary-card">
          <div className="admin-caisse-icon"><CreditCard size={18} /></div>
          <div>
            <span>Total TTC en cours</span>
            <strong>{formatMoney(totals.total)}</strong>
          </div>
        </div>
        <div className="admin-caisse-summary-card">
          <div className="admin-caisse-icon"><FileText size={18} /></div>
          <div>
            <span>Ventes du jour</span>
            <strong>{summary.today_count ?? 0}</strong>
            <small>{formatMoney(summary.today_total || 0)} encaissés</small>
          </div>
        </div>
        <div className="admin-caisse-summary-card">
          <div className="admin-caisse-icon"><Package size={18} /></div>
          <div>
            <span>Stocks à surveiller</span>
            <strong>{lowStockCount}</strong>
            <small>Produits à 10 unités ou moins</small>
          </div>
        </div>
      </section>

      {message && (
        <div className="admin-caisse-success">
          <CheckCircle2 size={16} /> {message}
        </div>
      )}

      {error && (
        <div className="admin-caisse-error">
          <X size={16} /> {error}
        </div>
      )}

      <div className="admin-caisse-layout">
        <section className="admin-caisse-catalogue">
          <header>
            <div>
              <h2>Produits disponibles</h2>
              <p>Cliquez sur un produit pour l'ajouter au ticket de vente.</p>
            </div>
            <label className="admin-caisse-search">
              <Search size={15} />
              <input
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setLoadingProducts(true)
                  setError('')
                }}
                placeholder="Rechercher un produit ou une référence..."
              />
            </label>
          </header>

          {loadingProducts ? (
            <div className="admin-caisse-empty">Chargement des produits...</div>
          ) : products.length === 0 ? (
            <div className="admin-caisse-empty">
              <Package size={28} />
              <strong>Aucun produit disponible</strong>
              <span>Modifiez votre recherche ou vérifiez le catalogue.</span>
            </div>
          ) : (
            <div className="admin-caisse-products">
              {products.map((product) => {
                const stock = Number(product.stock)
                const imageUrl = getImageUrl(product)
                const selectedQuantity =
                  cart.find((line) => line.product.id === product.id)?.quantity || 0

                return (
                  <article key={product.id} className="admin-caisse-product">
                    <div className="admin-caisse-product-media">
                      {imageUrl && !failedImages[product.id] ? (
                        <img
                          src={imageUrl}
                          alt={product.name}
                          loading="lazy"
                          onError={() =>
                            setFailedImages((current) => ({
                              ...current,
                              [product.id]: true,
                            }))
                          }
                        />
                      ) : (
                        <Package size={30} />
                      )}
                      {stock <= 10 && stock > 0 && (
                        <span className="admin-caisse-low-stock">Stock faible</span>
                      )}
                    </div>

                    <div className="admin-caisse-product-body">
                      <h3>{product.name}</h3>
                      <p>
                        {product.reference || 'Sans référence'}
                        {product.brand ? ` · ${product.brand}` : ''}
                      </p>
                      <div className="admin-caisse-product-meta">
                        <strong>{formatMoney(product.price)}</strong>
                        <span className={stock <= 0 ? 'out-of-stock' : ''}>
                          Stock : {stock}
                        </span>
                      </div>

                      <button
                        type="button"
                        className="admin-caisse-add"
                        disabled={stock <= 0 || selectedQuantity >= stock}
                        onClick={() => addToCart(product)}
                      >
                        <Plus size={14} />
                        {selectedQuantity > 0
                          ? `Ajouter (${selectedQuantity} sélectionné${selectedQuantity > 1 ? 's' : ''})`
                          : 'Ajouter au ticket'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <aside className="admin-caisse-ticket">
          <header>
            <div>
              <h2>Ticket de vente</h2>
              <p>{totals.itemCount} article{totals.itemCount > 1 ? 's' : ''} sélectionné{totals.itemCount > 1 ? 's' : ''}</p>
            </div>
            <button type="button" onClick={resetTicket} disabled={cart.length === 0}>
              <Trash2 size={14} />
              Vider
            </button>
          </header>

          <div className="admin-caisse-ticket-lines">
            {cart.length === 0 ? (
              <div className="admin-caisse-empty">
                <ShoppingCart size={26} />
                <strong>Ticket vide</strong>
                <span>Ajoutez des produits depuis le catalogue.</span>
              </div>
            ) : (
              cart.map((line) => (
                <div key={line.product.id} className="admin-caisse-ticket-line">
                  <div className="admin-caisse-line-info">
                    <strong>{line.product.name}</strong>
                    <span>{formatMoney(line.product.price)} / unité</span>
                  </div>
                  <div className="admin-caisse-line-controls">
                    <div className="admin-caisse-stepper">
                      <button
                        type="button"
                        onClick={() => changeQuantity(line.product.id, -1)}
                        aria-label={`Retirer une unité de ${line.product.name}`}
                      >
                        <Minus size={13} />
                      </button>
                      <span>{line.quantity}</span>
                      <button
                        type="button"
                        disabled={line.quantity >= Number(line.product.stock)}
                        onClick={() => changeQuantity(line.product.id, 1)}
                        aria-label={`Ajouter une unité de ${line.product.name}`}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    <strong>{formatMoney(Number(line.product.price) * line.quantity)}</strong>
                    <button
                      type="button"
                      className="admin-caisse-remove"
                      onClick={() => removeFromCart(line.product.id)}
                      aria-label={`Supprimer ${line.product.name}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="admin-caisse-customer">
            <h3>Client</h3>
            <div className="admin-caisse-customer-tabs">
              <button
                type="button"
                className={customerMode === 'counter' ? 'active' : ''}
                onClick={() => {
                  setCustomerMode('counter')
                  setError('')
                }}
              >
                Client comptoir
              </button>
              <button
                type="button"
                className={customerMode === 'registered' ? 'active' : ''}
                onClick={() => {
                  setCustomerMode('registered')
                  setError('')
                }}
              >
                Client existant
              </button>
            </div>

            {customerMode === 'counter' ? (
              <div className="admin-caisse-form-grid">
                <label>
                  Nom (facultatif)
                  <input
                    value={counterName}
                    onChange={(event) => setCounterName(event.target.value)}
                    placeholder="Client au comptoir"
                  />
                </label>
                <label>
                  Téléphone (facultatif)
                  <input
                    value={counterPhone}
                    onChange={(event) => setCounterPhone(event.target.value)}
                    placeholder="06..."
                  />
                </label>
              </div>
            ) : (
              <div className="admin-caisse-form-grid">
                <label className="admin-caisse-form-full">
                  <UserRound size={14} />
                  Rechercher un client
                  <input
                    value={customerSearch}
                    onChange={(event) => setCustomerSearch(event.target.value)}
                    placeholder="Nom, société, téléphone..."
                  />
                </label>
                <label className="admin-caisse-form-full">
                  Client sélectionné
                  <select
                    value={customerId}
                    onChange={(event) => setCustomerId(event.target.value)}
                  >
                    <option value="">— Choisir un client —</option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.company_name || customer.name}
                        {customer.phone ? ` · ${customer.phone}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>

          <div className="admin-caisse-totals">
            <div>
              <span>Sous-total HT</span>
              <strong>{formatMoney(totals.subtotal)}</strong>
            </div>
            <div>
              <span>TVA 20 %</span>
              <strong>{formatMoney(totals.taxAmount)}</strong>
            </div>
            <div className="admin-caisse-grand-total">
              <span>TOTAL TTC</span>
              <strong>{formatMoney(totals.total)}</strong>
            </div>
          </div>

          <div className="admin-caisse-payment">
            <label>
              Mode de règlement
              <div className="admin-caisse-payment-options">
                {PAYMENT_METHODS.map((method) => (
                  <button
                    key={method.value}
                    type="button"
                    className={paymentMethod === method.value ? 'active' : ''}
                    onClick={() => setPaymentMethod(method.value)}
                  >
                    {method.label}
                  </button>
                ))}
              </div>
            </label>
            <label>
              Remarque (facultatif)
              <textarea
                rows="2"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Observation sur la vente..."
              />
            </label>
          </div>

          {error && (
            <div className="admin-caisse-checkout-error" role="alert">
              <X size={14} /> {error}
            </div>
          )}

          <button
            type="button"
            className="admin-caisse-checkout"
            disabled={submitting}
            onClick={checkout}
          >
            <CreditCard size={16} />
            {submitting
              ? 'Validation en cours...'
              : 'Valider la vente et décrémenter le stock'}
          </button>
        </aside>
      </div>

      <section className="admin-caisse-history">
        <header>
          <div>
            <h2>Historique des ventes récentes</h2>
            <p>
              Annulez une vente et enregistrez uniquement les articles réellement
              retournés en stock.
            </p>
          </div>
          <button type="button" onClick={loadRecentSales} disabled={salesLoading}>
            <RefreshCw size={14} />
            {salesLoading ? 'Chargement...' : 'Actualiser'}
          </button>
        </header>

        {salesError && (
          <div className="admin-caisse-history-error" role="alert">
            <X size={14} /> {salesError}
          </div>
        )}

        {salesLoading ? (
          <div className="admin-caisse-history-empty">Chargement des ventes récentes...</div>
        ) : sales.length === 0 ? (
          <div className="admin-caisse-history-empty">
            <strong>Aucune vente enregistrée.</strong>
            <span>Les tickets validés apparaîtront ici.</span>
          </div>
        ) : (
          <div className="admin-caisse-history-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Client</th>
                  <th>Articles</th>
                  <th>Retours</th>
                  <th>Règlement</th>
                  <th>Total TTC</th>
                  <th>Statut</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((sale) => (
                  <tr key={sale.id}>
                    <td>
                      <strong>{sale.sale_number}</strong>
                      <small>{formatDate(sale.created_at, true)}</small>
                    </td>
                    <td>{saleCustomerLabel(sale)}</td>
                    <td>{saleItemCount(sale)}</td>
                    <td>
                      <strong>{saleReturnedQuantity(sale)}</strong>
                      <small>
                        {saleHasRemainingReturns(sale)
                          ? `${(sale.items || []).reduce(
                              (count, item) => count + itemRemainingQuantity(item),
                              0
                            )} restant(s)`
                          : 'Complet'}
                      </small>
                    </td>
                    <td>
                      {PAYMENT_LABELS[sale.payment_method] || sale.payment_method || '—'}
                    </td>
                    <td>{formatMoney(sale.total)}</td>
                    <td>
                      <span className={`admin-caisse-history-status ${sale.status}`}>
                        {POS_STATUS_LABELS[sale.status] || sale.status}
                      </span>
                    </td>
                    <td>
                      {sale.status === 'cancelled' ? (
                        saleHasRemainingReturns(sale) ? (
                          <button
                            type="button"
                            className="admin-caisse-history-return"
                            onClick={() => openSaleAction(sale, 'return')}
                          >
                            <RotateCcw size={13} />
                            Retour
                          </button>
                        ) : (
                          <span className="admin-caisse-history-muted">—</span>
                        )
                      ) : (
                        <button
                          type="button"
                          className="admin-caisse-history-cancel"
                          onClick={() => openSaleAction(sale, 'cancel')}
                        >
                          <X size={13} />
                          Annuler
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {receipt && (
        <div
          className="admin-caisse-modal-backdrop"
          role="presentation"
          onClick={() => setReceipt(null)}
        >
          <div
            className="admin-caisse-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirmation de la vente"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="admin-caisse-modal-close"
              onClick={() => setReceipt(null)}
              aria-label="Fermer"
            >
              <X size={16} />
            </button>

            <div className="admin-caisse-receipt-success">
              <CheckCircle2 size={30} />
              <h2>Vente encaissée avec succès</h2>
              <p>Le stock a été mis à jour automatiquement.</p>
            </div>

            <div className="admin-caisse-receipt-number">
              <span>Numéro de ticket</span>
              <strong>{receipt.sale_number}</strong>
            </div>

            <div className="admin-caisse-receipt-summary">
              <div>
                <span>Client</span>
                <strong>
                  {receipt.customer?.company_name ||
                    receipt.customer?.name ||
                    receipt.customer_name ||
                    'Client comptoir'}
                </strong>
              </div>
              <div>
                <span>Règlement</span>
                <strong>{PAYMENT_LABELS[receipt.payment_method] || receipt.payment_method}</strong>
              </div>
              <div>
                <span>Articles</span>
                <strong>{receipt.items?.reduce((count, item) => count + item.quantity, 0) || 0}</strong>
              </div>
              <div>
                <span>Caissier</span>
                <strong>{receipt.cashier?.name || '—'}</strong>
              </div>
            </div>

            <div className="admin-caisse-receipt-items">
              {(receipt.items || []).map((item) => (
                <div key={item.id}>
                  <span>
                    {item.product_name} × {item.quantity}
                  </span>
                  <strong>{formatMoney(item.line_total)}</strong>
                </div>
              ))}
            </div>

            <div className="admin-caisse-receipt-totals">
              <div>
                <span>Sous-total HT</span>
                <strong>{formatMoney(receipt.subtotal)}</strong>
              </div>
              <div>
                <span>TVA 20 %</span>
                <strong>{formatMoney(receipt.tax_amount)}</strong>
              </div>
              <div>
                <span>TOTAL TTC</span>
                <strong>{formatMoney(receipt.total)}</strong>
              </div>
            </div>

            <div className="admin-caisse-modal-actions">
              <button type="button" className="secondary" onClick={() => setReceipt(null)}>
                Fermer
              </button>
              <button type="button" onClick={() => printReceipt(receipt)}>
                <Printer size={16} />
                Imprimer le ticket
              </button>
            </div>
          </div>
        </div>
      )}

      {saleAction && (
        <div
          className="admin-caisse-modal-backdrop"
          role="presentation"
          onClick={closeSaleAction}
        >
          <div
            className="admin-caisse-modal admin-caisse-cancel-modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              saleAction.mode === 'cancel'
                ? 'Confirmation d’annulation de la vente'
                : 'Enregistrement d’un retour physique'
            }
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="admin-caisse-modal-close"
              onClick={closeSaleAction}
              aria-label="Fermer"
              disabled={processingSaleAction}
            >
              <X size={16} />
            </button>

            <div className="admin-caisse-cancel-warning">
              {saleAction.mode === 'cancel' ? <X size={30} /> : <RotateCcw size={30} />}
              <h2>
                {saleAction.mode === 'cancel'
                  ? 'Annuler cette vente ?'
                  : 'Enregistrer un retour physique'}
              </h2>
              <p>
                {saleAction.mode === 'cancel'
                  ? 'Le ticket sera marqué annulé. Indiquez seulement les quantités réellement remises en stock : aucun stock n’est restitué automatiquement, aucun remboursement n’est déclenché et le statut de paiement reste inchangé.'
                  : 'La vente est déjà annulée. Indiquez seulement les quantités réellement remises en stock. Le retour est idempotent et ne peut pas dépasser le restant retournable.'}
              </p>
            </div>

            <div className="admin-caisse-receipt-number">
              <span>Numéro de ticket</span>
              <strong>{saleAction.sale.sale_number}</strong>
            </div>

            <div className="admin-caisse-receipt-summary">
              <div>
                <span>Client</span>
                <strong>{saleCustomerLabel(saleAction.sale)}</strong>
              </div>
              <div>
                <span>Règlement</span>
                <strong>
                  {PAYMENT_LABELS[saleAction.sale.payment_method] ||
                    saleAction.sale.payment_method ||
                    '—'}
                </strong>
              </div>
              <div>
                <span>Articles</span>
                <strong>{saleItemCount(saleAction.sale)}</strong>
              </div>
              <div>
                <span>Déjà retournés</span>
                <strong>{saleReturnedQuantity(saleAction.sale)}</strong>
              </div>
            </div>

            <div className="admin-caisse-return-lines">
              <div className="admin-caisse-return-lines-head">
                <div>
                  <strong>Quantités retournées en stock</strong>
                  <small>Laissez 0 pour les articles non retournés.</small>
                </div>
                <div className="admin-caisse-return-lines-actions">
                  <button type="button" onClick={fillAllReturnQuantities}>
                    Tout retourner
                  </button>
                  <button type="button" onClick={clearReturnQuantities}>
                    Aucun
                  </button>
                </div>
              </div>

              {(saleAction.sale.items || []).map((item) => {
                const remaining = itemRemainingQuantity(item)
                const returned = Number(item.returned_quantity || 0)

                return (
                  <label className="admin-caisse-return-line" key={item.id}>
                    <span>
                      <strong>{item.product_name}</strong>
                      <small>
                        Vendu : {item.quantity} · Déjà retourné : {returned} · Restant :{' '}
                        {remaining}
                      </small>
                    </span>
                    <input
                      type="number"
                      min="0"
                      max={remaining}
                      step="1"
                      inputMode="numeric"
                      value={returnQuantities[item.id] ?? 0}
                      onChange={(event) => updateReturnQuantity(item, event.target.value)}
                      disabled={remaining === 0 || processingSaleAction}
                      aria-label={`Quantité retournée pour ${item.product_name}`}
                    />
                  </label>
                )
              })}
            </div>

            {saleActionError && (
              <div className="admin-caisse-cancel-error" role="alert">
                <X size={14} /> {saleActionError}
              </div>
            )}

            <div className="admin-caisse-modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={closeSaleAction}
                disabled={processingSaleAction}
              >
                Retour
              </button>
              <button
                type="button"
                className={saleAction.mode === 'cancel' ? 'danger' : 'primary'}
                onClick={confirmSaleAction}
                disabled={processingSaleAction}
              >
                {saleAction.mode === 'cancel' ? <X size={16} /> : <RotateCcw size={16} />}
                {processingSaleAction
                  ? 'Enregistrement...'
                  : saleAction.mode === 'cancel'
                    ? 'Confirmer l’annulation'
                    : 'Enregistrer le retour'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

export default AdminCaisse
