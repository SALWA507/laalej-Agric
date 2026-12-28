import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  ImageOff,
  MapPin,
  Menu,
  Minus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  Warehouse,
  Link as LinkIcon,
  X,
} from 'lucide-react'

import api, { dedupedGet, fetchAdminStockOverview } from '../services/api'
import './AdminStock.css'
import './AdminCatalogue.css'

const PAGE_SIZE = 10
const EMPTY_FILTERS = {
  search: '',
  brand: '',
  category_id: '',
  status: '',
}
const STATUS_OPTIONS = [
  { value: '', label: 'Tous les statuts' },
  { value: 'active', label: 'En vente' },
  { value: 'inactive', label: 'Inactif' },
  { value: 'in_stock', label: 'Stock disponible' },
  { value: 'low_stock', label: 'Stock faible' },
  { value: 'out_of_stock', label: 'Rupture' },
]

const formatNumber = (value) =>
  new Intl.NumberFormat('fr-FR').format(Number(value || 0))

const formatMoney = (value) => {
  if (value === null || value === undefined || value === '') {
    return 'Non renseigné'
  }

  const amount = Number(value)

  if (!Number.isFinite(amount)) return 'Non renseigné'

  return `${amount.toLocaleString('fr-FR', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })} DH`
}

const formatDiscount = (value) =>
  Number(value || 0).toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  })

const getWarehouseLabel = (warehouse = {}) => {
  const code = String(warehouse.code || '').toUpperCase()

  if (code === 'CAS') return 'Casa'
  if (code === 'MEK') return 'Meknès'

  return warehouse.name || null
}

const getProductLocationLabel = (product = {}) => {
  const warehouse = getWarehouseLabel({
    code: product.warehouse_code,
    name: product.warehouse_name,
  })
  const parts = [warehouse, product.location_name].filter(Boolean)

  return parts.length ? parts.join(' · ') : '—'
}

const getStockBalanceKey = (balance = {}) =>
  `${balance.warehouse_id ?? 'none'}:${balance.location_id ?? 'none'}`

const makeIdempotencyKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `catalogue-stock-${Date.now()}-${Math.random().toString(36).slice(2)}`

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

const parseCataloguePayload = (payload = {}) => {
  const paginator =
    payload.data && !Array.isArray(payload.data) ? payload.data : null
  const rows = Array.isArray(paginator?.data)
    ? paginator.data
    : Array.isArray(payload.data)
      ? payload.data
      : []

  return {
    rows,
    pagination: paginator,
    filters: payload.filters || {},
    summary: payload.summary || {},
  }
}

const escapeCsvValue = (value) =>
  `"${String(value ?? '').replace(/"/g, '""')}"`

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

const buildProductForm = (product = null) => ({
  name: product?.name ?? '',
  reference: product?.reference ?? '',
  brand: product?.brand ?? '',
  category_id: product?.category?.id ?? '',
  supplier_id: product?.supplier?.id ? String(product.supplier.id) : (product?.supplier_id ? String(product.supplier_id) : ''),
  subcategory: product?.subcategory ?? '',
  description: product?.description ?? '',
  price: product?.price ?? '',
  discount_percentage: product?.discount_percentage ?? '',
  stock: product?.stock ?? '',
  min_stock: product?.min_stock ?? 10,
  is_active: product?.is_active ?? true,
  model_number: product?.model_number ?? '',
  warranty: product?.warranty ?? '',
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
          <span>CATALOGUE &amp; PIÈCES</span>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>

        {children}
      </div>
    </div>
  )
}

