import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Bell, Building2, Menu, Phone, Save, Truck, Warehouse } from 'lucide-react'
import api from '../services/api'
import './AdminSettings.css'

const EMPTY = {
  company_name: '',
  rc_number: '',
  ice_number: '',
  support_phone: '',
  free_shipping_threshold: '',
  default_warehouse_id: '',
}

const errMsg = (e) => {
  if (!e?.response) return "Serveur Laravel injoignable."
  const d = e.response.data
  const values = Object.values(d?.errors || {}).flat()
  if (values.length) return values.join(' | ')
  return d?.message || `Erreur HTTP ${e.response.status}`
}

const normalizePhone = (value) => {
  const raw = String(value || '').trim().replace(/[\s\-().]/g, '')
  if (raw.startsWith('+212')) return `0${raw.slice(4)}`
  return raw
}

const isValidMoroccanPhone = (value) => {
  if (!String(value || '').trim()) return true
  return /^(0)(5|6|7|8)\d{8}$/.test(normalizePhone(value))
}

export default function AdminSettings() {
  const [form, setForm] = useState(EMPTY)
  const [warehouses, setWarehouses] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)

  const notify = (type, message) => {
    setNotice({ type, message })
    window.setTimeout(() => setNotice((current) => (current?.message === message ? null : current)), 3200)
  }

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/admin/settings')
      const data = res.data?.data || {}
      setForm({
        company_name: data.company_name || '',
        rc_number: data.rc_number || '',
        ice_number: data.ice_number || '',
        support_phone: data.support_phone || '',
        free_shipping_threshold: data.free_shipping_threshold ?? '',
        default_warehouse_id: data.default_warehouse_id ? String(data.default_warehouse_id) : '',
      })
      const list = Array.isArray(data.warehouses) ? data.warehouses : []
      setWarehouses(list)
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const onChange = (field) => (e) => {
    const value = e.target.value
    setForm((current) => ({ ...current, [field]: value }))
  }

  const onSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!isValidMoroccanPhone(form.support_phone)) {
      setError('Le numéro de téléphone service client doit être un numéro marocain valide (ex: 0612345678 ou +212612345678).')
      return
    }

    const thresholdRaw = String(form.free_shipping_threshold).trim()
    if (thresholdRaw !== '') {
      const threshold = Number(thresholdRaw)
      if (!Number.isFinite(threshold) || threshold < 0) {
        setError('Le seuil de livraison gratuite doit être un nombre positif ou nul.')
        return
      }
    }

    const payload = {
      company_name: form.company_name.trim() || null,
      rc_number: form.rc_number.trim() || null,
      ice_number: form.ice_number.trim() || null,
      support_phone: normalizePhone(form.support_phone) || null,
      free_shipping_threshold: thresholdRaw === '' ? null : Number(thresholdRaw),
      default_warehouse_id: form.default_warehouse_id ? Number(form.default_warehouse_id) : null,
    }

    setSaving(true)
    try {
      const res = await api.put('/admin/settings', payload)
      const data = res.data?.data || {}
      setForm({
        company_name: data.company_name || '',
        rc_number: data.rc_number || '',
        ice_number: data.ice_number || '',
        support_phone: data.support_phone || '',
        free_shipping_threshold: data.free_shipping_threshold ?? '',
        default_warehouse_id: data.default_warehouse_id ? String(data.default_warehouse_id) : '',
      })
      setWarehouses(Array.isArray(data.warehouses) ? data.warehouses : [])
      notify('success', res.data?.message || 'Paramètres enregistrés avec succès.')
    } catch (e) {
      const msg = errMsg(e)
      setError(msg)
      notify('error', msg)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="set-page">
      {notice && <div className={`set-toast ${notice.type}`}>{notice.message}</div>}

      {error && <div className="set-alert error">{error}</div>}
      {loading ? (
        <div className="set-loading">Chargement des paramètres...</div>
      ) : (
        <form className="set-form" onSubmit={onSubmit}>
          <section className="set-card">
            <div className="set-card-head">
              <div className="set-card-icon"><Building2 size={20} /></div>
              <div>
                <h2>Informations de l'entreprise</h2>
                <p>Ces informations sont utilisées pour l'identité administrative et le contact client.</p>
              </div>
            </div>

            <div className="set-grid two">
              <label className="set-field">
                <span>Raison sociale</span>
                <input
                  type="text"
                  value={form.company_name}
                  onChange={onChange('company_name')}
                  placeholder="Ex: Laalej Agricole"
                  maxLength={255}
                />
              </label>

              <label className="set-field">
                <span>Téléphone Service Client (Maroc)</span>
                <div className="set-input-wrap">
                  <Phone size={16} />
                  <input
                    type="tel"
                    value={form.support_phone}
                    onChange={onChange('support_phone')}
                    placeholder="Ex: 0612345678"
                    maxLength={30}
                  />
                </div>
                <small>Format accepté : 05/06/07/08XXXXXXXX ou +212XXXXXXXXX.</small>
              </label>
            </div>

            <div className="set-grid two">
              <label className="set-field">
                <span>Numéro RC</span>
                <input
                  type="text"
                  value={form.rc_number}
                  onChange={onChange('rc_number')}
                  placeholder="Numéro du Registre du Commerce"
                  maxLength={100}
                />
              </label>

              <label className="set-field">
                <span>Numéro ICE</span>
                <input
                  type="text"
                  value={form.ice_number}
                  onChange={onChange('ice_number')}
                  placeholder="Identifiant Commun de l'Entreprise"
                  maxLength={100}
                />
              </label>
            </div>
          </section>

          <section className="set-card">
            <div className="set-card-head">
              <div className="set-card-icon amber"><Truck size={20} /></div>
              <div>
                <h2>Configuration de la livraison</h2>
                <p>Définissez le seuil à partir duquel la livraison est offerte au client.</p>
              </div>
            </div>

            <div className="set-grid one">
              <label className="set-field max-520">
                <span>Seuil de Livraison Gratuite (DH)</span>
                <div className="set-input-wrap">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.free_shipping_threshold}
                    onChange={onChange('free_shipping_threshold')}
                    placeholder="Ex: 500"
                  />
                  <span className="set-suffix">DH</span>
                </div>
                <small>Laissez vide si aucun seuil de livraison gratuite n'est configuré.</small>
              </label>
            </div>
          </section>

          <section className="set-card">
            <div className="set-card-head">
              <div className="set-card-icon green"><Warehouse size={20} /></div>
              <div>
                <h2>Configuration du dépôt</h2>
                <p>Choisissez le dépôt utilisé par défaut pour les opérations de stock.</p>
              </div>
            </div>

            <div className="set-grid one">
              <label className="set-field max-520">
                <span>Dépôt par défaut</span>
                <select value={form.default_warehouse_id} onChange={onChange('default_warehouse_id')}>
                  <option value="">Sélectionner un dépôt</option>
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}{warehouse.city ? ` — ${warehouse.city}` : ''}{warehouse.is_default ? ' (actuel)' : ''}
                    </option>
                  ))}
                </select>
                <small>Seuls les dépôts actifs enregistrés dans MySQL sont proposés.</small>
              </label>
            </div>
          </section>

          <div className="set-actions">
            <button type="submit" className="set-save-btn" disabled={saving || loading}>
              <Save size={18} />
              {saving ? 'Enregistrement...' : 'Enregistrer les modifications'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
