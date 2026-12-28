import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Bell, Download, Plus, Search, Eye, Pencil, Trash2 } from 'lucide-react'
import api, { dedupedGet, fetchAdminCrmMeta } from '../services/api'
import './AdminCustomers.css'

const CUSTOMER_TYPES = [
  { value: '', label: 'Toutes les typologies' },
  { value: 'exploitation', label: 'Exploitation agricole' },
  { value: 'entreprise_agricole', label: 'Entreprise agricole' },
  { value: 'cooperative', label: 'Coopérative' },
  { value: 'atelier', label: 'Atelier / Garage' },
  { value: 'grand_compte', label: 'Grand compte' },
  { value: 'societe', label: 'Société' },
  { value: 'distributeur', label: 'Distributeur' },
  { value: 'autre', label: 'Autre' },
]
const TYPE_LABEL = Object.fromEntries(CUSTOMER_TYPES.filter((t) => t.value).map((t) => [t.value, t.label]))

const fmtMoney = (v) => `${Number(v || 0).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} DH`
const fmtDate = (v) => {
  if (!v) return '—'
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR')
}
const fmtDateTime = (v) => {
  if (!v) return '—'
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR')
}
const errMsg = (e) => {
  if (!e?.response) return "Serveur Laravel injoignable."
  const d = e.response.data
  const v = Object.values(d?.errors || {}).flat()
  if (v.length) return v.join(' | ')
  return d?.message || `Erreur HTTP ${e.response.status}`
}
const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || 'CL'

const emptyForm = { first_name:'', last_name:'', company_name:'', customer_type:'', phone:'', email:'', city:'', region:'', address:'', tax_id:'', credit_limit:'', commercial_responsible_id:'' }

function statusLabel(s) {
  const map = { pending:'En attente', processing:'En préparation', shipped:'Expédiée', delivered:'Livrée', cancelled:'Annulée' }
  return map[s] || s || '—'
}
function payLabel(s) {
  const map = { pending:'En attente', paid:'Payé', failed:'Échoué', refunded:'Remboursé' }
  return map[s] || s || '—'
}

