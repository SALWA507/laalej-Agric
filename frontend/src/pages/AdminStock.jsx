import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  ImageOff,
  MapPin,
  Menu,
  Minus,
  Pencil,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  Warehouse,
  X,
} from 'lucide-react'

import api, { dedupedGet, fetchAdminStockOverview } from '../services/api'
import './AdminStock.css'

const PAGE_SIZE = 12
const JOURNAL_PAGE_SIZE = 10

const ADJUSTMENT_REASONS = [
  'Inventaire physique',
  'Casse ou avarie',
  'Perte',
  'Retour fournisseur',
  'Correction de saisie',
]

const STATUS_LABELS = {
  in_stock: 'En stock',
  low_stock: 'Stock faible',
  out_of_stock: 'Rupture',
}

const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'in_stock', label: 'En stock' },
  { value: 'low_stock', label: 'Stock faible' },
  { value: 'out_of_stock', label: 'Rupture' },
]

const MOVEMENT_LABELS = {
  entry: 'Entrée',
  exit: 'Sortie',
  transfer: 'Transfert',
  transfer_in: 'Transfert entrant',
  transfer_out: 'Transfert sortant',
  reception: 'Réception',
  adjustment: 'Ajustement',
  adjustment_in: 'Ajustement +',
  adjustment_out: 'Ajustement -',
  opening_inventory: 'Stock initial',
  order: 'Commande',
  order_cancellation: 'Annulation commande',
  order_refund: 'Remboursement commande',
  order_return: 'Retour commande',
  pos_sale: 'Vente caisse',
  pos_sale_cancellation: 'Annulation caisse',
  pos_sale_return: 'Retour caisse',
  sale: 'Vente',
  return: 'Retour',
}

const MOVEMENT_TYPE_OPTIONS = [
  { value: '', label: 'Tous les types' },
  { value: 'entry', label: 'Entrées' },
  { value: 'exit', label: 'Sorties' },
  { value: 'transfer', label: 'Transferts' },
  { value: 'reception', label: 'Réceptions' },
  { value: 'adjustment', label: 'Ajustements' },
]

const formatNumber = (value) =>
  new Intl.NumberFormat('fr-FR').format(Number(value || 0))

const formatMoney = (value) => {
  const amount = Number(value || 0)

  return `${amount.toLocaleString('fr-FR', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} DH`
}

const formatOptionalMoney = (value) =>
  value === null || value === undefined ? 'Non renseigné' : formatMoney(value)

const formatDate = (value, withTime = false) => {
  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return String(value)

  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

const makeKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `stock-${Date.now()}-${Math.random().toString(36).slice(2)}`

const compactParams = (values) =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([, value]) => value !== '' && value !== null && value !== undefined
    )
  )

const describeApiError = (error) => {
  if (!error?.response) {
    return 'Serveur Laravel injoignable : vérifiez la connexion à l’API.'
  }

  const status = error.response.status
  const data = error.response.data

  if (status === 401) {
    return 'Session expirée ou invalide : reconnectez-vous en tant qu’administrateur.'
  }

  if (status === 403) {
    return 'Accès refusé : votre compte n’a pas le rôle administrateur.'
  }

  const validationMessages = Object.entries(data?.errors || {}).flatMap(
    ([field, messages]) =>
      (Array.isArray(messages) ? messages : [messages]).map(
        (message) => `${field} : ${message}`
      )
  )

  if (validationMessages.length) return validationMessages.join(' · ')

  if (data?.message && data.message !== 'The given data was invalid.') {
    return data.message
  }

  return `Erreur HTTP ${status} : ${error.message || 'requête refusée'}`
}

const getPayloadList = (payload) => {
  const body = payload?.data
  const nested = body?.data

  if (Array.isArray(nested?.data)) return nested.data
  if (Array.isArray(nested)) return nested
  if (Array.isArray(payload?.data)) return payload.data
  if (Array.isArray(payload)) return payload

  return []
}

const getPaginator = (payload) => {
  const body = payload?.data

  if (body && !Array.isArray(body)) {
    if (Array.isArray(body.data?.data)) return body.data
    if (Array.isArray(body.data)) return body
  }

  const data = payload?.data

  if (data && !Array.isArray(data)) {
    if (Array.isArray(data.data?.data)) return data.data
    if (Array.isArray(data.data)) return data
  }

  return null
}

const normalizeProductRow = (row = {}) => {
  const product = row.product || {}
  const quantity = Number(row.quantity ?? 0)
  const warehouse = row.warehouse || {}
  const location = row.location || {}

  return {
    id: row.id,
    productId: row.product_id ?? product.id,
    name: row.name ?? product.name ?? '—',
    reference: row.reference ?? product.reference ?? '—',
    brand: row.brand ?? product.brand ?? '—',
    price: row.price ?? product.price ?? null,
    warehouseId: row.warehouse_id ?? warehouse.id ?? null,
    warehouseName:
      row.warehouse_name ?? warehouse.name ?? row.from_warehouse_name ?? '—',
    locationId: row.location_id ?? location.id ?? null,
    locationName: row.location_name ?? location.name ?? '—',
    quantity,
    valuedQuantity: Number(row.valued_quantity ?? 0),
    unvaluedQuantity: Number(row.unvalued_quantity ?? 0),
    pump: row.pump ?? row.average_cost ?? null,
    purchaseValue: row.purchase_value ?? null,
    saleValue: row.sale_value ?? null,
    valuedSaleValue: row.valued_sale_value ?? null,
    status:
      row.status ??
      (quantity <= 0
        ? 'out_of_stock'
        : quantity <= 10
          ? 'low_stock'
          : 'in_stock'),
  }
}

const normalizeMovementRow = (row = {}) => {
  const product = row.product || {}
  const direction = row.direction || ''
  const movementType = row.movement_type || direction || '—'
  const isIn =
    direction === 'in' ||
    ['entry', 'reception', 'return', 'adjustment_in', 'transfer_in'].includes(
      movementType
    )
  const isTransfer = String(movementType).startsWith('transfer')

  const source =
    row.from_warehouse_name ??
    row.from_warehouse?.name ??
    (isTransfer || !isIn ? row.warehouse_name ?? row.warehouse?.name : null) ??
    '—'
  const destination =
    row.to_warehouse_name ??
    row.to_warehouse?.name ??
    row.destination_warehouse_name ??
    row.destination_warehouse?.name ??
    (isIn && !isTransfer ? row.warehouse_name ?? row.warehouse?.name : null) ??
    '—'

  return {
    id: row.id,
    movementType,
    direction,
    tone: isTransfer ? 'transfer' : isIn ? 'in' : 'out',
    quantity: Number(row.quantity || 0),
    quantityBefore:
      row.quantity_before === null || row.quantity_before === undefined
        ? null
        : Number(row.quantity_before),
    quantityAfter:
      row.quantity_after === null || row.quantity_after === undefined
        ? null
        : Number(row.quantity_after),
    unitCost: row.unit_cost ?? null,
    unitPrice: row.unit_price ?? null,
    documentNumber: row.document_number || '—',
    occurredAt: row.occurred_at || row.happened_at || row.created_at,
    createdAt: row.created_at,
    productName: row.product_name ?? product.name ?? '—',
    productReference: row.product_reference ?? product.reference ?? '—',
    source,
    destination,
    fromLocationName: row.from_location_name ?? row.location_name ?? '—',
    toLocationName:
      row.to_location_name ?? row.destination_location_name ?? '—',
    userName: row.user_name ?? row.user?.name ?? '—',
  }
}

const normalizeWarehouseCard = (row = {}) => ({
  id: row.id,
  name: row.name ?? '—',
  code: row.code ?? '—',
  city: row.city ?? '—',
  quantity: Number(row.quantity ?? row.total_units ?? 0),
  purchaseValue: row.purchase_value ?? null,
  saleValue: row.sale_value ?? null,
  locationCount: row.location_count ?? row.locations_count ?? null,
})

const normalizeBrandCard = (row) => {
  if (typeof row === 'string') {
    return {
      brand: row,
      quantity: null,
      purchaseValue: null,
      saleValue: null,
      productsCount: null,
    }
  }

  return {
    brand: row?.brand ?? '—',
    quantity: row?.quantity ?? null,
    purchaseValue: row?.purchase_value ?? null,
    saleValue: row?.sale_value ?? null,
    productsCount: row?.products_count ?? null,
  }
}

const findBalance = (rows, productId, warehouseId, locationId) =>
  rows.find((row) => {
    const balance = normalizeProductRow(row)

    return (
      balance.productId === Number(productId) &&
      balance.warehouseId === Number(warehouseId) &&
      (locationId
        ? balance.locationId === Number(locationId)
        : balance.locationId === null)
    )
  })

function Modal({ title, subtitle, onClose, busy, wide, children }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !busy) onClose()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [busy, onClose])

  return (
    <div
      className="admin-stock-modal-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        className={`admin-stock-modal ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="admin-stock-modal-close"
          onClick={onClose}
          disabled={busy}
          aria-label="Fermer"
        >
          <X size={18} />
        </button>

        <div className="admin-stock-modal-heading">
          <span>LOGISTIQUE & STOCK</span>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>

        {children}
      </div>
    </div>
  )
}

function LocationStockAdjustmentModal({ target, onClose, onSuccess }) {
  const [productInfo, setProductInfo] = useState(() => target.product || null)
  const [warehouseInfo, setWarehouseInfo] = useState(() => target.warehouse || null)
  const [locationInfo, setLocationInfo] = useState(() => target.location || null)
  const [initialQuantity, setInitialQuantity] = useState(() => Number(target.quantity ?? 0))
  const [quantity, setQuantity] = useState(() => String(Number(target.quantity ?? 0)))
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loadingBalance, setLoadingBalance] = useState(true)
  const [balanceConfirmed, setBalanceConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const [idempotencyKey] = useState(makeKey)
  const touchedRef = useRef(false)

  useEffect(() => {
    let active = true

    const search = target.product?.reference || target.product?.name || ''

    api
      .get('/admin/stock/products', {
        params: {
          ...(search ? { search } : {}),
          ...(target.warehouseId ? { warehouse_id: target.warehouseId } : {}),
          per_page: 100,
        },
      })
      .then((response) => {
        if (!active) return

        const rawRows = getPayloadList(response)
        const matchRow =
          rawRows.find(
            (row) => target.balanceId && row.id === Number(target.balanceId)
          ) ||
          rawRows.find((row) => {
            const normalized = normalizeProductRow(row)

            return (
              normalized.productId === Number(target.productId) &&
              normalized.warehouseId === Number(target.warehouseId) &&
              (target.locationId
                ? normalized.locationId === Number(target.locationId)
                : normalized.locationId === null)
            )
          })

        if (!matchRow) {
          setLoadingBalance(false)
          setBalanceConfirmed(false)
          setLoadError('Stock indisponible pour ce produit dans ce dépôt et cet emplacement.')
          return
        }

        const match = normalizeProductRow(matchRow)

        setProductInfo({
          name: match.name,
          brand: match.brand,
          reference: match.reference,
          image_url: matchRow.product?.image_url ?? target.product?.image_url ?? null,
        })
        setWarehouseInfo(match.warehouse || target.warehouse || null)
        setLocationInfo(match.location || target.location || null)
        setInitialQuantity(match.quantity)
        if (!touchedRef.current) setQuantity(String(match.quantity))
        setLoadError('')
        setBalanceConfirmed(true)
        setLoadingBalance(false)
      })
      .catch((fetchError) => {
        if (!active) return

        setLoadingBalance(false)
        setBalanceConfirmed(false)
        setLoadError(describeApiError(fetchError))
      })

    return () => {
      active = false
    }
  }, [target])

  const quantityNumber = quantity === '' ? NaN : Number(quantity)
  const isValidQuantity = Number.isInteger(quantityNumber) && quantityNumber >= 0
  const delta = isValidQuantity ? quantityNumber - initialQuantity : 0
  const tone = delta > 0 ? 'positive' : delta < 0 ? 'negative' : ''
  const depotLabel =
    warehouseInfo?.code === 'CAS'
      ? 'Casa'
      : warehouseInfo?.code === 'MEK'
        ? 'Meknès'
        : warehouseInfo?.name || 'Dépôt non renseigné'
  const locationLabel =
    locationInfo?.name || locationInfo?.code || 'Emplacement non assigné'

  const summaryText =
    quantity === '' || !isValidQuantity
      ? `Saisissez la quantité réelle (Stock actuel : ${formatNumber(initialQuantity)})`
      : delta === 0
        ? `Aucun écart (Stock actuel : ${formatNumber(initialQuantity)})`
        : delta > 0
          ? `+${formatNumber(delta)} unité(s) ajoutée(s) · Stock actuel : ${formatNumber(initialQuantity)} → Nouveau stock : ${formatNumber(quantityNumber)}`
          : `-${formatNumber(Math.abs(delta))} unité(s) retirée(s) · Stock actuel : ${formatNumber(initialQuantity)} → Nouveau stock : ${formatNumber(quantityNumber)}`

  const adjustQuantity = (amount) => {
    touchedRef.current = true
    setError('')
    setQuantity((current) => {
      const next = Math.max(0, Math.floor(Number(current) || 0) + amount)

      return String(next)
    })
  }

  const handleQuantityChange = (event) => {
    const raw = event.target.value

    touchedRef.current = true
    setError('')

    if (raw === '') {
      setQuantity('')

      return
    }

    const next = Math.floor(Number(raw))

    if (!Number.isFinite(next)) return

    setQuantity(String(Math.max(0, next)))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (busy || loadingBalance) return

    if (!target.productId || !target.warehouseId) {
      setError('Produit ou dépôt introuvable pour cet ajustement.')
      return
    }

    if (!balanceConfirmed) {
      setError(loadError || 'Stock indisponible pour ce produit.')
      return
    }

    if (!isValidQuantity) {
      setError('Saisissez une quantité entière positive.')
      return
    }

    if (delta === 0) {
      setError('Aucun écart entre le stock actuel et la nouvelle quantité.')
      return
    }

    if (!reason.trim()) {
      setError("Le motif de l'ajustement est obligatoire.")
      return
    }

    setBusy(true)
    setError('')

    try {
      const response = await api.post('/admin/stock/adjustments', {
        product_id: Number(target.productId),
        warehouse_id: Number(target.warehouseId),
        location_id: target.locationId ? Number(target.locationId) : null,
        direction: delta > 0 ? 'in' : 'out',
        quantity: Math.abs(delta),
        reason: reason.trim(),
        idempotency_key: idempotencyKey,
      })

      setBusy(false)
      onSuccess(response.data?.message || 'Ajustement de stock appliqué avec succès.')
    } catch (submitError) {
      setError(describeApiError(submitError))
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Ajustement du Stock"
      subtitle="Mise à jour rapide de l'inventaire en rayon"
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={handleSubmit}>
        <div className="admin-stock-adjust-product">
          <div className="admin-stock-adjust-thumb">
            {productInfo?.image_url && !imageFailed ? (
              <img
                src={productInfo.image_url}
                alt={productInfo.name || 'Produit'}
                onError={() => setImageFailed(true)}
              />
            ) : (
              <ImageOff size={22} />
            )}
          </div>

          <div className="admin-stock-adjust-copy">
            <strong>{productInfo?.name || '—'}</strong>
            <span>
              {productInfo?.brand || 'Marque non renseignée'} · Réf.{' '}
              {productInfo?.reference || '—'}
            </span>
            <span className="admin-stock-adjust-location">
              <MapPin size={13} />
              Dépôt : {depotLabel} · Emplacement : {locationLabel}
            </span>
          </div>
        </div>

        <div className="admin-stock-adjust-quantity">
          <label htmlFor="admin-stock-location-quantity">
            Quantité en stock réel
          </label>
          <div className="admin-stock-quantity-stepper">
            <button
              type="button"
              onClick={() => adjustQuantity(-1)}
              disabled={busy || !isValidQuantity || quantityNumber <= 0}
              aria-label="Diminuer la quantité"
            >
              <Minus size={16} />
            </button>
            <input
              id="admin-stock-location-quantity"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={quantity}
              onChange={handleQuantityChange}
              disabled={busy || loadingBalance}
              aria-label="Quantité en stock réel"
            />
            <button
              type="button"
              onClick={() => adjustQuantity(1)}
              disabled={busy || loadingBalance || !isValidQuantity}
              aria-label="Augmenter la quantité"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="admin-stock-quantity-shortcuts">
            {[-10, -5, 5, 10, 20].map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => adjustQuantity(step)}
                disabled={busy || loadingBalance}
              >
                {step > 0 ? `+${step}` : step}
              </button>
            ))}
          </div>
        </div>

        <div className={`admin-stock-adjust-summary ${tone}`}>
          {summaryText}
        </div>

        <label className="admin-stock-adjust-reason">
          Motif de l'ajustement *
          <select
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              setError('')
            }}
            disabled={busy}
          >
            <option value="">Sélectionnez un motif</option>
            {ADJUSTMENT_REASONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>

        {loadError && (
          <div className="admin-stock-form-error" role="alert">
            {loadError}
          </div>
        )}

        {error && (
          <div className="admin-stock-form-error" role="alert">
            {error}
          </div>
        )}

        <div className="admin-stock-modal-actions">
          <button
            type="button"
            className="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Annuler
          </button>
          <button type="submit" disabled={busy || loadingBalance || !balanceConfirmed}>
            <ClipboardCheck size={15} />
            {busy ? 'Enregistrement...' : 'Enregistrer le stock'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Pagination({ pagination, loading, onChange }) {
  if (!pagination) return null

  const current = Number(pagination.current_page || 1)
  const last = Number(pagination.last_page || 1)

  return (
    <div className="admin-stock-pagination">
      <span>
        Page {current} / {last} · {formatNumber(pagination.total)} résultat(s)
      </span>
      <div>
        <button
          type="button"
          disabled={loading || current <= 1}
          onClick={() => onChange(current - 1)}
        >
          <ChevronLeft size={14} /> Précédent
        </button>
        <button
          type="button"
          disabled={loading || current >= last}
          onClick={() => onChange(current + 1)}
        >
          Suivant <ChevronRight size={14} />
        </button>
      </div>
    </div>
  )
}

function AdminStock() {
  const { openSidebar } = useOutletContext() || {}
  const [overview, setOverview] = useState(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [overviewError, setOverviewError] = useState('')

  const [warehouses, setWarehouses] = useState([])
  const [locations, setLocations] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [productOptions, setProductOptions] = useState([])
  const [catalogError, setCatalogError] = useState('')

  const [productFilters, setProductFilters] = useState({
    search: '',
    brand: '',
    warehouse_id: '',
    status: '',
  })
  const [productPage, setProductPage] = useState(1)
  const [products, setProducts] = useState([])
  const [productsPagination, setProductsPagination] = useState(null)
  const [productsError, setProductsError] = useState('')
  const [productsLoading, setProductsLoading] = useState(true)

  const [movementFilters, setMovementFilters] = useState({
    search: '',
    movement_type: '',
    warehouse_id: '',
    product_id: '',
    date_from: '',
    date_to: '',
  })
  const [movementPage, setMovementPage] = useState(1)
  const [movements, setMovements] = useState([])
  const [movementsPagination, setMovementsPagination] = useState(null)
  const [movementsError, setMovementsError] = useState('')
  const [movementsLoading, setMovementsLoading] = useState(true)

  const [journalTab, setJournalTab] = useState('movements')
  const [receptionPage, setReceptionPage] = useState(1)
  const [receptions, setReceptions] = useState([])
  const [receptionsPagination, setReceptionsPagination] = useState(null)
  const [adjustmentPage, setAdjustmentPage] = useState(1)
  const [adjustments, setAdjustments] = useState([])
  const [adjustmentsPagination, setAdjustmentsPagination] = useState(null)
  const [journalError, setJournalError] = useState('')
  const [journalLoading, setJournalLoading] = useState(true)
  const [locationWarehouseFilter, setLocationWarehouseFilter] = useState('')

  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState('')
  const [recordedQuantity, setRecordedQuantity] = useState(null)
  const submitLockRef = useRef(false)
  const [toast, setToast] = useState(null)
  const [report, setReport] = useState(null)
  const [reportLoading, setReportLoading] = useState(false)

  const modalType = modal?.type

  const fetchOverview = useCallback(async () => {
    try {
      const response = await fetchAdminStockOverview()

      setOverviewError('')
      setOverview(response?.data ?? null)
    } catch (error) {
      setOverviewError(describeApiError(error))
    } finally {
      setOverviewLoading(false)
    }
  }, [])

  const fetchCatalogs = useCallback(async () => {
    const results = await Promise.allSettled([
      dedupedGet('/admin/stock/warehouses'),
      dedupedGet('/admin/stock/locations'),
      dedupedGet('/admin/stock/suppliers'),
      dedupedGet('/admin/stock/products', { params: { per_page: 100 } }),
    ])

    const valueAt = (index) =>
      results[index].status === 'fulfilled' ? results[index].value : null

    setWarehouses(getPayloadList(valueAt(0)))
    setLocations(getPayloadList(valueAt(1)))
    setSuppliers(getPayloadList(valueAt(2)))
    setProductOptions(getPayloadList(valueAt(3)))

    const failures = results.filter((result) => result.status === 'rejected')

    setCatalogError(
      failures.length
        ? `Certaines listes de référence n’ont pas pu être chargées : ${describeApiError(failures[0].reason)}`
        : ''
    )
  }, [])

  const fetchProducts = useCallback(async (filters, page) => {
    try {
      const response = await api.get('/admin/stock/products', {
        params: { ...compactParams(filters), page, per_page: PAGE_SIZE },
      })

      setProductsError('')
      setProducts(getPayloadList(response))
      setProductsPagination(getPaginator(response))
    } catch (error) {
      setProducts([])
      setProductsPagination(null)
      setProductsError(describeApiError(error))
    } finally {
      setProductsLoading(false)
    }
  }, [])

  const fetchMovements = useCallback(async (filters, page) => {
    try {
      const response = await api.get('/admin/stock/movements', {
        params: { ...compactParams(filters), page, per_page: PAGE_SIZE },
      })

      setMovementsError('')
      setMovements(getPayloadList(response).map(normalizeMovementRow))
      setMovementsPagination(getPaginator(response))
    } catch (error) {
      setMovements([])
      setMovementsPagination(null)
      setMovementsError(describeApiError(error))
    } finally {
      setMovementsLoading(false)
    }
  }, [])

  const fetchReceptions = useCallback(async (page) => {
    try {
      const response = await api.get('/admin/stock/receptions', {
        params: { page, per_page: JOURNAL_PAGE_SIZE },
      })

      setJournalError('')
      setReceptions(getPayloadList(response))
      setReceptionsPagination(getPaginator(response))
    } catch (error) {
      setReceptions([])
      setReceptionsPagination(null)
      setJournalError(describeApiError(error))
    } finally {
      setJournalLoading(false)
    }
  }, [])

  const fetchAdjustments = useCallback(async (page) => {
    try {
      const response = await api.get('/admin/stock/adjustments', {
        params: { page, per_page: JOURNAL_PAGE_SIZE },
      })

      setJournalError('')
      setAdjustments(getPayloadList(response))
      setAdjustmentsPagination(getPaginator(response))
    } catch (error) {
      setAdjustments([])
      setAdjustmentsPagination(null)
      setJournalError(describeApiError(error))
    } finally {
      setJournalLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOverview()
      fetchCatalogs()
    }, 0)

    return () => clearTimeout(timer)
  }, [fetchOverview, fetchCatalogs])

  useEffect(() => {
    const timer = setTimeout(
      () => fetchProducts(productFilters, productPage),
      productFilters.search ? 300 : 0
    )

    return () => clearTimeout(timer)
  }, [productFilters, productPage, fetchProducts])

  useEffect(() => {
    const timer = setTimeout(
      () => fetchMovements(movementFilters, movementPage),
      movementFilters.search ? 300 : 0
    )

    return () => clearTimeout(timer)
  }, [movementFilters, movementPage, fetchMovements])

  useEffect(() => {
    const timer = setTimeout(() => {
      if (journalTab === 'receptions') fetchReceptions(receptionPage)
      if (journalTab === 'adjustments') fetchAdjustments(adjustmentPage)
    }, 0)

    return () => clearTimeout(timer)
  }, [journalTab, receptionPage, adjustmentPage, fetchReceptions, fetchAdjustments])

  useEffect(() => {
    if (!toast) return undefined

    const timer = setTimeout(() => setToast(null), 5000)

    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (modalType !== 'adjustment' || !form.product_id || !form.warehouse_id) {
      return undefined
    }

    let active = true

    const localBalance = findBalance(
      [...productOptions, ...products],
      form.product_id,
      form.warehouse_id,
      form.location_id
    )
    const selected = productOptions.find(
      (row) => normalizeProductRow(row).productId === Number(form.product_id)
    )
    const selectedRow = normalizeProductRow(selected)

    api
      .get('/admin/stock/products', {
        params: {
          search: selectedRow.reference !== '—' ? selectedRow.reference : selectedRow.name,
          warehouse_id: form.warehouse_id,
          per_page: 100,
        },
      })
      .then((response) => {
        if (!active) return

        const match = findBalance(
          getPayloadList(response),
          form.product_id,
          form.warehouse_id,
          form.location_id
        ) || localBalance

        setRecordedQuantity(match ? Number(normalizeProductRow(match).quantity) : 0)
      })
      .catch(() => {
        if (!active) return

        setRecordedQuantity(
          localBalance ? Number(normalizeProductRow(localBalance).quantity) : null
        )
      })

    return () => {
      active = false
    }
  }, [modalType, form.product_id, form.warehouse_id, form.location_id, productOptions, products])

  const brandOptions = useMemo(() => {
    const values = new Set()
    const overviewBrands = overview?.brands || []

    overviewBrands.forEach((row) => {
      const brand = typeof row === 'string' ? row : row?.brand

      if (brand) values.add(brand)
    })

    productOptions.forEach((row) => {
      const brand = normalizeProductRow(row).brand

      if (brand && brand !== '—') values.add(brand)
    })

    return Array.from(values).sort((first, second) => first.localeCompare(second, 'fr'))
  }, [overview, productOptions])

  const productSelectOptions = useMemo(() => {
    const byId = new Map()

    productOptions.forEach((row) => {
      const product = normalizeProductRow(row)

      if (product.productId && !byId.has(product.productId)) {
        byId.set(product.productId, product)
      }
    })

    return Array.from(byId.values())
  }, [productOptions])

  const visibleLocations = useMemo(
    () =>
      locations.filter(
        (location) =>
          !locationWarehouseFilter ||
          String(location.warehouse_id) === String(locationWarehouseFilter)
      ),
    [locations, locationWarehouseFilter]
  )

  const locationProducts = useMemo(
    () => productOptions.filter((row) => row?.warehouse?.id),
    [productOptions]
  )

  const visibleLocationProducts = useMemo(
    () =>
      locationProducts.filter(
        (row) =>
          !locationWarehouseFilter ||
          String(row.warehouse.id) === String(locationWarehouseFilter)
      ),
    [locationProducts, locationWarehouseFilter]
  )

  const warehouseProductCount = (warehouseId) =>
    locationProducts.filter(
      (row) => String(row.warehouse.id) === String(warehouseId)
    ).length

  const chartRows = useMemo(
    () =>
      (overview?.monthly_chart || []).map((row) => ({
        date: row.date,
        inQuantity: Number(row.in_quantity || 0),
        outQuantity: Number(row.out_quantity || 0),
      })),
    [overview]
  )

  const chartMax = Math.max(
    1,
    ...chartRows.flatMap((row) => [row.inQuantity, row.outQuantity])
  )

  const warehouseCards = (overview?.warehouses || []).map(normalizeWarehouseCard)
  const brandCards = (overview?.brands || []).map(normalizeBrandCard)
  const lowStockRows = overview?.low_stock || []
  const recentMovements = (overview?.recent_movements || []).map(
    normalizeMovementRow
  )
  const stats = overview?.stats || {}

  const refreshAll = useCallback(async () => {
    setOverviewLoading(true)
    setProductsLoading(true)
    setMovementsLoading(true)
    setJournalLoading(true)

    await Promise.all([
      fetchOverview(),
      fetchCatalogs(),
      fetchProducts(productFilters, productPage),
      fetchMovements(movementFilters, movementPage),
      fetchReceptions(receptionPage),
      fetchAdjustments(adjustmentPage),
    ])
  }, [
    fetchOverview,
    fetchCatalogs,
    fetchProducts,
    fetchMovements,
    fetchReceptions,
    fetchAdjustments,
    productFilters,
    productPage,
    movementFilters,
    movementPage,
    receptionPage,
    adjustmentPage,
  ])

  const notify = (type, text) => setToast({ type, text })

  const closeModal = useCallback(() => {
    setModal(null)
    setForm({})
    setModalError('')
    setRecordedQuantity(null)
    submitLockRef.current = false
  }, [])

  const updateForm = (field, value) => {
    if (['product_id', 'warehouse_id', 'location_id'].includes(field)) {
      setRecordedQuantity(null)
    }

    setForm((current) => ({ ...current, [field]: value }))
  }

  const openProductModal = () => {
    setForm({
      name: '',
      reference: '',
      brand: '',
      price: '',
      stock: 0,
      is_active: true,
    })
    setModalError('')
    setModal({ type: 'product' })
  }

  const openWarehouseModal = (item = null) => {
    setForm(
      item
        ? {
            id: item.id,
            name: item.name || '',
            code: item.code || '',
            city: item.city || '',
            address: item.address || '',
            is_active: item.is_active !== false,
          }
        : { name: '', code: '', city: '', address: '', is_active: true }
    )
    setModalError('')
    setModal({ type: 'warehouse', item })
  }

  const openLocationModal = (item = null) => {
    setForm(
      item
        ? {
            id: item.id,
            warehouse_id: item.warehouse_id || '',
            name: item.name || '',
            code: item.code || '',
            description: item.description || '',
            is_active: item.is_active !== false,
          }
        : {
            warehouse_id: warehouses[0]?.id || '',
            name: '',
            code: '',
            description: '',
            is_active: true,
          }
    )
    setModalError('')
    setModal({ type: 'location', item })
  }

  const openReceptionModal = () => {
    setForm({
      supplier_id: suppliers[0]?.id || '',
      warehouse_id: warehouses[0]?.id || '',
      location_id: '',
      document_number: '',
      received_at: new Date().toISOString().slice(0, 10),
      notes: '',
      items: [{ product_id: '', quantity: 1, unit_cost: '' }],
      idempotency_key: makeKey(),
    })
    setModalError('')
    setModal({ type: 'reception' })
  }

  const openLocationAdjustmentModal = (row) => {
    setForm({})
    setModalError('')
    setModal({
      type: 'location-adjustment',
      target: {
        balanceId: row.id ?? null,
        productId: row.product?.id ?? null,
        warehouseId: row.warehouse?.id ?? null,
        locationId: row.location?.id ?? null,
        quantity: Number(row.quantity ?? 0),
        product: row.product || null,
        warehouse: row.warehouse || null,
        location: row.location || null,
      },
    })
  }

  const openAdjustmentModal = (product = null) => {
    setRecordedQuantity(null)
    setForm({
      product_id: product?.productId || '',
      warehouse_id: product?.warehouseId || warehouses[0]?.id || '',
      location_id: product?.locationId || '',
      counted_quantity: product ? product.quantity : '',
      reason: '',
      notes: '',
      idempotency_key: makeKey(),
    })
    setModalError('')
    setModal({ type: 'adjustment' })
  }

  const openMovementModal = () => {
    setForm({
      movement_type: 'entry',
      product_id: '',
      from_warehouse_id: '',
      from_location_id: '',
      to_warehouse_id: warehouses[0]?.id || '',
      to_location_id: '',
      quantity: 1,
      unit_cost: '',
      document_number: '',
      notes: '',
      idempotency_key: makeKey(),
    })
    setModalError('')
    setModal({ type: 'movement' })
  }

  const openDeleteModal = (resource, item) => {
    setForm({})
    setModalError('')
    setModal({ type: 'delete', resource, item })
  }

  const changeProductFilter = (field, value) => {
    setProductsLoading(true)
    setProductPage(1)
    setProductFilters((current) => ({ ...current, [field]: value }))
  }

  const changeMovementFilter = (field, value) => {
    setMovementsLoading(true)
    setMovementPage(1)
    setMovementFilters((current) => ({ ...current, [field]: value }))
  }

  const exportStock = async () => {
    try {
      const response = await api.get('/admin/stock/export', {
        params: compactParams(productFilters),
        responseType: 'blob',
      })
      const url = URL.createObjectURL(
        new Blob([response.data], { type: 'text/csv;charset=utf-8;' })
      )
      const link = document.createElement('a')

      link.href = url
      link.download = `stock-laalej-${new Date().toISOString().slice(0, 10)}.csv`
      link.click()
      URL.revokeObjectURL(url)
      notify('success', 'Export CSV généré avec succès.')
    } catch (error) {
      notify('error', `Export impossible : ${describeApiError(error)}`)
    }
  }

  const openReport = async () => {
    setReportLoading(true)

    try {
      const response = await api.get('/admin/stock/movements', {
        params: { per_page: 100 },
      })

      setReport({
        overview,
        movements: getPayloadList(response).map(normalizeMovementRow),
        generatedAt: new Date().toISOString(),
      })
    } catch (error) {
      notify('error', `Rapport indisponible : ${describeApiError(error)}`)
    } finally {
      setReportLoading(false)
    }
  }

  const submitWarehouse = async () => {
    if (!form.name?.trim() || !form.code?.trim()) {
      setModalError('Le nom et le code de l’entrepôt sont obligatoires.')
      return
    }

    setModalBusy(true)
    setModalError('')

    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      city: form.city?.trim() || null,
      address: form.address?.trim() || null,
      is_active: Boolean(form.is_active),
    }

    try {
      if (form.id) {
        await api.put(`/admin/stock/warehouses/${form.id}`, payload)
      } else {
        await api.post('/admin/stock/warehouses', payload)
      }

      notify('success', form.id ? 'Entrepôt mis à jour.' : 'Entrepôt créé.')
      closeModal()
      await refreshAll()
    } catch (error) {
      setModalError(describeApiError(error))
    } finally {
      setModalBusy(false)
    }
  }

  const submitProduct = async () => {
    const name = form.name?.trim() || ''
    const reference = form.reference?.trim() || null
    const brand = form.brand?.trim() || null
    const price = Number(form.price)
    const stock = Number(form.stock ?? 0)

    if (
      !name ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(stock) ||
      stock < 0
    ) {
      setModalError('Renseignez un nom, un prix valide et une quantité initiale entière positive.')
      return
    }

    setModalBusy(true)
    setModalError('')

    try {
      await api.post('/products', {
        name,
        reference,
        brand,
        price,
        stock,
        is_active: Boolean(form.is_active),
      })

      notify('success', 'Produit créé avec succès.')
      closeModal()
      await refreshAll()
    } catch (error) {
      setModalError(describeApiError(error))
    } finally {
      setModalBusy(false)
    }
  }

  const submitLocation = async () => {
    if (!form.warehouse_id || !form.name?.trim()) {
      setModalError('Sélectionnez un entrepôt et saisissez un nom de casier.')
      return
    }

    setModalBusy(true)
    setModalError('')

    const payload = {
      warehouse_id: Number(form.warehouse_id),
      name: form.name.trim(),
      code: form.code?.trim() || null,
      description: form.description?.trim() || null,
      is_active: Boolean(form.is_active),
    }

    try {
      if (form.id) {
        await api.put(`/admin/stock/locations/${form.id}`, payload)
      } else {
        await api.post('/admin/stock/locations', payload)
      }

      notify('success', form.id ? 'Casier mis à jour.' : 'Casier créé.')
      closeModal()
      await refreshAll()
    } catch (error) {
      setModalError(describeApiError(error))
    } finally {
      setModalBusy(false)
    }
  }

  const submitDelete = async () => {
    if (!modal?.item?.id) return

    setModalBusy(true)
    setModalError('')

    const endpoint =
      modal.resource === 'warehouse' ? 'warehouses' : 'locations'

    try {
      const response = await api.delete(
        `/admin/stock/${endpoint}/${modal.item.id}`
      )

      notify(
        'success',
        response.data?.message ||
          (modal.resource === 'warehouse'
            ? 'Entrepôt supprimé.'
            : 'Casier supprimé.')
      )
      closeModal()
      await refreshAll()
    } catch (error) {
      setModalError(describeApiError(error))
    } finally {
      setModalBusy(false)
    }
  }

  const updateReceptionItem = (index, field, value) =>
    setForm((current) => ({
      ...current,
      items: current.items.map((line, lineIndex) =>
        lineIndex === index ? { ...line, [field]: value } : line
      ),
    }))

  const submitReception = async () => {
    if (submitLockRef.current) return

    const items = (form.items || [])
      .map((line) => ({
        product_id: Number(line.product_id),
        quantity: Number(line.quantity),
        unit_cost: line.unit_cost === '' || line.unit_cost === null || line.unit_cost === undefined
          ? null
          : Number(line.unit_cost),
        location_id: form.location_id ? Number(form.location_id) : null,
      }))
      .filter((line) => line.product_id && line.quantity > 0)

    const documentNumber = form.document_number?.trim() || ''

    if (!form.warehouse_id || !documentNumber || items.length === 0) {
      setModalError('Sélectionnez un entrepôt, indiquez le n° de bon de livraison et ajoutez au moins une ligne produit valide.')
      return
    }

    setModalBusy(true)
    setModalError('')
    submitLockRef.current = true

    const payload = {
      supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
      warehouse_id: Number(form.warehouse_id),
      location_id: form.location_id ? Number(form.location_id) : null,
      document_number: documentNumber,
      received_at: form.received_at || null,
      notes: form.notes?.trim() || null,
      items,
      reference_number: documentNumber || undefined,
      supplier_invoice_number: documentNumber || undefined,
      idempotency_key: form.idempotency_key,
    }

    try {
      const response = await api.post('/admin/stock/receptions', payload)

      notify('success', response.data?.message || 'Réception enregistrée.')
      closeModal()
      await refreshAll()
    } catch (error) {
      setModalError(describeApiError(error))
    } finally {
      submitLockRef.current = false
      setModalBusy(false)
    }
  }

  const submitAdjustment = async () => {
    if (submitLockRef.current) return

    const counted = Number(form.counted_quantity)

    if (!form.product_id || !form.warehouse_id || !Number.isFinite(counted) || counted < 0) {
      setModalError('Sélectionnez un produit, un entrepôt et une quantité comptée valide.')
      return
    }

    if (recordedQuantity === null || !Number.isFinite(Number(recordedQuantity))) {
      setModalError('Le solde enregistré n’est pas encore disponible. Réessayez dans un instant.')
      return
    }

    const recorded = Number(recordedQuantity)
    const delta = counted - recorded

    if (delta === 0) {
      setModalError('àun écart constaté entre le solde enregistré et le comptage.')
      return
    }

    if (!form.reason?.trim()) {
      setModalError('Le motif de l’ajustement est obligatoire.')
      return
    }

    setModalBusy(true)
    setModalError('')
    submitLockRef.current = true

    const payload = {
      product_id: Number(form.product_id),
      warehouse_id: Number(form.warehouse_id),
      location_id: form.location_id ? Number(form.location_id) : null,
      counted_quantity: counted,
      reason: form.reason.trim(),
      notes: form.notes?.trim() || null,
      direction: delta > 0 ? 'in' : 'out',
      quantity: Math.abs(delta),
      idempotency_key: form.idempotency_key,
    }

    try {
      const response = await api.post('/admin/stock/adjustments', payload)

      notify('success', response.data?.message || 'Ajustement appliqué.')
      closeModal()
      await refreshAll()
    } catch (error) {
      setModalError(describeApiError(error))
    } finally {
      submitLockRef.current = false
      setModalBusy(false)
    }
  }

  const submitMovement = async () => {
    if (submitLockRef.current) return

    const type = form.movement_type
    const quantity = Number(form.quantity)

    if (!form.product_id || !Number.isFinite(quantity) || quantity <= 0) {
      setModalError('Sélectionnez un produit et saisissez une quantité valide.')
      return
    }

    let fromWarehouseId = ''
    let fromLocationId = ''
    let toWarehouseId = ''
    let toLocationId = ''

    if (type === 'entry') {
      toWarehouseId = form.to_warehouse_id
      toLocationId = form.to_location_id
    } else if (type === 'exit') {
      fromWarehouseId = form.from_warehouse_id
      fromLocationId = form.from_location_id
    } else {
      fromWarehouseId = form.from_warehouse_id
      fromLocationId = form.from_location_id
      toWarehouseId = form.to_warehouse_id
      toLocationId = form.to_location_id
    }

    if (!fromWarehouseId && !toWarehouseId) {
      setModalError('Sélectionnez au moins un entrepôt source ou destination.')
      return
    }

    if (
      type === 'transfer' &&
      fromWarehouseId &&
      toWarehouseId &&
      String(fromWarehouseId) === String(toWarehouseId)
    ) {
      setModalError('Les entrepôts source et destination doivent être différents.')
      return
    }

    setModalBusy(true)
    setModalError('')
    submitLockRef.current = true

    const sourceWarehouse = fromWarehouseId || toWarehouseId
    const sourceLocation = fromLocationId || toLocationId || null
    const payload = {
      movement_type: type,
      product_id: Number(form.product_id),
      from_warehouse_id: fromWarehouseId ? Number(fromWarehouseId) : null,
      from_location_id: fromLocationId ? Number(fromLocationId) : null,
      to_warehouse_id: toWarehouseId ? Number(toWarehouseId) : null,
      to_location_id: toLocationId ? Number(toLocationId) : null,
      warehouse_id: Number(sourceWarehouse),
      location_id: sourceLocation ? Number(sourceLocation) : null,
      destination_warehouse_id:
        type === 'transfer' && toWarehouseId ? Number(toWarehouseId) : null,
      destination_location_id:
        type === 'transfer' && toLocationId ? Number(toLocationId) : null,
      quantity,
      unit_cost:
        form.unit_cost === '' || form.unit_cost === null || form.unit_cost === undefined
          ? null
          : Number(form.unit_cost),
      document_number: form.document_number?.trim() || null,
      notes: form.notes?.trim() || null,
      idempotency_key: form.idempotency_key,
    }

    try {
      const response = await api.post('/admin/stock/movements', payload)

      notify('success', response.data?.message || 'Mouvement enregistré.')
      closeModal()
      await refreshAll()
    } catch (error) {
      setModalError(describeApiError(error))
    } finally {
      submitLockRef.current = false
      setModalBusy(false)
    }
  }

  const valuedUnits = Number(stats.valued_units ?? 0)
  const unvaluedUnits = Number(stats.unvalued_units ?? 0)
  const hasPurchaseCosts = valuedUnits > 0
  const purchaseValue = hasPurchaseCosts
    ? Number(stats.purchase_value ?? 0)
    : null
  const saleValue = Number(stats.sale_value ?? 0)
  const valuedSaleValue = Number(stats.valued_sale_value ?? 0)
  const projectedMargin = hasPurchaseCosts
    ? valuedSaleValue - purchaseValue
    : null

  const kpis = [
    {
      label: 'Valeur Achat Totale (PUMP)',
      value: formatOptionalMoney(purchaseValue),
      meta: `${formatNumber(valuedUnits)} unités valorisées`,
      icon: Boxes,
      tone: 'red',
    },
    {
      label: 'Valeur Marchande (Vente)',
      value: formatMoney(saleValue),
      meta:
        unvaluedUnits > 0
          ? `Prix de vente × stock physique · ${formatNumber(unvaluedUnits)} unités non valorisées`
          : 'Prix de vente × stock physique',
      icon: Package,
      tone: 'blue',
    },
    {
      label: 'Marge Brute Projetée',
      value: formatOptionalMoney(projectedMargin),
      meta: 'Valeur vente valorisée – valeur achat',
      icon: ArrowUpRight,
      tone: 'green',
    },
    {
      label: 'Total Unités Physiques',
      value: formatNumber(stats.total_units),
      meta: `${formatNumber(stats.references_count)} références · ${formatNumber(stats.warehouse_count)} dépôts`,
      icon: ClipboardCheck,
      tone: 'orange',
    },
  ]

  return (
    <main className="admin-stock-page">
      <header className="admin-stock-header">
        <div className="admin-stock-header-main">
          <button type="button" className="admin-stock-mobile-menu" onClick={openSidebar} aria-label="Ouvrir le menu">
            <Menu size={18} />
          </button>
          <div className="admin-stock-heading">
            <p className="admin-stock-eyebrow">LOGISTIQUE &amp; PIÈCES DÉTACHÉES</p>
            <h1>Gestion des Stocks &amp; Entrepôts</h1>
            <p>Surveillez vos niveaux de stock, vos emplacements et l'historique des mouvements.</p>
          </div>
        </div>

        <div className="admin-stock-header-actions">
          <button type="button" className="admin-stock-action-btn" onClick={() => openAdjustmentModal()}>
            <ClipboardCheck size={15} />
            <span>Ajustement d'inventaire</span>
          </button>
          <button type="button" className="admin-stock-action-btn" onClick={exportStock}>
            <FileSpreadsheet size={15} />
            <span>Exporter Flux (Excel)</span>
          </button>
          <button type="button" className="admin-stock-action-btn" onClick={openReport} disabled={reportLoading}>
            <FileText size={15} />
            <span>{reportLoading ? 'Génération...' : 'Fiche Audit (PDF)'}</span>
          </button>
          <button type="button" className="admin-stock-action-btn primary" onClick={openReceptionModal}>
            <Truck size={15} />
            <span>Réception Fournisseur</span>
          </button>
        </div>
      </header>

      {toast && (
        <div className={`admin-stock-toast ${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'}>
          {toast.type === 'error' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Fermer la notification">
            <X size={14} />
          </button>
        </div>
      )}

      {(overviewError || catalogError) && (
        <div className="admin-stock-alerts-stack">
          {overviewError && (
            <div className="admin-stock-banner" role="alert">
              <AlertTriangle size={16} />
              <span>{overviewError}</span>
              <button type="button" onClick={() => { setOverviewLoading(true); fetchOverview(); }}>
                <RefreshCw size={14} /> Réessayer
              </button>
            </div>
          )}
          {catalogError && (
            <div className="admin-stock-banner" role="alert">
              <AlertTriangle size={16} />
              <span>{catalogError}</span>
              <button type="button" onClick={fetchCatalogs}>
                <RefreshCw size={14} /> Réessayer
              </button>
            </div>
          )}
        </div>
      )}

      <section className="admin-stock-kpis" aria-label="Indicateurs des stocks">
        {kpis.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className={`admin-stock-kpi tone-${tone}`}>
            <div className="admin-stock-kpi-body">
              <span className="admin-stock-kpi-label">{label}</span>
              <strong className="admin-stock-kpi-value">{overviewLoading && !overview ? '—' : value}</strong>
            </div>
            <div className="admin-stock-kpi-icon"><Icon size={18} /></div>
          </article>
        ))}
      </section>

      <section className="admin-stock-panel admin-stock-journal-panel" aria-labelledby="stock-journal-title">
        <header className="admin-stock-panel-header">
          <div className="admin-stock-panel-title-wrap">
            <span className="admin-stock-panel-icon"><RefreshCw size={16} /></span>
            <div>
              <h2 id="stock-journal-title">Journal des Mouvements</h2>
              <p>Historique complet des flux</p>
            </div>
          </div>
          <button type="button" className="admin-stock-link-btn" onClick={() => { setJournalTab('movements'); setMovementPage(1); }}>
            Voir tout l'historique
          </button>
        </header>

        <div className="admin-stock-journal-tools">
          <div className="admin-stock-tabs admin-stock-journal-tabs">
            <button type="button" className={journalTab === 'movements' ? 'active' : ''} onClick={() => { if (journalTab !== 'movements') setJournalLoading(true); setJournalTab('movements'); }}>Mouvements</button>
            <button type="button" className={journalTab === 'receptions' ? 'active' : ''} onClick={() => { if (journalTab !== 'receptions') setJournalLoading(true); setJournalTab('receptions'); }}>Réceptions</button>
            <button type="button" className={journalTab === 'adjustments' ? 'active' : ''} onClick={() => { if (journalTab !== 'adjustments') setJournalLoading(true); setJournalTab('adjustments'); }}>Ajustements</button>
          </div>
          {journalTab === 'movements' && (
            <label className="admin-stock-inline-search">
              <Search size={14} />
              <input value={movementFilters.search} onChange={(event) => changeMovementFilter('search', event.target.value)} placeholder="Rechercher un mouvement..." />
            </label>
          )}
        </div>

        {journalError && (
          <div className="admin-stock-banner inline" role="alert">
            <AlertTriangle size={15} /> {journalError}
          </div>
        )}

        <div className="admin-stock-table-scroll">
          {journalTab === 'movements' && (
            <table className="admin-stock-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Produit</th>
                  <th>Trajet</th>
                  <th>Qté</th>
                  <th>Document</th>
                  <th>Utilisateur</th>
                </tr>
              </thead>
              <tbody>
                {movementsLoading && movements.length === 0 && !movementsError ? (
                  <tr><td colSpan="7" className="admin-stock-empty-row">Chargement des mouvements...</td></tr>
                ) : movements.length === 0 && !movementsError ? (
                  <tr><td colSpan="7" className="admin-stock-empty-row">àun mouvement enregistré.</td></tr>
                ) : (
                  movements.map((movement) => (
                    <tr key={movement.id}>
                      <td>{formatDate(movement.occurredAt, true)}</td>
                      <td>
                        <span className={`admin-stock-movement-tag ${movement.tone}`}>
                          {MOVEMENT_LABELS[movement.movementType] || movement.movementType}
                        </span>
                      </td>
                      <td>
                        <strong>{movement.productName}</strong>
                        <small>{movement.productReference}</small>
                      </td>
                      <td>
                        <span>{movement.source} → {movement.destination}</span>
                        <small>{movement.fromLocationName !== '—' ? movement.fromLocationName : '—'}{movement.toLocationName !== '—' ? ` → ${movement.toLocationName}` : ''}</small>
                      </td>
                      <td><strong>{formatNumber(movement.quantity)}</strong></td>
                      <td>{movement.documentNumber}</td>
                      <td>{movement.userName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {journalTab === 'receptions' && (
            <table className="admin-stock-table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Fournisseur</th>
                  <th>Entrepôt</th>
                  <th>Réception</th>
                  <th>Lignes</th>
                  <th>Coût total</th>
                </tr>
              </thead>
              <tbody>
                {journalLoading && receptions.length === 0 && !journalError ? (
                  <tr><td colSpan="6" className="admin-stock-empty-row">Chargement des réceptions...</td></tr>
                ) : receptions.length === 0 && !journalError ? (
                  <tr><td colSpan="6" className="admin-stock-empty-row">àune réception enregistrée.</td></tr>
                ) : (
                  receptions.map((reception) => (
                    <tr key={reception.id}>
                      <td>
                        <strong>{reception.reference_number || reception.document_number || `REC-${reception.id}`}</strong>
                        {(reception.supplier_invoice_number || reception.document_number) && <small>BL {reception.supplier_invoice_number || reception.document_number}</small>}
                      </td>
                      <td>{reception.supplier?.name || reception.supplier_name || '—'}</td>
                      <td>{reception.warehouse?.name || reception.warehouse_name || '—'}</td>
                      <td>{formatDate(reception.received_at, true)}</td>
                      <td>{formatNumber(reception.items?.length ?? reception.items_count ?? 0)}</td>
                      <td>{reception.total_cost === null || reception.total_cost === undefined ? '—' : formatMoney(reception.total_cost)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {journalTab === 'adjustments' && (
            <table className="admin-stock-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Produit</th>
                  <th>Entrepôt / casier</th>
                  <th>Écart</th>
                  <th>Motif</th>
                  <th>Utilisateur</th>
                </tr>
              </thead>
              <tbody>
                {journalLoading && adjustments.length === 0 && !journalError ? (
                  <tr><td colSpan="6" className="admin-stock-empty-row">Chargement des ajustements...</td></tr>
                ) : adjustments.length === 0 && !journalError ? (
                  <tr><td colSpan="6" className="admin-stock-empty-row">àun ajustement enregistré.</td></tr>
                ) : (
                  adjustments.map((adjustment) => (
                    <tr key={adjustment.id}>
                      <td>{formatDate(adjustment.created_at, true)}</td>
                      <td>
                        <strong>{adjustment.product?.name || adjustment.product_name || '—'}</strong>
                        <small>{adjustment.product?.reference || adjustment.product_reference || ''}</small>
                      </td>
                      <td>
                        <span>{adjustment.warehouse?.name || adjustment.warehouse_name || '—'}</span>
                        <small>{adjustment.location?.name || adjustment.location_name || '—'}</small>
                      </td>
                      <td>
                        <span className={`admin-stock-movement-tag ${adjustment.direction === 'out' ? 'out' : 'in'}`}>
                          {adjustment.direction === 'out' ? '-' : '+'}{formatNumber(adjustment.quantity ?? adjustment.delta ?? 0)}
                        </span>
                      </td>
                      <td>{adjustment.reason || '—'}</td>
                      <td>{adjustment.user?.name || adjustment.user_name || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="admin-stock-panel-footer">
          {journalTab === 'movements' && <Pagination pagination={movementsPagination} loading={movementsLoading} onChange={(page) => { setMovementsLoading(true); setMovementPage(page); }} />}
          {journalTab === 'receptions' && <Pagination pagination={receptionsPagination} loading={journalLoading} onChange={(page) => { setJournalLoading(true); setReceptionPage(page); }} />}
          {journalTab === 'adjustments' && <Pagination pagination={adjustmentsPagination} loading={journalLoading} onChange={(page) => { setJournalLoading(true); setAdjustmentPage(page); }} />}
        </div>
      </section>

      <section className="admin-stock-panel admin-stock-locations-panel" aria-labelledby="stock-locations-title">
        <header className="admin-stock-panel-header">
          <div className="admin-stock-panel-title-wrap">
            <span className="admin-stock-panel-icon"><MapPin size={16} /></span>
            <div>
              <h2 id="stock-locations-title">Emplacements &amp; Casiers – Entrepôts</h2>
              <p>Localisation rapide pour la préparation de commandes.</p>
            </div>
          </div>
          <button type="button" className="admin-stock-icon-btn" onClick={() => openLocationModal()} aria-label="Ajouter un casier" title="Ajouter un casier">
            <Plus size={16} />
          </button>
        </header>

        <div className="admin-stock-depot-tabs" role="group" aria-label="Filtrer les emplacements par dépôt">
          <button type="button" className={locationWarehouseFilter === '' ? 'active' : ''} onClick={() => setLocationWarehouseFilter('')}>
            Tous ({locationProducts.length})
          </button>
          {warehouses.map((warehouse) => {
            const depotLabel = warehouse.code === 'CAS' ? 'Casa' : warehouse.code === 'MEK' ? 'Meknès' : warehouse.name

            return (
              <button type="button" key={warehouse.id} className={String(locationWarehouseFilter) === String(warehouse.id) ? 'active' : ''} onClick={() => setLocationWarehouseFilter(warehouse.id)}>
                {depotLabel} ({warehouseProductCount(warehouse.id)})
              </button>
            )
          })}
        </div>

        <div className="admin-stock-table-scroll">
          <table className="admin-stock-table">
            <thead>
              <tr>
                <th>Pièce &amp; Marque</th>
                <th>Emplacement &amp; Dépôt</th>
                <th>Stock</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleLocationProducts.length === 0 ? (
                <tr>
                  <td className="admin-stock-empty-row" colSpan={4}>Aucun produit en stock pour ce dépôt.</td>
                </tr>
              ) : (
                visibleLocationProducts.map((row) => {
                  const warehouse = row.warehouse
                  const location = row.location
                  const depotLabel = warehouse?.code === 'CAS' ? 'Casa' : warehouse?.code === 'MEK' ? 'Meknès' : warehouse?.name

                  return (
                    <tr key={row.id ?? `${row.product?.id}-${warehouse?.id}`}>
                      <td>
                        <strong>{row.product?.name || '—'}</strong>
                        <small>{[row.product?.brand, row.product?.reference].filter(Boolean).join(' · ') || '—'}</small>
                      </td>
                      <td>
                        <span>{[row.product?.brand, location?.code || location?.name || 'Emplacement non assigné', depotLabel].filter(Boolean).join(' · ')}</span>
                        <small>{warehouse?.name || 'Dépôt non renseigné'}{location?.name ? ` - ${location.name}` : ''}</small>
                      </td>
                      <td>
                        <strong>{formatNumber(row.quantity ?? 0)} pcs</strong>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="admin-stock-action-btn"
                          onClick={() => openLocationAdjustmentModal(row)}
                        >
                          Ajuster
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {visibleLocations.length > 0 && (
          <div className="admin-stock-locations-list">
            {visibleLocations.map((location) => (
              <article key={location.id} className="admin-stock-location-card">
                <div className="admin-stock-location-main">
                  <strong>{location.name || location.code || 'Casier'}</strong>
                  <span>{location.warehouse?.name || warehouses.find((warehouse) => warehouse.id === location.warehouse_id)?.name || 'Dépôt'}{location.description ? ` • ${location.description}` : ''}</span>
                </div>
                <div className="admin-stock-location-meta">
                  <span className={`admin-stock-status ${location.is_active === false ? 'inactive' : 'active'}`}>{location.is_active === false ? 'Inactif' : 'Actif'}</span>
                  <small>{location.code || '—'}</small>
                </div>
                <div className="admin-stock-location-actions">
                  <button type="button" aria-label={`Modifier ${location.name || location.code || 'le casier'}`} onClick={() => openLocationModal(location)}><Pencil size={13} /></button>
                  <button type="button" className="danger" aria-label={`Supprimer ${location.name || location.code || 'le casier'}`} onClick={() => openDeleteModal('location', location)}><Trash2 size={13} /></button>
                </div>
              </article>
            ))}
          </div>
        )}

        <button type="button" className="admin-stock-manage-link" onClick={() => openWarehouseModal()}>
          Gérer les zones de stockage
        </button>
      </section>

      {modalType === 'location-adjustment' && modal?.target && (
        <LocationStockAdjustmentModal
          key={modal.target.balanceId ?? `${modal.target.productId}-${modal.target.warehouseId}-${modal.target.locationId ?? 'none'}`}
          target={modal.target}
          onClose={closeModal}
          onSuccess={(message) => {
            notify('success', message)
            closeModal()
            refreshAll()
          }}
        />
      )}

      {report && (
        <Modal
          title="Rapport d’audit des stocks"
          subtitle="Aperçu imprimable : utilisez Ctrl+P ou le bouton ci-dessous pour enregistrer en PDF."
          onClose={() => setReport(null)}
          busy={reportLoading}
          wide
        >
          <div className="stock-print-report">
            <header className="stock-report-head">
              <h2>Laalej Agricole</h2>
              <p>Rapport d’audit — Gestion des Stocks &amp; Entrepôts</p>
              <span>Généré le {formatDate(report.generatedAt, true)}</span>
            </header>

            <section className="stock-report-block">
              <h3>Indicateurs consolidés</h3>
              <div className="stock-report-stats">
                <div><span>Valeur Achat Totale (PUMP)</span><strong>{formatMoney(report.overview?.stats?.purchase_value)}</strong></div>
                <div><span>Valeur Marchande</span><strong>{formatMoney(report.overview?.stats?.sale_value)}</strong></div>
                <div><span>Valeur Marchande Valorisée</span><strong>{formatMoney(report.overview?.stats?.valued_sale_value)}</strong></div>
                <div><span>Unités valorisées / non valorisées</span><strong>{formatNumber(report.overview?.stats?.valued_units)} / {formatNumber(report.overview?.stats?.unvalued_units)}</strong></div>
                <div><span>Références</span><strong>{formatNumber(report.overview?.stats?.references_count)}</strong></div>
                <div><span>Unités</span><strong>{formatNumber(report.overview?.stats?.total_units)}</strong></div>
                <div><span>Alertes</span><strong>{formatNumber(report.overview?.stats?.low_stock_count)}</strong></div>
                <div><span>Ruptures</span><strong>{formatNumber(report.overview?.stats?.out_of_stock_count)}</strong></div>
                <div><span>Mouvements du mois</span><strong>{formatNumber(report.overview?.stats?.movements_this_month)}</strong></div>
                <div><span>Entrepôts / casiers</span><strong>{formatNumber(report.overview?.stats?.warehouse_count)} / {formatNumber(report.overview?.stats?.location_count)}</strong></div>
              </div>
            </section>

            <section className="stock-report-block">
              <h3>Valeurs par entrepôt</h3>
              <table>
                <thead>
                  <tr><th>Entrepôt</th><th>Code</th><th>Unités</th><th>Achat</th><th>Vente</th></tr>
                </thead>
                <tbody>
                  {(report.overview?.warehouses || []).map((warehouse, index) => {
                    const card = normalizeWarehouseCard(warehouse)

                    return (
                      <tr key={card.id ?? index}>
                        <td>{card.name}</td>
                        <td>{card.code}</td>
                        <td>{formatNumber(card.quantity)}</td>
                        <td>{card.purchaseValue === null ? '—' : formatMoney(card.purchaseValue)}</td>
                        <td>{card.saleValue === null ? '—' : formatMoney(card.saleValue)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>

            <section className="stock-report-block">
              <h3>Derniers mouvements (100 maximum)</h3>
              <table>
                <thead>
                  <tr><th>Date</th><th>Type</th><th>Produit</th><th>Trajet</th><th>Qté</th><th>Document</th></tr>
                </thead>
                <tbody>
                  {report.movements.map((movement) => (
                    <tr key={movement.id}>
                      <td>{formatDate(movement.occurredAt, true)}</td>
                      <td>{MOVEMENT_LABELS[movement.movementType] || movement.movementType}</td>
                      <td>{movement.productName}</td>
                      <td>{movement.source} → {movement.destination}</td>
                      <td>{formatNumber(movement.quantity)}</td>
                      <td>{movement.documentNumber}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <footer className="stock-report-footer">
              <span>Document généré depuis l’administration Laalej Agricole.</span>
              <span>Cachet / signature : ______________________</span>
            </footer>
          </div>

          <div className="admin-stock-modal-actions stock-print-actions">
            <button type="button" className="secondary" onClick={() => setReport(null)}>Fermer</button>
            <button type="button" onClick={() => window.print()}>
              <Printer size={15} /> Imprimer / enregistrer en PDF
            </button>
          </div>
        </Modal>
      )}
    </main>
  )
}

export default AdminStock


