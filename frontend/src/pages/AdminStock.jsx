import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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

import api from '../services/api'
import './AdminStock.css'

const PAGE_SIZE = 12
const JOURNAL_PAGE_SIZE = 10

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
      const response = await api.get('/admin/stock/overview')

      setOverviewError('')
      setOverview(response.data?.data ?? null)
    } catch (error) {
      setOverviewError(describeApiError(error))
    } finally {
      setOverviewLoading(false)
    }
  }, [])

  const fetchCatalogs = useCallback(async () => {
    const results = await Promise.allSettled([
      api.get('/admin/stock/warehouses'),
      api.get('/admin/stock/locations'),
      api.get('/admin/stock/suppliers'),
      api.get('/admin/stock/products', { params: { per_page: 100 } }),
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
      setModalError('Aucun écart constaté entre le solde enregistré et le comptage.')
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
      label: 'Valeur Marchande',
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
        <div>
          <span className="admin-stock-eyebrow">LOGISTIQUE &amp; STOCK</span>
          <h1>Gestion Avancée de Stock &amp; Entrepôts</h1>
          <p>
            Pilotage des dépôts, casiers et mouvements réels de Laalej Agricole.
          </p>
        </div>

        <div className="admin-stock-header-actions">
          <button type="button" className="ghost" onClick={exportStock}>
            <FileSpreadsheet size={15} /> Exporter
          </button>
          <button type="button" className="primary" onClick={openProductModal}>
            <Plus size={15} /> Nouveau produit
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

      {overviewError && (
        <div className="admin-stock-banner" role="alert">
          <AlertTriangle size={16} />
          <span>{overviewError}</span>
          <button
            type="button"
            onClick={() => {
              setOverviewLoading(true)
              fetchOverview()
            }}
          >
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

      <section className="admin-stock-section admin-stock-overview-section" aria-labelledby="stock-overview-title">
        <header className="admin-stock-section-heading">
          <div>
            <span className="admin-stock-section-index">01 / Vue consolidée</span>
            <h2 id="stock-overview-title">Gestion des Stocks &amp; Entrepôts</h2>
            <p>Soldes, valorisations et mouvements issus de la base réelle.</p>
          </div>
        </header>

        <div className="admin-stock-kpis" aria-label="Indicateurs des stocks">
        {kpis.map(({ label, value, meta, icon: Icon, tone }) => (
          <article key={label} className={`admin-stock-kpi tone-${tone}`}>
            <div className="admin-stock-kpi-icon"><Icon size={19} /></div>
            <div>
              <span>{label}</span>
              <strong>{overviewLoading && !overview ? '—' : value}</strong>
              <small>{meta}</small>
            </div>
          </article>
        ))}
        </div>
      </section>

      <details className="admin-stock-advanced">
        <summary>Analyses avancées</summary>

        <section className="admin-stock-panel admin-stock-chart-panel">
        <header className="admin-stock-panel-header">
          <div>
            <h2>Flux d’entrées / sorties (30 derniers jours)</h2>
            <p>Quantités réelles issues du journal des mouvements de stock.</p>
          </div>
          <div className="admin-stock-legend">
            <span><i className="legend-in" /> Entrées</span>
            <span><i className="legend-out" /> Sorties</span>
          </div>
        </header>

        {overviewLoading && !overview ? (
          <div className="admin-stock-state">Chargement du graphique...</div>
        ) : overviewError && !overview ? (
          <div className="admin-stock-state error" role="alert">{overviewError}</div>
        ) : chartRows.length === 0 ? (
          <div className="admin-stock-state">Aucun flux enregistré sur la période.</div>
        ) : (
          <div className="admin-stock-chart">
            <div className="admin-stock-chart-axis">
              <span>{formatNumber(chartMax)}</span>
              <span>{formatNumber(chartMax / 2)}</span>
              <span>0</span>
            </div>
            <div className="admin-stock-chart-bars">
              {chartRows.map((row, index) => (
                <div className="admin-stock-chart-group" key={row.date}>
                  <div className="admin-stock-chart-pair">
                    <span
                      className="admin-stock-bar in"
                      style={{ height: `${Math.max((row.inQuantity / chartMax) * 100, row.inQuantity ? 3 : 1)}%` }}
                      title={`${formatDate(row.date)} · Entrées : ${formatNumber(row.inQuantity)}`}
                    />
                    <span
                      className="admin-stock-bar out"
                      style={{ height: `${Math.max((row.outQuantity / chartMax) * 100, row.outQuantity ? 3 : 1)}%` }}
                      title={`${formatDate(row.date)} · Sorties : ${formatNumber(row.outQuantity)}`}
                    />
                  </div>
                  {index % 5 === 0 && (
                    <small>{new Date(`${row.date}T00:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</small>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="admin-stock-two-grid">
        <article className="admin-stock-panel">
          <header className="admin-stock-panel-header">
            <div>
              <h2>Répartition par entrepôt</h2>
              <p>Quantités et valorisations consolidées par dépôt.</p>
            </div>
          </header>

          {warehouseCards.length === 0 ? (
            <div className="admin-stock-state">Aucun entrepôt enregistré.</div>
          ) : (
            <div className="admin-stock-warehouse-cards">
              {warehouseCards.map((warehouse) => (
                <div className="admin-stock-warehouse-card" key={warehouse.id ?? warehouse.name}>
                  <div className="admin-stock-warehouse-icon"><Warehouse size={17} /></div>
                  <div className="admin-stock-warehouse-info">
                    <strong>{warehouse.name}</strong>
                    <span>
                      {warehouse.code !== '—' ? `${warehouse.code} · ` : ''}
                      {warehouse.city !== '—' ? warehouse.city : 'Ville non renseignée'}
                    </span>
                  </div>
                  <div className="admin-stock-warehouse-values">
                    <strong>{formatNumber(warehouse.quantity)} unités</strong>
                    <span>
                      {warehouse.purchaseValue === null
                        ? 'PUMP non renseigné'
                        : `Achats ${formatMoney(warehouse.purchaseValue)}`}
                    </span>
                    {warehouse.saleValue !== null && (
                      <span>Vente {formatMoney(warehouse.saleValue)}</span>
                    )}
                    {warehouse.locationCount !== null && (
                      <span>{formatNumber(warehouse.locationCount)} casier(s)</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="admin-stock-panel">
          <header className="admin-stock-panel-header">
            <div>
              <h2>Répartition par marque</h2>
              <p>Références et valorisation des stocks par marque.</p>
            </div>
          </header>

          {brandCards.length === 0 ? (
            <div className="admin-stock-state">Aucune marque renseignée.</div>
          ) : (
            <div className="admin-stock-table-wrap compact">
              <table>
                <thead>
                  <tr>
                    <th>Marque</th>
                    <th>Références</th>
                    <th>Unités</th>
                    <th>Valeur achat</th>
                    <th>Valeur vente</th>
                  </tr>
                </thead>
                <tbody>
                  {brandCards.map((brand, index) => (
                    <tr key={`${brand.brand}-${index}`}>
                      <td><strong>{brand.brand}</strong></td>
                      <td>{brand.productsCount === null ? '—' : formatNumber(brand.productsCount)}</td>
                      <td>{brand.quantity === null ? '—' : formatNumber(brand.quantity)}</td>
                      <td>{brand.purchaseValue === null ? '—' : formatMoney(brand.purchaseValue)}</td>
                      <td>{brand.saleValue === null ? '—' : formatMoney(brand.saleValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>

      <section className="admin-stock-two-grid">
        <article className="admin-stock-panel">
          <header className="admin-stock-panel-header">
            <div>
              <h2>Alertes stock</h2>
              <p>Produits à surveiller, classés par stock croissant.</p>
            </div>
            <button type="button" onClick={() => openAdjustmentModal()}>
              <ClipboardCheck size={14} /> Nouvel ajustement
            </button>
          </header>

          {overviewLoading && !overview ? (
            <div className="admin-stock-state">Chargement des alertes...</div>
          ) : lowStockRows.length === 0 ? (
            <div className="admin-stock-state success">
              <CheckCircle2 size={20} />
              <strong>Aucune alerte stock</strong>
              <span>Les niveaux de stock sont suffisants.</span>
            </div>
          ) : (
            <ul className="admin-stock-alert-list">
              {lowStockRows.map((product) => (
                <li key={product.id}>
                  <div className={`admin-stock-alert-icon ${Number(product.stock) <= 0 ? 'critical' : 'warning'}`}>
                    <AlertTriangle size={15} />
                  </div>
                  <div className="admin-stock-alert-info">
                    <strong>{product.name}</strong>
                    <span>
                      {product.reference || 'Sans référence'}
                      {product.brand ? ` · ${product.brand}` : ''}
                    </span>
                  </div>
                  <span className="admin-stock-stock-badge">
                    {formatNumber(product.stock)} en stock
                  </span>
                  <button type="button" onClick={() => openAdjustmentModal({
                    productId: product.id,
                    quantity: Number(product.stock),
                    warehouseId: warehouses[0]?.id || '',
                  })}>
                    Ajuster
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="admin-stock-panel">
          <header className="admin-stock-panel-header">
            <div>
              <h2>Derniers mouvements</h2>
              <p>Cinq dernières opérations enregistrées.</p>
            </div>
            <button type="button" onClick={() => setJournalTab('movements')}>
              Voir le journal
            </button>
          </header>

          {overviewLoading && !overview ? (
            <div className="admin-stock-state">Chargement des mouvements...</div>
          ) : recentMovements.length === 0 ? (
            <div className="admin-stock-state">Aucun mouvement enregistré.</div>
          ) : (
            <ul className="admin-stock-movement-list">
              {recentMovements.map((movement) => (
                <li key={movement.id}>
                  <span className={`admin-stock-movement-arrow ${movement.tone}`}>
                    {movement.tone === 'in' ? (
                      <ArrowUpRight size={15} />
                    ) : movement.tone === 'out' ? (
                      <ArrowDownRight size={15} />
                    ) : (
                      <ArrowLeftRight size={15} />
                    )}
                  </span>
                  <div>
                    <strong>{movement.productName}</strong>
                    <span>
                      {MOVEMENT_LABELS[movement.movementType] || movement.movementType} ·{' '}
                      {formatDate(movement.occurredAt, true)}
                    </span>
                  </div>
                  <span className="admin-stock-movement-qty">
                    {movement.tone === 'out' ? '-' : movement.tone === 'in' ? '+' : ''}
                    {formatNumber(movement.quantity)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
      </details>

      <section className="admin-stock-section admin-stock-locations-section" aria-labelledby="stock-locations-title">
        <header className="admin-stock-section-heading">
          <div>
            <span className="admin-stock-section-index">03 / Implantation</span>
            <h2 id="stock-locations-title">Emplacements &amp; Casiers Entrepôts</h2>
            <p>Dépôts actifs, casiers rattachés et filtre rapide par site.</p>
          </div>
          <div className="admin-stock-section-actions">
            <button type="button" onClick={() => openWarehouseModal()}>
              <Plus size={14} /> Nouvel entrepôt
            </button>
            <button type="button" onClick={() => openLocationModal()}>
              <Plus size={14} /> Nouveau casier
            </button>
          </div>
        </header>

        <div className="admin-stock-two-grid">
        <article className="admin-stock-panel">
          <header className="admin-stock-panel-header">
            <div>
              <h3>Entrepôts</h3>
              <p>Dépôts actifs et nombre de casiers rattachés.</p>
            </div>
          </header>

          <div className="admin-stock-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Entrepôt</th>
                  <th>Code</th>
                  <th>Ville</th>
                  <th>Casiers</th>
                  <th>Statut</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {warehouses.length === 0 ? (
                  <tr><td colSpan="6" className="admin-stock-empty-row">Aucun entrepôt enregistré.</td></tr>
                ) : (
                  warehouses.map((warehouse) => (
                    <tr key={warehouse.id}>
                      <td><strong>{warehouse.name}</strong></td>
                      <td>{warehouse.code || '—'}</td>
                      <td>{warehouse.city || '—'}</td>
                      <td>{formatNumber(warehouse.locations_count ?? warehouse.location_count ?? 0)}</td>
                      <td>
                        <span className={`admin-stock-status ${warehouse.is_active === false ? 'inactive' : 'active'}`}>
                          {warehouse.is_active === false ? 'Inactif' : 'Actif'}
                        </span>
                      </td>
                      <td>
                        <div className="admin-stock-row-actions">
                          <button type="button" aria-label={`Modifier ${warehouse.name}`} onClick={() => openWarehouseModal(warehouse)}>
                            <Pencil size={13} />
                          </button>
                          <button type="button" className="danger" aria-label={`Supprimer ${warehouse.name}`} onClick={() => openDeleteModal('warehouse', warehouse)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="admin-stock-panel">
          <header className="admin-stock-panel-header">
            <div>
              <h3>Casiers par dépôt</h3>
              <p>Traçabilité des positions de stock dans chaque dépôt.</p>
            </div>
          </header>

          <div className="admin-stock-depot-tabs" role="group" aria-label="Filtrer les casiers par dépôt">
            <button
              type="button"
              className={locationWarehouseFilter === '' ? 'active' : ''}
              onClick={() => setLocationWarehouseFilter('')}
            >
              Tous
            </button>
            {warehouses.map((warehouse) => (
              <button
                type="button"
                key={warehouse.id}
                className={String(locationWarehouseFilter) === String(warehouse.id) ? 'active' : ''}
                onClick={() => setLocationWarehouseFilter(warehouse.id)}
              >
                {warehouse.code === 'CAS'
                  ? 'Casa'
                  : warehouse.code === 'MEK'
                    ? 'Meknès'
                    : warehouse.name}
              </button>
            ))}
          </div>

          <div className="admin-stock-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Casier</th>
                  <th>Code</th>
                  <th>Entrepôt</th>
                  <th>Statut</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleLocations.length === 0 ? (
                  <tr><td colSpan="5" className="admin-stock-empty-row">Aucun casier enregistré.</td></tr>
                ) : (
                  visibleLocations.map((location) => (
                    <tr key={location.id}>
                      <td>
                        <strong>{location.name}</strong>
                        {location.description && <small>{location.description}</small>}
                      </td>
                      <td>{location.code || '—'}</td>
                      <td>{location.warehouse?.name || warehouses.find((warehouse) => warehouse.id === location.warehouse_id)?.name || '—'}</td>
                      <td>
                        <span className={`admin-stock-status ${location.is_active === false ? 'inactive' : 'active'}`}>
                          {location.is_active === false ? 'Inactif' : 'Actif'}
                        </span>
                      </td>
                      <td>
                        <div className="admin-stock-row-actions">
                          <button type="button" aria-label={`Modifier ${location.name}`} onClick={() => openLocationModal(location)}>
                            <Pencil size={13} />
                          </button>
                          <button type="button" className="danger" aria-label={`Supprimer ${location.name}`} onClick={() => openDeleteModal('location', location)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>
        </div>
      </section>

      <section className="admin-stock-section admin-stock-panel admin-stock-products-section" aria-labelledby="stock-products-title">
        <header className="admin-stock-panel-header">
          <div>
            <span className="admin-stock-section-index">04 / Références</span>
            <h2 id="stock-products-title">Tableau des produits</h2>
            <p>Soldes par produit, entrepôt et emplacement, issus de la base réelle.</p>
          </div>
          <button type="button" onClick={() => fetchProducts(productFilters, productPage)}>
            <RefreshCw size={14} /> Actualiser
          </button>
        </header>

        <div className="admin-stock-filters">
          <label className="admin-stock-search">
            <Search size={15} />
            <input
              value={productFilters.search}
              onChange={(event) => changeProductFilter('search', event.target.value)}
              placeholder="Produit, référence ou marque..."
            />
          </label>
          <select
            value={productFilters.brand}
            onChange={(event) => changeProductFilter('brand', event.target.value)}
            aria-label="Filtrer par marque"
          >
            <option value="">Toutes les marques</option>
            {brandOptions.map((brand) => (
              <option key={brand} value={brand}>{brand}</option>
            ))}
          </select>
          <select
            value={productFilters.warehouse_id}
            onChange={(event) => changeProductFilter('warehouse_id', event.target.value)}
            aria-label="Filtrer par entrepôt"
          >
            <option value="">Tous les entrepôts</option>
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
            ))}
          </select>
          <select
            value={productFilters.status}
            onChange={(event) => changeProductFilter('status', event.target.value)}
            aria-label="Filtrer par statut de stock"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          {(productFilters.search || productFilters.brand || productFilters.warehouse_id || productFilters.status) && (
            <button
              type="button"
              className="admin-stock-reset"
              onClick={() => {
                setProductsLoading(true)
                setProductPage(1)
                setProductFilters({ search: '', brand: '', warehouse_id: '', status: '' })
              }}
            >
              <X size={13} /> Réinitialiser
            </button>
          )}
        </div>

        {productsError && (
          <div className="admin-stock-banner inline" role="alert">
            <AlertTriangle size={15} /> {productsError}
            <button type="button" onClick={() => fetchProducts(productFilters, productPage)}>Réessayer</button>
          </div>
        )}

        <div className="admin-stock-table-wrap">
          <table className="admin-stock-products-table">
            <thead>
              <tr>
                <th>Produit</th>
                <th>Marque</th>
                <th>Emplacement</th>
                <th>Dépôt</th>
                <th>Quantité</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {productsLoading && products.length === 0 && !productsError ? (
                <tr><td colSpan="6" className="admin-stock-empty-row">Chargement des stocks...</td></tr>
              ) : products.length === 0 && !productsError ? (
                <tr>
                  <td colSpan="6" className="admin-stock-empty-row">
                    {productFilters.search || productFilters.brand || productFilters.warehouse_id || productFilters.status
                      ? 'Aucun produit ne correspond aux filtres.'
                      : 'Aucun solde de stock enregistré.'}
                  </td>
                </tr>
              ) : (
                products.map((row) => {
                  const product = normalizeProductRow(row)

                  return (
                    <tr key={product.id ?? `${product.productId}-${product.warehouseId}`}>
                      <td>
                        <strong>{product.name}</strong>
                        <small>{product.reference}</small>
                        {product.pump !== null && product.pump !== undefined && (
                          <em className="admin-stock-pump">PUMP {formatMoney(product.pump)}</em>
                        )}
                      </td>
                      <td>{product.brand === '—' ? 'Non renseigné' : product.brand}</td>
                      <td>{product.locationName === '—' ? 'Non renseigné' : product.locationName}</td>
                      <td>{product.warehouseName === '—' ? 'Non renseigné' : product.warehouseName}</td>
                      <td>
                        <div className="admin-stock-quantity-cell">
                          <strong>{formatNumber(product.quantity)}</strong>
                          {product.unvaluedQuantity > 0 && (
                            <small>
                              {formatNumber(product.unvaluedQuantity)} non valorisée(s)
                            </small>
                          )}
                          <span className={`admin-stock-status ${product.status}`}>
                            {STATUS_LABELS[product.status] || product.status}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-stock-row-actions">
                          <button
                            type="button"
                            className="primary-action"
                            onClick={() => openAdjustmentModal(product)}
                          >
                            <ClipboardCheck size={13} /> Ajuster
                          </button>
                          <button
                            type="button"
                            className="icon-action"
                            aria-label={`Créer un mouvement pour ${product.name}`}
                            onClick={() => {
                              openMovementModal()
                              setForm((current) => ({
                                ...current,
                                product_id: product.productId,
                                to_warehouse_id: product.warehouseId || current.to_warehouse_id,
                                from_warehouse_id: product.warehouseId || current.from_warehouse_id,
                                to_location_id: product.locationId || '',
                                from_location_id: product.locationId || '',
                              }))
                            }}
                          >
                            <ArrowLeftRight size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          pagination={productsPagination}
          loading={productsLoading}
          onChange={(page) => {
            setProductsLoading(true)
            setProductPage(page)
          }}
        />
      </section>

      <section className="admin-stock-section admin-stock-panel admin-stock-journal-section" aria-labelledby="stock-journal-title">
        <header className="admin-stock-panel-header">
          <div>
            <span className="admin-stock-section-index">02 / Traçabilité</span>
            <h2 id="stock-journal-title">Journal des Mouvements</h2>
            <p>Historique serveur des mouvements, réceptions et ajustements.</p>
          </div>
          <div className="admin-stock-section-actions">
            <button type="button" onClick={openReceptionModal}>
              <Truck size={14} /> Réception fournisseur
            </button>
            <button type="button" onClick={openMovementModal}>
              <ArrowLeftRight size={14} /> Nouveau mouvement
            </button>
            <button type="button" onClick={openReport} disabled={reportLoading}>
              <FileText size={14} />
              {reportLoading ? 'Génération...' : 'Rapport PDF'}
            </button>
          </div>
        </header>

        <div className="admin-stock-tabs admin-stock-journal-tabs">
          <button
            type="button"
            className={journalTab === 'movements' ? 'active' : ''}
            onClick={() => {
              if (journalTab !== 'movements') setJournalLoading(true)
              setJournalTab('movements')
            }}
          >
            Mouvements
          </button>
          <button
            type="button"
            className={journalTab === 'receptions' ? 'active' : ''}
            onClick={() => {
              if (journalTab !== 'receptions') setJournalLoading(true)
              setJournalTab('receptions')
            }}
          >
            Réceptions
          </button>
          <button
            type="button"
            className={journalTab === 'adjustments' ? 'active' : ''}
            onClick={() => {
              if (journalTab !== 'adjustments') setJournalLoading(true)
              setJournalTab('adjustments')
            }}
          >
            Ajustements
          </button>
        </div>

        {journalError && (
          <div className="admin-stock-banner inline" role="alert">
            <AlertTriangle size={15} /> {journalError}
          </div>
        )}

        {journalTab === 'movements' && (
          <>
            <div className="admin-stock-filters">
              <label className="admin-stock-search">
                <Search size={15} />
                <input
                  value={movementFilters.search}
                  onChange={(event) => changeMovementFilter('search', event.target.value)}
                  placeholder="Produit, référence ou document..."
                />
              </label>
              <select
                value={movementFilters.movement_type}
                onChange={(event) => changeMovementFilter('movement_type', event.target.value)}
                aria-label="Filtrer par type de mouvement"
              >
                {MOVEMENT_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <select
                value={movementFilters.warehouse_id}
                onChange={(event) => changeMovementFilter('warehouse_id', event.target.value)}
                aria-label="Filtrer les mouvements par entrepôt"
              >
                <option value="">Tous les entrepôts</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                ))}
              </select>
              <select
                value={movementFilters.product_id}
                onChange={(event) => changeMovementFilter('product_id', event.target.value)}
                aria-label="Filtrer par produit"
              >
                <option value="">Tous les produits</option>
                {productSelectOptions.map((product) => (
                  <option key={product.productId} value={product.productId}>
                    {product.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={movementFilters.date_from}
                onChange={(event) => changeMovementFilter('date_from', event.target.value)}
                aria-label="Date de début"
              />
              <input
                type="date"
                value={movementFilters.date_to}
                onChange={(event) => changeMovementFilter('date_to', event.target.value)}
                aria-label="Date de fin"
              />
              {Object.values(movementFilters).some(Boolean) && (
                <button
                  type="button"
                  className="admin-stock-reset"
                  onClick={() => {
                    setMovementsLoading(true)
                    setMovementPage(1)
                    setMovementFilters({
                      search: '',
                      movement_type: '',
                      warehouse_id: '',
                      product_id: '',
                      date_from: '',
                      date_to: '',
                    })
                  }}
                >
                  <X size={13} /> Réinitialiser
                </button>
              )}
            </div>

            <div className="admin-stock-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Produit</th>
                    <th>Trajet</th>
                    <th>Qté</th>
                    <th>Avant / Après</th>
                    <th>Document</th>
                    <th>Utilisateur</th>
                  </tr>
                </thead>
                <tbody>
                  {movementsLoading && movements.length === 0 && !movementsError ? (
                    <tr><td colSpan="8" className="admin-stock-empty-row">Chargement des mouvements...</td></tr>
                  ) : movements.length === 0 && !movementsError ? (
                    <tr><td colSpan="8" className="admin-stock-empty-row">Aucun mouvement enregistré.</td></tr>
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
                          <small>
                            {movement.fromLocationName !== '—' ? movement.fromLocationName : '—'}
                            {movement.toLocationName !== '—' ? ` → ${movement.toLocationName}` : ''}
                          </small>
                        </td>
                        <td><strong>{formatNumber(movement.quantity)}</strong></td>
                        <td>
                          {movement.quantityBefore === null && movement.quantityAfter === null
                            ? '—'
                            : `${movement.quantityBefore === null ? '—' : formatNumber(movement.quantityBefore)} / ${movement.quantityAfter === null ? '—' : formatNumber(movement.quantityAfter)}`}
                        </td>
                        <td>{movement.documentNumber}</td>
                        <td>{movement.userName}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              pagination={movementsPagination}
              loading={movementsLoading}
              onChange={(page) => {
                setMovementsLoading(true)
                setMovementPage(page)
              }}
            />
          </>
        )}

        {journalTab === 'receptions' && (
          <>
            <div className="admin-stock-table-wrap">
              <table>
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
                    <tr><td colSpan="6" className="admin-stock-empty-row">Aucune réception enregistrée.</td></tr>
                  ) : (
                    receptions.map((reception) => (
                      <tr key={reception.id}>
                        <td>
                          <strong>{reception.reference_number || reception.document_number || `REC-${reception.id}`}</strong>
                          {(reception.supplier_invoice_number || reception.document_number) && (
                            <small>BL {reception.supplier_invoice_number || reception.document_number}</small>
                          )}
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
            </div>

            <Pagination
              pagination={receptionsPagination}
              loading={journalLoading}
              onChange={(page) => {
                setJournalLoading(true)
                setReceptionPage(page)
              }}
            />
          </>
        )}

        {journalTab === 'adjustments' && (
          <>
            <div className="admin-stock-table-wrap">
              <table>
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
                    <tr><td colSpan="6" className="admin-stock-empty-row">Aucun ajustement enregistré.</td></tr>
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
                            {adjustment.direction === 'out' ? '-' : '+'}
                            {formatNumber(adjustment.quantity ?? adjustment.delta ?? 0)}
                          </span>
                        </td>
                        <td>{adjustment.reason || '—'}</td>
                        <td>{adjustment.user?.name || adjustment.user_name || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              pagination={adjustmentsPagination}
              loading={journalLoading}
              onChange={(page) => {
                setJournalLoading(true)
                setAdjustmentPage(page)
              }}
            />
          </>
        )}
      </section>

      {modalType === 'product' && (
        <Modal
          title="Nouveau produit"
          subtitle="Créez une référence et saisissez son stock initial réel."
          onClose={closeModal}
          busy={modalBusy}
        >
          <div className="admin-stock-form-grid">
            <label>
              Nom *
              <input value={form.name || ''} onChange={(event) => updateForm('name', event.target.value)} placeholder="Ex. : Pneu agricole 420/85R28" />
            </label>
            <label>
              Référence
              <input value={form.reference || ''} onChange={(event) => updateForm('reference', event.target.value)} placeholder="Ex. : PNEU-001" />
            </label>
            <label>
              Marque
              <input value={form.brand || ''} onChange={(event) => updateForm('brand', event.target.value)} placeholder="Ex. : Michelin" />
            </label>
            <label>
              Prix de vente (DH) *
              <input type="number" min="0" step="0.01" value={form.price} onChange={(event) => updateForm('price', event.target.value)} />
            </label>
            <label>
              Stock initial (unités)
              <input type="number" min="0" step="1" value={form.stock} onChange={(event) => updateForm('stock', event.target.value)} />
            </label>
            <label className="admin-stock-field-check">
              <input
                type="checkbox"
                checked={Boolean(form.is_active)}
                onChange={(event) => updateForm('is_active', event.target.checked)}
              />
              Produit actif
            </label>
          </div>

          {modalError && <div className="admin-stock-form-error" role="alert">{modalError}</div>}

          <div className="admin-stock-modal-actions">
            <button type="button" className="secondary" onClick={closeModal} disabled={modalBusy}>Annuler</button>
            <button type="button" onClick={submitProduct} disabled={modalBusy}>
              <Package size={15} />
              {modalBusy ? 'Création...' : 'Créer le produit'}
            </button>
          </div>
        </Modal>
      )}

      {modalType === 'warehouse' && (
        <Modal
          title={form.id ? 'Modifier l’entrepôt' : 'Nouvel entrepôt'}
          subtitle="Les dépôts servent de référence aux réceptions, transferts et soldes."
          onClose={closeModal}
          busy={modalBusy}
        >
          <div className="admin-stock-form-grid">
            <label>
              Nom *
              <input value={form.name || ''} onChange={(event) => updateForm('name', event.target.value)} placeholder="Ex. : Casablanca" />
            </label>
            <label>
              Code *
              <input value={form.code || ''} onChange={(event) => updateForm('code', event.target.value)} placeholder="Ex. : CAS" />
            </label>
            <label>
              Ville
              <input value={form.city || ''} onChange={(event) => updateForm('city', event.target.value)} placeholder="Ex. : Casablanca" />
            </label>
            <label>
              Adresse
              <input value={form.address || ''} onChange={(event) => updateForm('address', event.target.value)} placeholder="Adresse du dépôt" />
            </label>
            <label className="admin-stock-field-check">
              <input
                type="checkbox"
                checked={Boolean(form.is_active)}
                onChange={(event) => updateForm('is_active', event.target.checked)}
              />
              Entrepôt actif
            </label>
          </div>

          {modalError && <div className="admin-stock-form-error" role="alert">{modalError}</div>}

          <div className="admin-stock-modal-actions">
            <button type="button" className="secondary" onClick={closeModal} disabled={modalBusy}>Annuler</button>
            <button type="button" onClick={submitWarehouse} disabled={modalBusy}>
              {modalBusy ? 'Enregistrement...' : form.id ? 'Enregistrer' : 'Créer l’entrepôt'}
            </button>
          </div>
        </Modal>
      )}

      {modalType === 'location' && (
        <Modal
          title={form.id ? 'Modifier le casier' : 'Nouveau casier'}
          subtitle="Rattachez un emplacement précis à un entrepôt pour tracer chaque solde."
          onClose={closeModal}
          busy={modalBusy}
        >
          <div className="admin-stock-form-grid">
            <label>
              Entrepôt *
              <select value={form.warehouse_id || ''} onChange={(event) => updateForm('warehouse_id', event.target.value)}>
                <option value="">— Choisir un entrepôt —</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                ))}
              </select>
            </label>
            <label>
              Nom du casier *
              <input value={form.name || ''} onChange={(event) => updateForm('name', event.target.value)} placeholder="Ex. : Rayon A" />
            </label>
            <label>
              Code
              <input value={form.code || ''} onChange={(event) => updateForm('code', event.target.value)} placeholder="Ex. : CAS-A" />
            </label>
            <label>
              Description
              <input value={form.description || ''} onChange={(event) => updateForm('description', event.target.value)} placeholder="Précision facultative" />
            </label>
            <label className="admin-stock-field-check">
              <input
                type="checkbox"
                checked={Boolean(form.is_active)}
                onChange={(event) => updateForm('is_active', event.target.checked)}
              />
              Casier actif
            </label>
          </div>

          {modalError && <div className="admin-stock-form-error" role="alert">{modalError}</div>}

          <div className="admin-stock-modal-actions">
            <button type="button" className="secondary" onClick={closeModal} disabled={modalBusy}>Annuler</button>
            <button type="button" onClick={submitLocation} disabled={modalBusy}>
              {modalBusy ? 'Enregistrement...' : form.id ? 'Enregistrer' : 'Créer le casier'}
            </button>
          </div>
        </Modal>
      )}

      {modalType === 'delete' && (
        <Modal
          title={modal.resource === 'warehouse' ? 'Supprimer l’entrepôt' : 'Supprimer le casier'}
          subtitle="Cette action est irréversible et refusée par l’API si des stocks ou mouvements sont rattachés."
          onClose={closeModal}
          busy={modalBusy}
        >
          <div className="admin-stock-delete-target">
            <AlertTriangle size={20} />
            <div>
              <strong>{modal.item?.name}</strong>
              <span>L’API vérifiera les dépendances avant suppression.</span>
            </div>
          </div>

          {modalError && <div className="admin-stock-form-error" role="alert">{modalError}</div>}

          <div className="admin-stock-modal-actions">
            <button type="button" className="secondary" onClick={closeModal} disabled={modalBusy}>Annuler</button>
            <button type="button" className="danger-button" onClick={submitDelete} disabled={modalBusy}>
              {modalBusy ? 'Suppression...' : 'Confirmer la suppression'}
            </button>
          </div>
        </Modal>
      )}

      {modalType === 'reception' && (
        <Modal
          title="Réception fournisseur"
          subtitle="Enregistrez un bon de livraison et ses lignes de produits au coût d’achat réel."
          onClose={closeModal}
          busy={modalBusy}
          wide
        >
          <div className="admin-stock-form-grid">
            <label>
              Fournisseur *
              <select value={form.supplier_id || ''} onChange={(event) => updateForm('supplier_id', event.target.value)}>
                <option value="">— Choisir un fournisseur —</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                ))}
              </select>
            </label>
            <label>
              Entrepôt *
              <select value={form.warehouse_id || ''} onChange={(event) => {
                updateForm('warehouse_id', event.target.value)
                updateForm('location_id', '')
              }}>
                <option value="">— Choisir un entrepôt —</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                ))}
              </select>
            </label>
            <label>
              Casier (facultatif)
              <select value={form.location_id || ''} onChange={(event) => updateForm('location_id', event.target.value)}>
                <option value="">— Sans emplacement précis —</option>
                {locations
                  .filter((location) => !form.warehouse_id || String(location.warehouse_id) === String(form.warehouse_id))
                  .map((location) => (
                    <option key={location.id} value={location.id}>{location.name}</option>
                  ))}
              </select>
            </label>
            <label>
              N° de bon de livraison
              <input value={form.document_number || ''} onChange={(event) => updateForm('document_number', event.target.value)} placeholder="Ex. : BL-2026-014" />
            </label>
            <label>
              Date de réception
              <input type="date" value={form.received_at || ''} onChange={(event) => updateForm('received_at', event.target.value)} />
            </label>
            <label>
              Notes
              <input value={form.notes || ''} onChange={(event) => updateForm('notes', event.target.value)} placeholder="Observation facultative" />
            </label>
          </div>

          <div className="admin-stock-items-head">
            <h3>Lignes de réception</h3>
            <button type="button" onClick={() => setForm((current) => ({
              ...current,
              items: [...(current.items || []), { product_id: '', quantity: 1, unit_cost: '' }],
            }))}>
              <Plus size={14} /> Ajouter une ligne
            </button>
          </div>

          <div className="admin-stock-items">
            {(form.items || []).map((line, index) => (
              <div className="admin-stock-item-row" key={index}>
                <select
                  value={line.product_id}
                  onChange={(event) => updateReceptionItem(index, 'product_id', event.target.value)}
                  aria-label={`Produit ligne ${index + 1}`}
                >
                  <option value="">— Choisir un produit —</option>
                  {productSelectOptions.map((product) => (
                    <option key={product.productId} value={product.productId}>
                      {product.name} · {product.reference}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={line.quantity}
                  onChange={(event) => updateReceptionItem(index, 'quantity', event.target.value)}
                  aria-label={`Quantité ligne ${index + 1}`}
                  placeholder="Qté"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.unit_cost}
                  onChange={(event) => updateReceptionItem(index, 'unit_cost', event.target.value)}
                  aria-label={`Coût unitaire ligne ${index + 1}`}
                  placeholder="Coût unitaire"
                />
                <button
                  type="button"
                  className="danger"
                  onClick={() => setForm((current) => ({
                    ...current,
                    items: current.items.filter((_, itemIndex) => itemIndex !== index),
                  }))}
                  disabled={(form.items || []).length === 1}
                  aria-label={`Supprimer la ligne ${index + 1}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          {modalError && <div className="admin-stock-form-error" role="alert">{modalError}</div>}

          <div className="admin-stock-modal-actions">
            <button type="button" className="secondary" onClick={closeModal} disabled={modalBusy}>Annuler</button>
            <button type="button" onClick={submitReception} disabled={modalBusy}>
              <Truck size={15} />
              {modalBusy ? 'Enregistrement...' : 'Valider la réception'}
            </button>
          </div>
        </Modal>
      )}

      {modalType === 'adjustment' && (
        <Modal
          title="Ajustement d’inventaire"
          subtitle="Comparez le comptage physique au solde enregistré avant application."
          onClose={closeModal}
          busy={modalBusy}
        >
          <div className="admin-stock-form-grid">
            <label>
              Produit *
              <select value={form.product_id || ''} onChange={(event) => updateForm('product_id', event.target.value)}>
                <option value="">— Choisir un produit —</option>
                {productSelectOptions.map((product) => (
                  <option key={product.productId} value={product.productId}>
                    {product.name} · {product.reference}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Entrepôt *
              <select value={form.warehouse_id || ''} onChange={(event) => updateForm('warehouse_id', event.target.value)}>
                <option value="">— Choisir un entrepôt —</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                ))}
              </select>
            </label>
            <label>
              Casier
              <select value={form.location_id || ''} onChange={(event) => updateForm('location_id', event.target.value)}>
                <option value="">— Solde sans emplacement —</option>
                {locations
                  .filter((location) => !form.warehouse_id || String(location.warehouse_id) === String(form.warehouse_id))
                  .map((location) => (
                    <option key={location.id} value={location.id}>{location.name}</option>
                  ))}
              </select>
            </label>
            <label>
              Quantité comptée *
              <input
                type="number"
                min="0"
                step="1"
                value={form.counted_quantity}
                onChange={(event) => updateForm('counted_quantity', event.target.value)}
              />
            </label>
            <label>
              Motif *
              <input value={form.reason || ''} onChange={(event) => updateForm('reason', event.target.value)} placeholder="Ex. : Inventaire physique" />
            </label>
            <label>
              Notes
              <input value={form.notes || ''} onChange={(event) => updateForm('notes', event.target.value)} placeholder="Observation facultative" />
            </label>
          </div>

          <div className="admin-stock-adjustment-summary">
            <div>
              <span>Quantité enregistrée</span>
              <strong>{recordedQuantity === null ? '—' : formatNumber(recordedQuantity)}</strong>
            </div>
            <div>
              <span>Quantité comptée</span>
              <strong>{form.counted_quantity === '' ? '—' : formatNumber(form.counted_quantity)}</strong>
            </div>
            <div>
              <span>Écart calculé</span>
              <strong className={
                recordedQuantity === null || form.counted_quantity === ''
                  ? ''
                  : Number(form.counted_quantity) - Number(recordedQuantity) >= 0
                    ? 'positive'
                    : 'negative'
              }>
                {recordedQuantity === null || form.counted_quantity === ''
                  ? '—'
                  : `${Number(form.counted_quantity) - Number(recordedQuantity) >= 0 ? '+' : '-'}${formatNumber(Math.abs(Number(form.counted_quantity) - Number(recordedQuantity)))}`}
              </strong>
            </div>
          </div>

          {modalError && <div className="admin-stock-form-error" role="alert">{modalError}</div>}

          <div className="admin-stock-modal-actions">
            <button type="button" className="secondary" onClick={closeModal} disabled={modalBusy}>Annuler</button>
            <button type="button" onClick={submitAdjustment} disabled={modalBusy}>
              <ClipboardCheck size={15} />
              {modalBusy ? 'Application...' : 'Appliquer l’ajustement'}
            </button>
          </div>
        </Modal>
      )}

      {modalType === 'movement' && (
        <Modal
          title="Nouveau mouvement de stock"
          subtitle="Entrée, sortie atelier ou transfert entre dépôts avec document justificatif."
          onClose={closeModal}
          busy={modalBusy}
        >
          <div className="admin-stock-movement-types">
            {[
              { value: 'entry', label: 'Entrée' },
              { value: 'exit', label: 'Sortie atelier' },
              { value: 'transfer', label: 'Transfert' },
            ].map((option) => (
              <button
                type="button"
                key={option.value}
                className={form.movement_type === option.value ? 'active' : ''}
                onClick={() => updateForm('movement_type', option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="admin-stock-form-grid">
            <label>
              Produit *
              <select value={form.product_id || ''} onChange={(event) => updateForm('product_id', event.target.value)}>
                <option value="">— Choisir un produit —</option>
                {productSelectOptions.map((product) => (
                  <option key={product.productId} value={product.productId}>
                    {product.name} · {product.reference}
                  </option>
                ))}
              </select>
            </label>

            {(form.movement_type === 'exit' || form.movement_type === 'transfer') && (
              <label>
                Entrepôt source *
                <select value={form.from_warehouse_id || ''} onChange={(event) => {
                  updateForm('from_warehouse_id', event.target.value)
                  updateForm('from_location_id', '')
                }}>
                  <option value="">— Choisir un entrepôt —</option>
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                  ))}
                </select>
              </label>
            )}

            {(form.movement_type === 'exit' || form.movement_type === 'transfer') && (
              <label>
                Casier source
                <select value={form.from_location_id || ''} onChange={(event) => updateForm('from_location_id', event.target.value)}>
                  <option value="">— Sans emplacement précis —</option>
                  {locations
                    .filter((location) => !form.from_warehouse_id || String(location.warehouse_id) === String(form.from_warehouse_id))
                    .map((location) => (
                      <option key={location.id} value={location.id}>{location.name}</option>
                    ))}
                </select>
              </label>
            )}

            {(form.movement_type === 'entry' || form.movement_type === 'transfer') && (
              <label>
                Entrepôt destination *
                <select value={form.to_warehouse_id || ''} onChange={(event) => {
                  updateForm('to_warehouse_id', event.target.value)
                  updateForm('to_location_id', '')
                }}>
                  <option value="">— Choisir un entrepôt —</option>
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                  ))}
                </select>
              </label>
            )}

            {(form.movement_type === 'entry' || form.movement_type === 'transfer') && (
              <label>
                Casier destination
                <select value={form.to_location_id || ''} onChange={(event) => updateForm('to_location_id', event.target.value)}>
                  <option value="">— Sans emplacement précis —</option>
                  {locations
                    .filter((location) => !form.to_warehouse_id || String(location.warehouse_id) === String(form.to_warehouse_id))
                    .map((location) => (
                      <option key={location.id} value={location.id}>{location.name}</option>
                    ))}
                </select>
              </label>
            )}

            <label>
              Quantité *
              <input type="number" min="1" step="1" value={form.quantity} onChange={(event) => updateForm('quantity', event.target.value)} />
            </label>
            <label>
              Coût unitaire (facultatif)
              <input type="number" min="0" step="0.01" value={form.unit_cost} onChange={(event) => updateForm('unit_cost', event.target.value)} placeholder="0.00" />
            </label>
            <label>
              N° de document
              <input value={form.document_number || ''} onChange={(event) => updateForm('document_number', event.target.value)} placeholder="BL, bon de sortie, transfert..." />
            </label>
            <label>
              Notes
              <input value={form.notes || ''} onChange={(event) => updateForm('notes', event.target.value)} placeholder="Observation facultative" />
            </label>
          </div>

          {modalError && <div className="admin-stock-form-error" role="alert">{modalError}</div>}

          <div className="admin-stock-modal-actions">
            <button type="button" className="secondary" onClick={closeModal} disabled={modalBusy}>Annuler</button>
            <button type="button" onClick={submitMovement} disabled={modalBusy}>
              <ArrowLeftRight size={15} />
              {modalBusy ? 'Enregistrement...' : 'Enregistrer le mouvement'}
            </button>
          </div>
        </Modal>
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