function ProductFormModal({
  product,
  brands,
  categories,
  onClose,
  onSuccess,
}) {
  const editing = Boolean(product)
  const existingGalleryCount = product?.gallery?.length || 0
  const remainingGallerySlots = Math.max(0, 3 - existingGalleryCount)
  const basePrice = Number(product?.price || 0)
  const discountPct = Number(product?.discount_percentage || 0)
  const computedOldPrice = discountPct > 0 && basePrice > 0 ? basePrice : ''
  const computedSalePrice = discountPct > 0 && basePrice > 0
    ? Number((basePrice * (1 - discountPct / 100)).toFixed(2))
    : (product?.price ?? '')

  const [form, setForm] = useState({
    name: product?.name || '',
    reference: product?.reference || '',
    brand: product?.brand || '',
    category_id: product?.category_id ? String(product.category_id) : '',
    sale_price: computedSalePrice === '' ? '' : String(computedSalePrice),
    old_price: computedOldPrice === '' ? '' : String(computedOldPrice),
    stock: product?.stock ?? 0,
    min_stock: product?.min_stock ?? 10,
    shelf_location: product?.technical_specs?.['Emplacement Casier'] || '',
    is_active: product ? Boolean(product.is_active) : true,
  })
  const [mainImage, setMainImage] = useState(null)
  const [imageMode, setImageMode] = useState('upload')
  const [imageUrlInput, setImageUrlInput] = useState('')
  const [preview, setPreview] = useState(product?.image_url || '')
  const [previewFailed, setPreviewFailed] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleChange = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  const handleMainImage = (event) => {
    const file = event.target.files?.[0] || null
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Format image non pris en charge. Utilisez JPG, PNG ou WebP.')
      event.target.value = ''
      return
    }
    setMainImage(file)
    setPreviewFailed(false)
    setError('')
    if (file) {
      setPreview(URL.createObjectURL(file))
      setImageUrlInput('')
    } else {
      setPreview(product?.image_url || '')
    }
  }

  const handleImageUrlChange = (event) => {
    const value = event.target.value
    setImageUrlInput(value)
    setMainImage(null)
    setPreviewFailed(false)
    if (value.trim()) {
      setPreview(value.trim())
    } else {
      setPreview(product?.image_url || '')
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (busy) return

    const name = form.name.trim()
    const brand = form.brand.trim()
    const categoryId = String(form.category_id || '').trim()
    const salePrice = Number(form.sale_price)
    const oldPrice = form.old_price === '' ? null : Number(form.old_price)
    const stock = Number(form.stock)

    if (!name) { setError('Le nom de la pièce est obligatoire.'); return }
    if (!brand) { setError('La marque constructeur est obligatoire.'); return }
    if (!categoryId) { setError('La catégorie est obligatoire.'); return }
    if (!Number.isFinite(salePrice) || salePrice < 0) { setError('Le prix de vente TTC est obligatoire et doit être valide.'); return }
    if (oldPrice !== null && (!Number.isFinite(oldPrice) || oldPrice < 0)) { setError("L'ancien prix promo doit être un nombre valide."); return }
    if (oldPrice !== null && oldPrice > 0 && oldPrice < salePrice) { setError("L'ancien prix promo doit être supérieur ou égal au prix de vente."); return }
    if (!Number.isInteger(stock) || stock < 0) { setError('Le stock initial est obligatoire et doit être un entier positif.'); return }
    if (!editing && !mainImage && !imageUrlInput.trim()) { setError('La photo de la pièce est obligatoire.'); return }
    if (imageUrlInput.trim()) {
      try { new URL(imageUrlInput.trim(), window.location.origin) } catch { setError("Le lien de l'image est invalide."); return }
    }

    const discountPercentage = (oldPrice !== null && oldPrice > salePrice && oldPrice > 0)
      ? (((oldPrice - salePrice) / oldPrice) * 100).toFixed(2)
      : '0'
    const storedPrice = (oldPrice !== null && oldPrice > salePrice && oldPrice > 0) ? oldPrice : salePrice

    setBusy(true)
    setError('')

    try {
      const technicalSpecs = { ...(product?.technical_specs || {}) }
      const shelf = form.shelf_location.trim()
      if (shelf) technicalSpecs['Emplacement Casier'] = shelf
      else delete technicalSpecs['Emplacement Casier']

      const payload = new FormData()
      payload.append('name', name)
      payload.append('brand', brand)
      payload.append('category_id', categoryId)
      payload.append('price', String(storedPrice))
      payload.append('discount_percentage', String(discountPercentage))
      payload.append('stock', String(stock))
      payload.append('min_stock', String(Math.max(0, Number(form.min_stock || 0))))
      payload.append('is_active', form.is_active ? '1' : '0')
      payload.append('reference', form.reference.trim())
      if (Object.keys(technicalSpecs).length > 0) {
        Object.entries(technicalSpecs).forEach(([k, v]) => {
          payload.append(`technical_specs[${k}]`, String(v))
        })
      }
      if (mainImage) payload.append('image', mainImage)
      if (!mainImage && imageUrlInput.trim()) payload.append('image_url', imageUrlInput.trim())

      if (editing) {
        payload.append('_method', 'PUT')
        await api.post(`/products/${product.id}`, payload)
      } else {
        await api.post('/products', payload)
      }

      onSuccess(editing ? 'Produit mis à jour avec succès.' : 'Produit créé avec succès.')
    } catch (submitError) {
      setError(describeApiError(submitError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={editing ? 'Modifier le produit' : 'Nouveau produit'}
      subtitle={editing ? 'Mettez à jour les informations de la pièce.' : 'Ajoutez une nouvelle pièce au catalogue Laalej Agricole.'}
      onClose={onClose}
      busy={busy}
      wide
    >
      <form onSubmit={handleSubmit}>
        <div className="admin-stock-form-grid admin-catalogue-form-grid">
          <label>
            Nom de la pièce *
            <input name="name" value={form.name} onChange={handleChange} required maxLength={255} placeholder="Ex. Filtre à huile moteur" />
          </label>

          <label>
            Marque constructeur *
            <select name="brand" value={form.brand} onChange={handleChange} required>
              <option value="">Sélectionner une marque</option>
              {brands.map((brand) => (
                <option key={brand} value={brand}>{brand}</option>
              ))}
              {form.brand && !brands.includes(form.brand) && <option value={form.brand}>{form.brand}</option>}
            </select>
          </label>

          <label>
            Catégorie *
            <select name="category_id" value={form.category_id} onChange={handleChange} required>
              <option value="">Sélectionner une catégorie</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </label>

          <label>
            Prix Vente TTC (DH) *
            <input name="sale_price" type="number" min="0" step="0.01" value={form.sale_price} onChange={handleChange} required placeholder="0.00" />
          </label>

          <label>
            Ancien Prix (Promo) (DH)
            <input name="old_price" type="number" min="0" step="0.01" value={form.old_price} onChange={handleChange} placeholder="Optionnel" />
          </label>

          <label>
            Stock Initial *
            <input name="stock" type="number" min="0" step="1" value={form.stock} onChange={handleChange} required placeholder="0" />
          </label>

          <label>
            Emplacement Casier
            <input name="shelf_location" value={form.shelf_location} onChange={handleChange} maxLength={255} placeholder="Ex. A-12-03" />
          </label>

          <label>
            Référence
            <input name="reference" value={form.reference} onChange={handleChange} maxLength={255} placeholder="Référence interne / fournisseur" />
          </label>

          <div className="admin-catalogue-field-wide">
            <div className="admin-catalogue-image-head">
              <strong>Photo de la pièce (Packshot) *</strong>
              <span>Choisissez une méthode d'ajout</span>
            </div>

            <div className="admin-catalogue-image-modes">
              <button type="button" className={`admin-catalogue-mode-btn ${imageMode === 'upload' ? 'is-active' : ''}`} onClick={() => setImageMode('upload')}>
                <Upload size={16} />
                Import local PC / Téléphone
              </button>
              <button type="button" className={`admin-catalogue-mode-btn ${imageMode === 'url' ? 'is-active' : ''}`} onClick={() => setImageMode('url')}>
                <LinkIcon size={16} />
                Saisir un lien URL / chemin relatif
              </button>
            </div>

            <div className="admin-catalogue-image-fields">
              <div className="admin-catalogue-image-preview">
                {preview && !previewFailed ? (
                  <img src={preview} alt={form.name || 'Aperçu du produit'} onError={() => setPreviewFailed(true)} />
                ) : (
                  <div className="admin-catalogue-image-placeholder">
                    <ImageOff size={28} />
                    <span>Aperçu de l'image</span>
                  </div>
                )}
              </div>

              <div className="admin-catalogue-image-copy">
                {imageMode === 'upload' ? (
                  <>
                    <p>Importez une image depuis votre ordinateur ou téléphone (JPG, PNG, WebP, 2 Mo max).</p>
                    <label className="admin-catalogue-upload">
                      <Upload size={15} />
                      Choisir une image
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleMainImage} />
                    </label>
                    {mainImage && <small className="admin-catalogue-file-list">{mainImage.name}</small>}
                  </>
                ) : (
                  <>
                    <p>Collez un lien URL ou un chemin relatif vers l'image du produit.</p>
                    <label className="admin-catalogue-url-input">
                      <LinkIcon size={15} />
                      <input type="text" value={imageUrlInput} onChange={handleImageUrlChange} placeholder="https://... ou /images/produit.jpg" />
                    </label>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {error && <div className="admin-stock-form-error">{error}</div>}

        <div className="admin-stock-modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>Annuler</button>
          <button type="submit" disabled={busy}>
            {busy ? 'Enregistrement...' : editing ? 'Enregistrer' : 'Créer le produit'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function DeleteProductModal({ product, busy, error, onClose, onConfirm }) {
  return (
    <Modal
      title="Supprimer le produit"
      subtitle="Cette action est définitive. Le backend vérifiera l’historique de stock avant suppression."
      onClose={onClose}
      busy={busy}
    >
      <div className="admin-stock-delete-target admin-catalogue-delete-target">
        <AlertTriangle size={20} />
        <div>
          <strong>{product.name}</strong>
          <small>
            Réf. {product.reference || '—'} · {getProductLocationLabel(product)}
          </small>
        </div>
      </div>

      {error && <div className="admin-stock-form-error">{error}</div>}

      <div className="admin-stock-modal-actions">
        <button type="button" className="secondary" onClick={onClose} disabled={busy}>
          Annuler
        </button>
        <button
          type="button"
          className="danger-button"
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? 'Suppression…' : 'Confirmer la suppression'}
        </button>
      </div>
    </Modal>
  )
}

function StockAdjustmentModal({
  product,
  fallbackWarehouse,
  onClose,
  onSuccess,
}) {
  const balances = Array.isArray(product?.stock_locations) ? product.stock_locations : []
  const defaultBalance = balances.find((balance) => Number(balance.quantity) > 0) || balances[0] || null
  const [selectedBalanceKey, setSelectedBalanceKey] = useState(() => defaultBalance ? getStockBalanceKey(defaultBalance) : '')
  const [quantity, setQuantity] = useState(() => String(Number(defaultBalance?.quantity ?? product?.stock ?? 0)))
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const [idempotencyKey] = useState(makeIdempotencyKey)

  const selectedBalance =
    balances.find(
      (balance) => getStockBalanceKey(balance) === selectedBalanceKey
    ) || defaultBalance
  const initialQuantity = Number(
    selectedBalance?.quantity ?? product?.stock ?? 0
  )
  const quantityNumber = quantity === '' ? 0 : Number(quantity)
  const delta = quantityNumber - initialQuantity
  const tone = delta > 0 ? 'positive' : delta < 0 ? 'negative' : ''
  const targetWarehouseId =
    selectedBalance?.warehouse_id ?? fallbackWarehouse?.id ?? null
  const targetLocationId = selectedBalance?.location_id ?? null
  const locationLabel = selectedBalance
    ? getProductLocationLabel(selectedBalance)
    : getWarehouseLabel(fallbackWarehouse) || '—'

  const summaryText =
    quantity === ''
      ? `Saisissez la quantité réelle (Total actuel : ${formatNumber(initialQuantity)})`
      : delta === 0
        ? `Aucun changement (Total : ${formatNumber(initialQuantity)})`
        : delta > 0
          ? `+${formatNumber(delta)} unité(s) ajoutée(s) (Total : ${formatNumber(quantityNumber)})`
          : `-${formatNumber(Math.abs(delta))} unité(s) retirée(s) (Total : ${formatNumber(quantityNumber)})`

  const adjustQuantity = (amount) => {
    setError('')
    setQuantity((current) => {
      const next = Math.max(0, (Number(current) || 0) + amount)

      return String(next)
    })
  }

  const handleQuantityChange = (event) => {
    const raw = event.target.value

    setError('')

    if (raw === '') {
      setQuantity('')

      return
    }

    const next = Math.max(0, Math.floor(Number(raw)))

    if (!Number.isFinite(next)) return

    setQuantity(String(next))
  }

  const handleBalanceChange = (event) => {
    const nextKey = event.target.value
    const nextBalance = balances.find(
      (balance) => getStockBalanceKey(balance) === nextKey
    )

    setSelectedBalanceKey(nextKey)
    setQuantity(String(Number(nextBalance?.quantity ?? 0)))
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (busy) return

    if (!product?.id || !targetWarehouseId) {
      setError("Aucun entrepôt disponible pour enregistrer l'ajustement.")
      return
    }

    if (quantity === '' || !Number.isFinite(quantityNumber) || quantityNumber < 0) {
      setError('Saisissez une quantité entière positive.')
      return
    }

    if (delta === 0) {
      setError("Aucun écart entre le stock actuel et la quantité saisie.")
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
        product_id: Number(product.id),
        warehouse_id: Number(targetWarehouseId),
        location_id: targetLocationId ? Number(targetLocationId) : null,
        direction: delta > 0 ? 'in' : 'out',
        quantity: Math.abs(delta),
        reason: reason.trim(),
        notes: notes.trim() || null,
        idempotency_key: idempotencyKey,
      })

      setBusy(false)
      onSuccess(
        response.data?.message || 'Ajustement de stock appliqué avec succès.'
      )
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
        <div className="admin-catalogue-adjust-product">
          <div className="admin-catalogue-adjust-thumb">
            {product.image_url && !imageFailed ? (
              <img
                src={product.image_url}
                alt={product.name}
                onError={() => setImageFailed(true)}
              />
            ) : (
              <ImageOff size={22} />
            )}
          </div>

          <div className="admin-catalogue-adjust-copy">
            <strong>{product.name}</strong>
            <span>
              {product.brand || 'Marque non renseignée'} · Réf.{' '}
              {product.reference || '—'}
            </span>
            <span className="admin-catalogue-adjust-location">
              <MapPin size={13} />
              {locationLabel}
            </span>
          </div>
        </div>

        {balances.length > 1 && (
          <label className="admin-catalogue-adjust-location-select">
            Emplacement à ajuster
            <select value={selectedBalanceKey} onChange={handleBalanceChange}>
              {balances.map((balance) => (
                <option
                  key={getStockBalanceKey(balance)}
                  value={getStockBalanceKey(balance)}
                >
                  {getProductLocationLabel(balance)} ·{' '}
                  {formatNumber(balance.quantity)} en stock
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="admin-catalogue-adjust-quantity">
          <label htmlFor="admin-catalogue-stock-quantity">
            Quantité en Stock Réel
          </label>
          <div className="admin-catalogue-quantity-stepper">
            <button
              type="button"
              onClick={() => adjustQuantity(-1)}
              disabled={quantityNumber <= 0}
              aria-label="Diminuer la quantité"
            >
              <Minus size={16} />
            </button>
            <input
              id="admin-catalogue-stock-quantity"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={quantity}
              onChange={handleQuantityChange}
              aria-label="Quantité en stock réel"
            />
            <button
              type="button"
              onClick={() => adjustQuantity(1)}
              aria-label="Augmenter la quantité"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="admin-catalogue-quantity-shortcuts">
            {[-10, -5, 5, 10, 20].map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => adjustQuantity(step)}
              >
                {step > 0 ? `+${step}` : step}
              </button>
            ))}
          </div>
        </div>

        <div className={`admin-catalogue-adjust-summary ${tone}`}>
          {summaryText}
        </div>

        <div className="admin-stock-form-grid admin-catalogue-adjust-form">
          <label>
            Motif de l'ajustement *
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex. : Inventaire physique"
              list="admin-catalogue-adjustment-reasons"
              maxLength={255}
            />
            <datalist id="admin-catalogue-adjustment-reasons">
              <option value="Inventaire physique" />
              <option value="Casse ou avarie" />
              <option value="Perte" />
              <option value="Retour fournisseur" />
              <option value="Correction de saisie" />
            </datalist>
          </label>
          <label>
            Notes
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Observation facultative"
              maxLength={2000}
            />
          </label>
        </div>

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
          <button type="submit" disabled={busy}>
            <ClipboardCheck size={15} />
            {busy ? 'Enregistrement...' : "Confirmer l'ajustement"}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function AdminCatalogue() {
  const outletContext = useOutletContext()
  const location = useLocation()
  const navigate = useNavigate()

  const [products, setProducts] = useState([])

  useEffect(() => {
    if (location.state?.openCreate) {
      setModal({ type: 'form', product: null })
      navigate(location.pathname, { replace: true, state: {} })
    }
  }, [location, navigate])
  const [pagination, setPagination] = useState(null)
  const [summary, setSummary] = useState({})
  const [filterOptions, setFilterOptions] = useState({
    brands: [],
    categories: [],
    suppliers: [],
  })
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS })
  const [searchInput, setSearchInput] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [failedImages, setFailedImages] = useState([])
  const [modal, setModal] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [toast, setToast] = useState(null)
  const requestRef = useRef(0)
  const exportMenuRef = useRef(null)

  const loadOverview = useCallback(async () => {
    try {
      const response = await fetchAdminStockOverview()

      setOverview(response?.data ?? null)
    } catch {
      setOverview(null)
    } finally {
      setOverviewLoading(false)
    }
  }, [])

  const loadCatalogue = useCallback(
    async ({ page: targetPage = page, filters: targetFilters = filters } = {}) => {
      const requestId = requestRef.current + 1
      requestRef.current = requestId

      setLoading(true)
      setError('')

      try {
        const response = await dedupedGet('/admin/products', {
          params: compactParams({
            ...targetFilters,
            page: targetPage,
            per_page: PAGE_SIZE,
          }),
        })

        if (requestRef.current !== requestId) return

        const payload = parseCataloguePayload(response.data)

        setProducts(payload.rows)
        setPagination(payload.pagination)
        setFilterOptions({
          brands: payload.filters.brands || [],
          categories: payload.filters.categories || [],
          suppliers: payload.filters.suppliers || [],
        })
        setSummary(payload.summary || {})
        setFailedImages([])
      } catch (loadError) {
        if (requestRef.current !== requestId) return

        setProducts([])
        setPagination(null)
        setError(describeApiError(loadError))
      } finally {
        if (requestRef.current === requestId) {
          setLoading(false)
        }
      }
    },
    [filters, page]
  )

  useEffect(() => {
    const timeout = window.setTimeout(() => loadOverview(), 0)

    return () => window.clearTimeout(timeout)
  }, [loadOverview])

  useEffect(() => {
    const timeout = window.setTimeout(() => loadCatalogue(), 0)

    return () => window.clearTimeout(timeout)
  }, [loadCatalogue])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) =>
        current.search === searchInput
          ? current
          : { ...current, search: searchInput }
      )
      setPage(1)
    }, searchInput ? 300 : 0)

    return () => window.clearTimeout(timeout)
  }, [searchInput])

  useEffect(() => {
    if (!toast) return undefined

    const timeout = window.setTimeout(() => setToast(null), 4500)

    return () => window.clearTimeout(timeout)
  }, [toast])

  useEffect(() => {
    if (!exportMenuOpen) return undefined

    const handlePointerDown = (event) => {
      if (!exportMenuRef.current?.contains(event.target)) {
        setExportMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)

    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [exportMenuOpen])

  const showToast = (type, text) => setToast({ type, text })

  const resetFilters = () => {
    setSearchInput('')
    setFilters({ ...EMPTY_FILTERS })
    setPage(1)
  }

  const updateFilter = (field, value) => {
    setFilters((current) => ({ ...current, [field]: value }))
    setPage(1)
  }

  const handleImageError = (productId) => {
    setFailedImages((current) =>
      current.includes(productId) ? current : [...current, productId]
    )
  }

  const handleProductSuccess = async (message) => {
    const editing = Boolean(modal?.product?.id)
    const targetPage = editing ? page : 1

    setModal(null)
    setPage(targetPage)
    showToast('success', message)
    await loadCatalogue({ page: targetPage })
    loadOverview()
  }

  const handleStockSuccess = async (message) => {
    setModal(null)
    showToast('success', message)
    await loadCatalogue()
    loadOverview()
  }

  const confirmDelete = async () => {
    if (!modal?.product) return

    setDeleteBusy(true)
    setDeleteError('')

    try {
      await api.delete(`/products/${modal.product.id}`)

      const targetPage =
        products.length === 1 && page > 1 ? page - 1 : page

      setModal(null)
      setPage(targetPage)
      showToast('success', 'Produit supprimé avec succès.')
      await loadCatalogue({ page: targetPage })
      loadOverview()
    } catch (deleteFailure) {
      setDeleteError(describeApiError(deleteFailure))
    } finally {
      setDeleteBusy(false)
    }
  }

  const exportCatalogue = async () => {
    setExportMenuOpen(false)

    try {
      const rows = []
      let currentPage = 1
      let lastPage = 1

      do {
        const response = await api.get('/admin/products', {
          params: compactParams({
            ...filters,
            page: currentPage,
            per_page: 100,
          }),
        })
        const payload = parseCataloguePayload(response.data)

        rows.push(...payload.rows)
        lastPage = Number(payload.pagination?.last_page || 1)
        currentPage += 1
      } while (currentPage <= lastPage)

      const columns = [
        'Référence',
        'Nom',
        'Marque',
        'Catégorie',
        'Prix vente',
        'Remise (%)',
        'Prix promotionnel',
        'Stock',
        'Entrepôt',
        'Emplacement',
        'Statut',
      ]
      const csvRows = rows.map((product) => [
        product.reference || '',
        product.name,
        product.brand || '',
        product.category?.name || '',
        product.price,
        product.discount_percentage,
        product.discounted_price,
        product.stock,
        product.warehouse_name || '',
        product.location_name || '',
        product.is_active ? 'En vente' : 'Inactif',
      ])
      const csv = [columns, ...csvRows]
        .map((row) => row.map(escapeCsvValue).join(';'))
        .join('\n')

      downloadBlob(
        new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }),
        'laalej-catalogue.csv'
      )
    } catch (exportError) {
      showToast('error', describeApiError(exportError))
    }
  }

  const exportStock = async () => {
    setExportMenuOpen(false)

    try {
      const response = await api.get('/admin/stock/export', {
        responseType: 'blob',
      })

      downloadBlob(response.data, 'laalej-stock.csv')
    } catch (exportError) {
      showToast('error', describeApiError(exportError))
    }
  }

  const totalProducts = Number(
    summary.total_products ?? pagination?.total ?? products.length ?? 0
  )
  const displayedCount = Number(pagination?.total ?? products.length ?? 0)
  const stockNotificationCount =
    Number(summary.low_stock_products ?? 0) +
    Number(summary.out_of_stock_products ?? 0)
  const activeWarehouses =
    overview?.warehouses?.filter((warehouse) => warehouse.is_active !== false) ??
    []
  const depotNames = activeWarehouses
    .slice(0, 2)
    .map((warehouse) => getWarehouseLabel(warehouse))
    .filter(Boolean)
  const depotLabel = activeWarehouses.length
    ? `Dépôts connectés${depotNames.length ? ` · ${depotNames.join(' · ')}` : ''}`
    : overviewLoading
      ? 'Connexion…'
      : 'Dépôts indisponibles'
  const depotTitle = activeWarehouses.length
    ? activeWarehouses
        .map((warehouse) => getWarehouseLabel(warehouse) || warehouse.name)
        .filter(Boolean)
        .join(' · ')
    : depotLabel

  const currentPage = Number(pagination?.current_page || 1)
  const lastPage = Number(pagination?.last_page || 1)

  return (
    <div className="admin-stock-page admin-catalogue-page">


      {toast && (
        <div
          className={`admin-stock-toast ${toast.type}`}
          role={toast.type === 'error' ? 'alert' : 'status'}
        >
          {toast.type === 'error' ? (
            <AlertTriangle size={16} />
          ) : (
            <CheckCircle2 size={16} />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Fermer la notification"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className="admin-stock-banner" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => loadCatalogue()}>
            <RefreshCw size={14} />
            Réessayer
          </button>
        </div>
      )}

      <section className="admin-stock-section admin-stock-panel admin-catalogue-section">
        <div className="admin-stock-panel-header admin-catalogue-panel-header">
          <div>
            <span className="admin-stock-section-index">
              CATALOGUE — RÉFÉRENCES PRODUITS
            </span>
            <h2>
              {totalProducts > 0
                ? `Catalogue des ${formatNumber(totalProducts)} Pièces Officielles`
                : 'Catalogue des Pièces Officielles'}
            </h2>
            <p>
              Gérez vos références, leurs prix de vente, leurs marques et leurs
              disponibilités dans les dépôts.
            </p>
            <span className="admin-catalogue-count">
              {formatNumber(displayedCount)} pièce(s) affichée(s)
            </span>
          </div>

          <button
            type="button"
            onClick={() => loadCatalogue()}
            disabled={loading}
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        <div className="admin-stock-filters admin-catalogue-filters">
          <label className="admin-stock-search">
            <Search size={15} />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Filtrer par nom, marque..."
            />
          </label>

          <select
            value={filters.brand}
            onChange={(event) => updateFilter('brand', event.target.value)}
            aria-label="Filtrer par marque"
          >
            <option value="">Toutes les marques</option>
            {filterOptions.brands.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>

          <select
            value={filters.category_id}
            onChange={(event) => updateFilter('category_id', event.target.value)}
            aria-label="Filtrer par catégorie"
          >
            <option value="">Toutes les catégories</option>
            {filterOptions.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(event) => updateFilter('status', event.target.value)}
            aria-label="Filtrer par statut"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <button type="button" className="admin-stock-reset" onClick={resetFilters}>
            <RotateCcw size={13} />
            Réinitialiser
          </button>
        </div>

        <div className="admin-stock-table-wrap admin-catalogue-table-wrap">
          <table className="admin-catalogue-table">
            <thead>
              <tr>
                <th>Pièce / Packshot HD</th>
                <th>Marque</th>
                <th>Catégorie</th>
                <th>Prix Vente</th>
                <th>Stock Dispo</th>
                <th>Statut</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" className="admin-stock-empty-row">
                    Chargement du catalogue…
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan="7" className="admin-stock-empty-row">
                    Aucun produit ne correspond aux filtres sélectionnés.
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const imageFailed = failedImages.includes(product.id)
                  const discount = Number(product.discount_percentage || 0)
                  const stockStatus = product.stock_status || 'out_of_stock'

                  return (
                    <tr key={product.id}>
                      <td>
                        <div className="admin-catalogue-product">
                          <div className="admin-catalogue-thumb">
                            {product.image_url && !imageFailed ? (
                              <img
                                src={product.image_url}
                                alt={product.name}
                                loading="lazy"
                                onError={() => handleImageError(product.id)}
                              />
                            ) : (
                              <ImageOff size={20} />
                            )}
                          </div>

                          <div className="admin-catalogue-product-copy">
                            <strong>{product.name}</strong>
                            <small>
                              Réf : {product.reference || '—'} ·{' '}
                              {getProductLocationLabel(product)}
                            </small>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="admin-catalogue-brand">
                          {product.brand || '—'}
                        </span>
                      </td>

                      <td>
                        <span className="admin-catalogue-category">
                          {product.category?.name ||
                            product.subcategory ||
                            'Non renseignée'}
                        </span>
                      </td>

                      <td>
                        <div className="admin-catalogue-price">
                          <strong>{formatMoney(product.discounted_price)}</strong>
                          {discount > 0 && (
                            <small>
                              <s>{formatMoney(product.price)}</s>
                              <em>-{formatDiscount(discount)}%</em>
                            </small>
                          )}
                        </div>
                      </td>

                      <td>
                        <span
                          className={`admin-catalogue-stock ${stockStatus}`}
                        >
                          <i />
                          {formatNumber(product.stock)}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`admin-catalogue-status ${
                            product.is_active ? 'active' : 'inactive'
                          }`}
                        >
                          {product.is_active ? 'En vente' : 'Inactif'}
                        </span>
                      </td>

                      <td>
                        <div className="admin-stock-row-actions admin-catalogue-actions">
                          <button
                            type="button"
                            onClick={() => setModal({ type: 'form', product })}
                          >
                            <Pencil size={13} />
                            Modifier
                          </button>
                          <button
                            type="button"
                            onClick={() => setModal({ type: 'stock', product })}
                          >
                            <Warehouse size={13} />
                            Stock
                          </button>
                          <button
                            type="button"
                            className="danger admin-catalogue-delete"
                            onClick={() => {
                              setDeleteError('')
                              setModal({ type: 'delete', product })
                            }}
                            aria-label={`Supprimer ${product.name}`}
                            title="Supprimer"
                          >
                            <X size={14} />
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

        {pagination && (
          <div className="admin-stock-pagination">
            <span>
              Page {currentPage} / {lastPage} ·{' '}
              {formatNumber(pagination.total)} résultat(s)
            </span>
            <div>
              <button
                type="button"
                disabled={loading || currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeft size={14} /> Précédent
              </button>
              <button
                type="button"
                disabled={loading || currentPage >= lastPage}
                onClick={() => setPage(currentPage + 1)}
              >
                Suivant <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>

      {modal?.type === 'form' && (
        <ProductFormModal
          key={modal.product?.id || 'new'}
          product={modal.product}
          categories={filterOptions.categories}
          brands={filterOptions.brands}
          suppliers={filterOptions.suppliers}
          onClose={() => setModal(null)}
          onSuccess={handleProductSuccess}
        />
      )}

      {modal?.type === 'delete' && (
        <DeleteProductModal
          product={modal.product}
          busy={deleteBusy}
          error={deleteError}
          onClose={() => {
            if (deleteBusy) return
            setModal(null)
            setDeleteError('')
          }}
          onConfirm={confirmDelete}
        />
      )}

      {modal?.type === 'stock' && (
        <StockAdjustmentModal
          key={modal.product.id}
          product={modal.product}
          fallbackWarehouse={activeWarehouses[0]}
          onClose={() => setModal(null)}
          onSuccess={handleStockSuccess}
        />
      )}
    </div>
  )
}

export default AdminCatalogue
