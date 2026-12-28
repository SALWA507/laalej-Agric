import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { Bell, Download, Menu, Plus, Search } from 'lucide-react'
import api from '../services/api'
import './AdminAlerts.css'

const PAGE_SIZE = 50

const formatNumber = (value) => new Intl.NumberFormat('fr-FR').format(Number(value || 0))

const getWarehouseLabel = (warehouse = {}) => {
  const code = String(warehouse.code || '').toUpperCase()
  if (code === 'CAS') return 'Casa'
  if (code === 'MEK') return 'Meknès'
  return warehouse.name || null
}

const describeApiError = (error) => {
  if (!error?.response) return "Serveur Laravel injoignable : vérifiez la connexion à l'API."
  const status = error.response.status
  const data = error.response.data
  if (status === 401) return "Session expirée ou invalide : reconnectez-vous en tant qu'administrateur."
  if (status === 403) return "Accès refusé : votre compte n'a pas le rôle administrateur."
  const validationMessages = Object.entries(data?.errors || {}).flatMap(([field, messages]) =>
    (Array.isArray(messages) ? messages : [messages]).map((message) => `${field} : ${message}`)
  )
  if (validationMessages.length) return validationMessages.join(' | ')
  if (data?.message && data.message !== 'The given data was invalid.') return data.message
  return `Erreur HTTP ${status} : ${error.message || 'requête refusée'}`
}

const escapeCsvValue = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
const makeKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `reception-${Date.now()}-${Math.random().toString(36).slice(2)}`

function criticalityMeta(level, stock) {
  if (level === 'out_of_stock' || Number(stock) <= 0) {
    return { label: 'Critique', className: 'is-critical' }
  }
  if (level === 'critical' || level === 'warning') {
    return { label: 'Seuil bas', className: 'is-low' }
  }
  return { label: 'Normal', className: 'is-normal' }
}