export default function AdminCustomers() {
  const { search: globalSearch = '' } = useOutletContext() || {}
  const [rows, setRows] = useState([])
  const [meta, setMeta] = useState({ total:0, with_orders:0, without_orders:0 })
  const [cities, setCities] = useState([])
  const [pagination, setPagination] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [q, setQ] = useState('')
  const [type, setType] = useState('')
  const [city, setCity] = useState('')
  const [hasOrders, setHasOrders] = useState('')
  const [sort, setSort] = useState('name')
  const [page, setPage] = useState(1)
  const [users, setUsers] = useState([])

  const [modal, setModal] = useState(null) // {mode:'create'|'edit', data, id}
  const [saving, setSaving] = useState(false)
  const [fiche, setFiche] = useState(null) // {loading, error, data, customer}
  const [detailTab, setDetailTab] = useState('orders')

  const notify = (type, message) => { setToast({type, message}); window.setTimeout(()=>setToast(c=> (c?.message===message ? null : c)), 3200) }

  useEffect(() => { const t = setTimeout(()=>{ setPage(1); setQ(String(globalSearch || '').trim()) }, 300); return ()=>clearTimeout(t) }, [globalSearch])

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const res = await dedupedGet('/admin/crm/customers', { params: { search:q||undefined, customer_type:type||undefined, city:city||undefined, has_orders:hasOrders||undefined, sort, page, per_page: 15 } })
      const paginator = res.data?.data
      const list = Array.isArray(paginator?.data) ? paginator.data : []
      setRows(list); setPagination(paginator); setMeta(res.data?.summary || {total:0,with_orders:0,without_orders:0}); setCities(res.data?.filters?.cities || [])
    } catch (e) { setError(errMsg(e)); setRows([]); setPagination(null) }
    finally { setLoading(false) }
  }, [q, type, city, hasOrders, sort, page])

  useEffect(() => { queueMicrotask(() => load()) }, [load])

  useEffect(() => {
    let active = true
    fetchAdminCrmMeta().then(r => { if(active) setUsers(r?.data?.users || []) }).catch(()=>{})
    return () => { active = false }
  }, [])

  const openCreate = () => setModal({ mode:'create', id:null, data:{...emptyForm} })
  const openEdit = (c) => setModal({ mode:'edit', id:c.id, data:{ first_name:c.first_name||'', last_name:c.last_name||'', company_name:c.company_name||'', customer_type:c.customer_type||'', phone:c.phone||'', email:c.email||'', city:c.city||'', region:c.region||'', address:c.address||'', tax_id:c.tax_id||'', credit_limit:c.credit_limit ?? '', commercial_responsible_id:c.commercial_responsible?.id||'' } })

  const save = async (e) => {
    e.preventDefault(); setSaving(true)
    try {
      const payload = { ...modal.data }
      ;['credit_limit','commercial_responsible_id','email','phone','address','region','city','tax_id','company_name','first_name','last_name','customer_type'].forEach(k=>{ if(payload[k]==='') payload[k]=null })
      if (modal.mode === 'create') await api.post('/admin/crm/customers', payload)
      else await api.put(`/admin/crm/customers/${modal.id}`, payload)
      setModal(null); notify('success', 'Client enregistré.'); load()
    } catch (er) { notify('error', errMsg(er)) } finally { setSaving(false) }
  }

  const remove = async (c) => {
    if (!window.confirm(`Supprimer le client « ${c.display_name} » ?`)) return
    try { await api.delete(`/admin/crm/customers/${c.id}`); notify('success','Client supprimé.'); load() }
    catch (er) { notify('error', errMsg(er)) }
  }

  const openFiche = async (c) => {
    setDetailTab('orders')
    setFiche({ loading:true, error:'', data:null, customer:c })
    try {
      const res = await api.get(`/admin/crm/customers/${c.id}/360`)
      setFiche({ loading:false, error:'', data:res.data?.data || null, customer:c })
    } catch (e) { setFiche({ loading:false, error:errMsg(e), data:null, customer:c }) }
  }

  const exportCsv = async () => {
    try {
      const res = await api.get('/admin/crm/customers-export', { params: { search:q||undefined, customer_type:type||undefined, city:city||undefined, has_orders:hasOrders||undefined, sort }, responseType:'blob' })
      const url = URL.createObjectURL(res.data); const a=document.createElement('a'); a.href=url; a.download='clients-exploitations.csv'; a.click(); URL.revokeObjectURL(url)
    } catch (e) { notify('error', errMsg(e)) }
  }

  const totalPages = Math.max(1, Number(pagination?.last_page || 1))

  return (
    <div className="cust-page">
      {toast && <div className={`cust-toast ${toast.type}`}>{toast.message}</div>}

      {error && <div className="cust-error">{error} <button type="button" onClick={load}>Réessayer</button></div>}

      <section className="cust-panel">
        <div className="cust-panel-head">
          <div>
            <h2>Répertoire des Clients &amp; Coopératives</h2>
            <p>Fiches d'exploitations, historiques de commandes et plafonds de crédit.</p>
          </div>
          <div className="cust-panel-stats">
            <span><strong>{meta.total}</strong> clients</span>
            <span><strong>{meta.with_orders}</strong> avec commandes</span>
            <span><strong>{meta.without_orders}</strong> sans commande</span>
            <button type="button" className="cust-btn primary small" onClick={openCreate}><Plus size={14} /> Nouveau client</button>
          </div>
        </div>

        <div className="cust-filters">
          <select value={type} onChange={(e)=>{setType(e.target.value); setPage(1)}}>{CUSTOMER_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select>
          <select value={city} onChange={(e)=>{setCity(e.target.value); setPage(1)}}><option value="">Toutes les villes / régions</option>{cities.map(c=><option key={c} value={c}>{c}</option>)}</select>
          <select value={hasOrders} onChange={(e)=>{setHasOrders(e.target.value); setPage(1)}}>
            <option value="">Tous les clients</option>
            <option value="yes">Clients avec commandes</option>
            <option value="no">Clients sans commande</option>
          </select>
          <select value={sort} onChange={(e)=>{setSort(e.target.value); setPage(1)}}>
            <option value="name">Trier: Nom</option>
            <option value="recent">Trier: Plus récents</option>
            <option value="orders_desc">Trier: Plus de commandes</option>
            <option value="total_spent_desc">Trier: Total dépensé</option>
          </select>
        </div>

        <div className="cust-table-wrap">
          <table className="cust-table">
            <thead>
              <tr>
                <th>Client / Exploitation</th>
                <th>Typologie</th>
                <th>Ville / Région</th>
                <th>Téléphone</th>
                <th>Commandes</th>
                <th>Total Dépensé</th>
                <th>Dernier contact</th>
                <th>Dossier CRM</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan="8" className="cust-empty">Chargement des clients...</td></tr>}
              {!loading && rows.length === 0 && <tr><td colSpan="8" className="cust-empty">Aucun client trouvé.</td></tr>}
              {!loading && rows.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="cust-name-cell">
                      <span className="cust-avatar">{initials(c.display_name)}</span>
                      <div>
                        <strong className="cust-name">{c.display_name}</strong>
                        <span className="cust-sub">{c.company_name && c.company_name !== c.display_name ? c.company_name : (c.email || '—')}</span>
                      </div>
                    </div>
                  </td>
                  <td><span className={`cust-type ${c.customer_type ? '' : 'muted'}`}>{c.customer_type_label || 'Non défini'}</span></td>
                  <td>{c.location || '—'}</td>
                  <td>{c.phone || '—'}</td>
                  <td><span className="cust-count">{c.orders_count}</span></td>
                  <td className="cust-money">{fmtMoney(c.total_spent)}</td>
                  <td className={c.last_contact_at ? '' : 'cust-muted'}>{c.last_contact_label || 'Aucun contact enregistré'}</td>
                  <td>
                    <div className="cust-actions">
                      <button type="button" className="cust-link-btn" onClick={() => openFiche(c)}><Eye size={14} /> Fiche 360°</button>
                      <button type="button" className="cust-icon-action" title="Modifier" onClick={() => openEdit(c)}><Pencil size={14} /></button>
                      <button type="button" className="cust-icon-action danger" title="Supprimer" onClick={() => remove(c)}><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="cust-footer">
          <span>{pagination ? `Page ${pagination.current_page || page} sur ${totalPages} — ${pagination.total || 0} résultat(s)` : `${rows.length} résultat(s)`}</span>
          <div className="cust-pagination">
            <button type="button" className="cust-page-btn" disabled={page<=1||loading} onClick={()=>setPage(p=>Math.max(1,p-1))}>Précédent</button>
            <button type="button" className="cust-page-btn" disabled={page>=totalPages||loading} onClick={()=>setPage(p=>Math.min(totalPages,p+1))}>Suivant</button>
          </div>
        </div>
      </section>

      {modal && (
        <div className="cust-modal-overlay" onClick={() => !saving && setModal(null)}>
          <form className="cust-modal" onClick={(e)=>e.stopPropagation()} onSubmit={save}>
            <div className="cust-modal-head">
              <div><h3>{modal.mode==='create' ? 'Nouveau client / exploitation' : 'Modifier le client'}</h3><p>Informations enregistrées dans MySQL.</p></div>
              <button type="button" className="cust-icon-btn" onClick={()=>setModal(null)}>×</button>
            </div>
            <div className="cust-form-grid">
              <label className="cust-field"><span>Prénom</span><input value={modal.data.first_name} onChange={e=>setModal(m=>({...m,data:{...m.data,first_name:e.target.value}}))} /></label>
              <label className="cust-field"><span>Nom</span><input value={modal.data.last_name} onChange={e=>setModal(m=>({...m,data:{...m.data,last_name:e.target.value}}))} /></label>
              <label className="cust-field"><span>Raison sociale / Exploitation</span><input value={modal.data.company_name} onChange={e=>setModal(m=>({...m,data:{...m.data,company_name:e.target.value}}))} /></label>
              <label className="cust-field"><span>Typologie</span><select value={modal.data.customer_type} onChange={e=>setModal(m=>({...m,data:{...m.data,customer_type:e.target.value}}))}><option value="">Non défini</option>{CUSTOMER_TYPES.filter(t=>t.value).map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <label className="cust-field"><span>Téléphone</span><input value={modal.data.phone} onChange={e=>setModal(m=>({...m,data:{...m.data,phone:e.target.value}}))} /></label>
              <label className="cust-field"><span>Email</span><input type="email" value={modal.data.email} onChange={e=>setModal(m=>({...m,data:{...m.data,email:e.target.value}}))} /></label>
              <label className="cust-field"><span>Ville</span><input value={modal.data.city} onChange={e=>setModal(m=>({...m,data:{...m.data,city:e.target.value}}))} /></label>
              <label className="cust-field"><span>Région</span><input value={modal.data.region} onChange={e=>setModal(m=>({...m,data:{...m.data,region:e.target.value}}))} /></label>
              <label className="cust-field full"><span>Adresse</span><input value={modal.data.address} onChange={e=>setModal(m=>({...m,data:{...m.data,address:e.target.value}}))} /></label>
              <label className="cust-field"><span>ICE / Identifiant fiscal</span><input value={modal.data.tax_id} onChange={e=>setModal(m=>({...m,data:{...m.data,tax_id:e.target.value}}))} /></label>
              <label className="cust-field"><span>Plafond de crédit (DH)</span><input type="number" min="0" step="0.01" value={modal.data.credit_limit} onChange={e=>setModal(m=>({...m,data:{...m.data,credit_limit:e.target.value}}))} /></label>
              <label className="cust-field"><span>Responsable commercial</span><select value={modal.data.commercial_responsible_id} onChange={e=>setModal(m=>({...m,data:{...m.data,commercial_responsible_id:e.target.value}}))}><option value="">Non assigné</option>{users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            </div>
            <div className="cust-modal-actions">
              <button type="button" className="cust-btn ghost" onClick={()=>setModal(null)} disabled={saving}>Annuler</button>
              <button type="submit" className="cust-btn primary" disabled={saving}>{saving ? 'Enregistrement...' : 'Enregistrer'}</button>
            </div>
          </form>
        </div>
      )}

      {fiche && (
        <div className="cust-modal-overlay" onClick={() => setFiche(null)}>
          <div className="cust-modal wide fiche" onClick={(e)=>e.stopPropagation()}>
            <div className="cust-modal-head">
              <div className="cust-fiche-head">
                <span className="cust-avatar big">{initials(fiche.data?.customer?.display_name || fiche.customer?.display_name)}</span>
                <div>
                  <h3>Fiche 360° — {fiche.data?.customer?.display_name || fiche.customer?.display_name}</h3>
                  <p>{fiche.data?.customer?.customer_type_label || 'Client'} {fiche.data?.customer?.location ? `· ${fiche.data.customer.location}` : ''}</p>
                </div>
              </div>
              <button type="button" className="cust-icon-btn" onClick={()=>setFiche(null)}>×</button>
            </div>

            {fiche.loading && <div className="cust-empty">Chargement de la fiche...</div>}
            {fiche.error && <div className="cust-error inline">{fiche.error}</div>}

            {fiche.data && (
              <>
                <div className="cust-fiche-kpis">
                  <div className="cust-kpi"><span>Commandes</span><strong>{fiche.data.financial.orders_count}</strong></div>
                  <div className="cust-kpi"><span>Total dépensé</span><strong>{fmtMoney(fiche.data.financial.total_spent)}</strong></div>
                  <div className="cust-kpi"><span>Montant payé</span><strong>{fmtMoney(fiche.data.financial.amount_paid)}</strong></div>
                  <div className="cust-kpi"><span>Reste dû</span><strong>{fmtMoney(fiche.data.financial.amount_due)}</strong></div>
                  <div className="cust-kpi"><span>Plafond crédit</span><strong>{fiche.data.financial.credit_limit == null ? 'Non défini' : fmtMoney(fiche.data.financial.credit_limit)}</strong></div>
                  <div className="cust-kpi"><span>Crédit disponible</span><strong>{fiche.data.financial.credit_available == null ? '—' : fmtMoney(fiche.data.financial.credit_available)}</strong></div>
                </div>

                <div className="cust-fiche-grid">
                  <div className="cust-fiche-card">
                    <h4>Informations générales</h4>
                    <div className="cust-info-list">
                      <div><span>Nom</span><strong>{fiche.data.customer.display_name}</strong></div>
                      <div><span>Typologie</span><strong>{fiche.data.customer.customer_type_label || 'Non défini'}</strong></div>
                      <div><span>Téléphone</span><strong>{fiche.data.customer.phone || '—'}</strong></div>
                      <div><span>Email</span><strong>{fiche.data.customer.email || '—'}</strong></div>
                      <div><span>Ville / Région</span><strong>{fiche.data.customer.location || '—'}</strong></div>
                      <div><span>Adresse</span><strong>{fiche.data.customer.address || '—'}</strong></div>
                      <div><span>Responsable commercial</span><strong>{fiche.data.customer.commercial_responsible?.name || 'Non assigné'}</strong></div>
                      <div><span>Dernier contact</span><strong>{fiche.data.last_contact ? fmtDate(fiche.data.last_contact) : 'Aucun contact enregistré'}</strong></div>
                    </div>
                  </div>

                  <div className="cust-fiche-card">
                    <div className="cust-tabs">
                      <button type="button" className={detailTab==='orders'?'active':''} onClick={()=>setDetailTab('orders')}>Commandes ({fiche.data.orders.length})</button>
                      <button type="button" className={detailTab==='quotes'?'active':''} onClick={()=>setDetailTab('quotes')}>Devis ({fiche.data.quotes.length})</button>
                      <button type="button" className={detailTab==='crm'?'active':''} onClick={()=>setDetailTab('crm')}>CRM ({fiche.data.opportunities.length})</button>
                      <button type="button" className={detailTab==='activity'?'active':''} onClick={()=>setDetailTab('activity')}>Activités ({fiche.data.activities.length})</button>
                    </div>

                    <div className="cust-tab-body">
                      {detailTab === 'orders' && (
                        fiche.data.orders.length === 0 ? <div className="cust-empty small">Aucune commande.</div> : (
                          <div className="cust-subtable-wrap"><table className="cust-subtable">
                            <thead><tr><th>Référence</th><th>Date</th><th>Montant</th><th>Statut</th><th>Paiement</th></tr></thead>
                            <tbody>{fiche.data.orders.map(o => (
                              <tr key={o.id}><td>{o.order_number}</td><td>{fmtDate(o.created_at)}</td><td>{fmtMoney(o.total)}</td><td>{statusLabel(o.status)}</td><td>{payLabel(o.payment_status)}</td></tr>
                            ))}</tbody>
                          </table></div>
                        )
                      )}
                      {detailTab === 'quotes' && (
                        fiche.data.quotes.length === 0 ? <div className="cust-empty small">Aucun devis.</div> : (
                          <div className="cust-subtable-wrap"><table className="cust-subtable">
                            <thead><tr><th>N°</th><th>Date</th><th>Produit / besoin</th><th>Montant</th><th>Statut</th></tr></thead>
                            <tbody>{fiche.data.quotes.map(q => (
                              <tr key={q.id}><td>{q.request_number || `DEV-${q.id}`}</td><td>{fmtDate(q.created_at)}</td><td>{q.product?.name || q.component_name || '—'}</td><td>{q.quoted_amount == null ? '—' : fmtMoney(q.quoted_amount)}</td><td>{q.status || '—'}</td></tr>
                            ))}</tbody>
                          </table></div>
                        )
                      )}
                      {detailTab === 'crm' && (
                        fiche.data.opportunities.length === 0 ? <div className="cust-empty small">Aucune opportunité CRM.</div> : (
                          <div className="cust-list">
                            {fiche.data.opportunities.map(o => (
                              <div key={o.id} className="cust-list-item">
                                <div><strong>{o.title}</strong><span>{o.stage} · {o.assignee || 'Non assigné'}</span></div>
                                <div className="right"><strong>{fmtMoney(o.estimated_amount)}</strong><span>{o.follow_up_date ? `Relance ${fmtDate(o.follow_up_date)}` : '—'}</span></div>
                              </div>
                            ))}
                          </div>
                        )
                      )}
                      {detailTab === 'activity' && (
                        fiche.data.activities.length === 0 ? <div className="cust-empty small">Aucune activité enregistrée.</div> : (
                          <div className="cust-list">
                            {fiche.data.activities.map(a => (
                              <div key={a.id} className="cust-list-item">
                                <div><strong>{a.type || 'note'}</strong><span>{a.description || '—'}</span></div>
                                <div className="right"><strong>{a.user || '—'}</strong><span>{fmtDateTime(a.activity_date)}</span></div>
                              </div>
                            ))}
                          </div>
                        )
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