function AdminAlerts() {
  const { search: globalSearch = '' } = useOutletContext() || {}
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [summary, setSummary] = useState({ total: 0, critical: 0, out_of_stock: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState(null)
  const [toast, setToast] = useState(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [warehouses, setWarehouses] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [form, setForm] = useState({
    product_id: '',
    product_name: '',
    supplier_id: '',
    warehouse_id: '',
    quantity: '',
    unit_cost: '',
    reference: '',
  })

  const showToast = (type, message) => {
    setToast({ type, message })
    window.setTimeout(() => setToast((current) => (current?.message === message ? null : current)), 3200)
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1)
      setQuery(String(globalSearch || '').trim())
    }, 300)
    return () => window.clearTimeout(timer)
  }, [globalSearch])

  const fetchAlerts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await api.get('/admin/stock/alerts', {
        params: { search: query || undefined, page, per_page: PAGE_SIZE },
      })
      const paginator = response.data?.data && !Array.isArray(response.data.data) ? response.data.data : null
      const items = Array.isArray(paginator?.data) ? paginator.data : Array.isArray(response.data?.data) ? response.data.data : []
      setRows(items)
      setPagination(paginator)
      setSummary(response.data?.summary || { total: 0, critical: 0, out_of_stock: 0 })
    } catch (fetchError) {
      setRows([])
      setPagination(null)
      setError(describeApiError(fetchError))
    } finally {
      setLoading(false)
    }
  }, [page, query])

  useEffect(() => {
    fetchAlerts()
  }, [fetchAlerts])

  // Indicateur dépôts géré par le Topbar global (AdminLayout).

  const loadRestockOptions = useCallback(async () => {
    try {
      const [warehousesRes, suppliersRes] = await Promise.all([
        api.get('/admin/stock/warehouses'),
        api.get('/admin/stock/suppliers'),
      ])
      const wh = Array.isArray(warehousesRes.data?.data) ? warehousesRes.data.data : Array.isArray(warehousesRes.data) ? warehousesRes.data : []
      const sp = Array.isArray(suppliersRes.data?.data) ? suppliersRes.data.data : Array.isArray(suppliersRes.data) ? suppliersRes.data : []
      setWarehouses(wh)
      setSuppliers(sp)
      return { wh, sp }
    } catch {
      return { wh: [], sp: [] }
    }
  }, [])

  const openRestock = async (row) => {
    const { wh, sp } = await loadRestockOptions()
    const defaultWarehouse = wh.find((w) => w.is_default) || wh[0]
    setForm({
      product_id: row.id,
      product_name: row.name,
      supplier_id: row.supplier?.id || '',
      warehouse_id: defaultWarehouse?.id || '',
      quantity: row.recommended_qty || row.deficit || 1,
      unit_cost: '',
      reference: `REA-${row.reference || row.id}-${Date.now().toString().slice(-6)}`,
    })
    setModalOpen(true)
    if (!sp.length) {
      // suppliers may be empty; keep modal usable
    }
  }

  const submitRestock = async (event) => {
    event.preventDefault()
    if (!form.product_id || !form.warehouse_id || !form.quantity) return
    setSaving(true)
    try {
      await api.post('/admin/stock/receptions', {
        supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
        warehouse_id: Number(form.warehouse_id),
        reference_number: form.reference || undefined,
        notes: `Réapprovisionnement alerte stock - ${form.product_name}`,
        idempotency_key: makeKey(),
        items: [
          {
            product_id: Number(form.product_id),
            quantity: Number(form.quantity),
            unit_cost: form.unit_cost === '' ? null : Number(form.unit_cost),
          },
        ],
      })
      showToast('success', 'Réapprovisionnement enregistré.')
      setModalOpen(false)
      fetchAlerts()
    } catch (submitError) {
      showToast('error', describeApiError(submitError))
    } finally {
      setSaving(false)
    }
  }

  const exportCsv = () => {
    const header = ['Piece', 'Reference', 'Categorie', 'Stock actuel', 'Seuil min alerte', 'Niveau de criticite', 'Fournisseur agree']
    const lines = rows.map((row) => {
      const meta = criticalityMeta(row.level, row.stock)
      return [
        row.name,
        row.reference || '',
        row.category?.name || '',
        row.stock,
        row.min_stock,
        meta.label,
        row.supplier?.name || '',
      ].map(escapeCsvValue).join(';')
    })
    const csv = [header.map(escapeCsvValue).join(';'), ...lines].join('\n')
    downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }), 'alertes-stock.csv')
  }

  const totalPages = Math.max(1, Number(pagination?.last_page || 1))

  return (
    <div className="admin-catalog-page">
      {toast && <div className={`admin-catalog-toast ${toast.type}`}>{toast.message}</div>}

      <section className="admin-catalog-panel">
        <div className="admin-catalog-panel-head">
          <div>
            <h2>Pièces Sous Seuil Critique de Réapprovisionnement</h2>
            <p>Articles à commander d'urgence auprès des distributeurs agréés.</p>
          </div>
          <div className="admin-catalog-panel-count">
            <strong>{formatNumber(summary.total)}</strong>
            <span>alerte{Number(summary.total) > 1 ? 's' : ''}</span>
          </div>
        </div>

        {error && <div className="admin-catalog-error">{error}</div>}

        <div className="admin-catalog-table-wrap">
          <table className="admin-catalog-table">
            <thead>
              <tr>
                <th>Pièce</th>
                <th>Catégorie</th>
                <th>Stock Actuel</th>
                <th>Seuil Min Alerte</th>
                <th>Niveau de criticité</th>
                <th>Fournisseur Agréé</th>
                <th>Réapprovisionnement</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan="7" className="admin-catalog-empty">Chargement des alertes...</td></tr>
              )}
              {!loading && rows.length === 0 && !error && (
                <tr><td colSpan="7" className="admin-catalog-empty">Aucune alerte de stock.</td></tr>
              )}
              {!loading && rows.map((row) => {
                const meta = criticalityMeta(row.level, row.stock)
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="admin-catalog-product">
                        <div className="admin-catalog-product-image">
                          {row.image_url ? <img src={row.image_url} alt={row.name} /> : <span className="admin-catalog-product-fallback">—</span>}
                        </div>
                        <div className="admin-catalog-product-copy">
                          <strong>{row.name}</strong>
                          <span>{row.reference || 'Sans référence'}</span>
                        </div>
                      </div>
                    </td>
                    <td>{row.category?.name || '—'}</td>
                    <td>
                      <span className={`admin-catalog-stock-pill ${Number(row.stock) <= 0 ? 'is-out' : 'is-low'}`}>
                        {formatNumber(row.stock)} unité{Number(row.stock) > 1 ? 's' : ''}
                      </span>
                    </td>
                    <td>{formatNumber(row.min_stock)} unité{Number(row.min_stock) > 1 ? 's' : ''}</td>
                    <td>
                      <span className={`admin-catalog-status ${meta.className === 'is-critical' ? 'is-inactive' : meta.className === 'is-low' ? 'is-low' : 'is-active'}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td>{row.supplier?.name || 'Non assigné'}</td>
                    <td>
                      <button type="button" className="admin-catalog-create-btn" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => openRestock(row)}>
                        + Réapprovisionner (+{formatNumber(row.recommended_qty || row.deficit || 1)})
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="admin-catalog-footer">
          <span className="admin-catalog-footer-note">
            {pagination ? `Page ${pagination.current_page || page} sur ${totalPages}` : `${rows.length} résultat(s)`}
          </span>
          <div className="admin-catalog-pagination">
            <button type="button" className="admin-catalog-page-btn" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>Précédent</button>
            <button type="button" className="admin-catalog-page-btn" disabled={page >= totalPages || loading} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Suivant</button>
          </div>
        </div>
      </section>

      {modalOpen && (
        <div className="admin-catalog-modal-overlay" onClick={() => !saving && setModalOpen(false)}>
          <div className="admin-catalog-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-catalog-modal-head">
              <div>
                <h3>Réapprovisionner</h3>
                <p>{form.product_name}</p>
              </div>
              <button type="button" className="admin-catalog-icon-btn" onClick={() => !saving && setModalOpen(false)}>×</button>
            </div>
            <form className="admin-catalog-form" onSubmit={submitRestock}>
              <div className="admin-catalog-form-grid">
                <label className="admin-catalog-field">
                  <span>Fournisseur agréé</span>
                  <select value={form.supplier_id} onChange={(e) => setForm((c) => ({ ...c, supplier_id: e.target.value }))}>
                    <option value="">Sélectionner un fournisseur</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="admin-catalog-field">
                  <span>Dépôt / Entrepôt</span>
                  <select value={form.warehouse_id} onChange={(e) => setForm((c) => ({ ...c, warehouse_id: e.target.value }))} required>
                    <option value="">Sélectionner un dépôt</option>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{getWarehouseLabel(w) || w.name}</option>)}
                  </select>
                </label>
                <label className="admin-catalog-field">
                  <span>Quantité à recevoir</span>
                  <input type="number" min="1" value={form.quantity} onChange={(e) => setForm((c) => ({ ...c, quantity: e.target.value }))} required />
                </label>
                <label className="admin-catalog-field">
                  <span>Coût unitaire (optionnel)</span>
                  <input type="number" min="0" step="0.01" value={form.unit_cost} onChange={(e) => setForm((c) => ({ ...c, unit_cost: e.target.value }))} />
                </label>
                <label className="admin-catalog-field admin-catalog-field-full">
                  <span>Référence réception</span>
                  <input value={form.reference} onChange={(e) => setForm((c) => ({ ...c, reference: e.target.value }))} />
                </label>
              </div>
              <div className="admin-catalog-form-actions">
                <button type="button" className="admin-catalog-btn-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Annuler</button>
                <button type="submit" className="admin-catalog-create-btn" disabled={saving}>{saving ? 'Enregistrement...' : 'Confirmer le réapprovisionnement'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminAlerts

