import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { Bell, Download, Plus, Search, Pencil, Trash2, MessageSquarePlus, CalendarClock, UserRound, Building2, MapPin } from 'lucide-react'
import api, {
  dedupedGet,
  fetchAdminCrmMeta,
  fetchAdminCrmOverview,
} from '../services/api'
import './AdminCrm.css'

const TASK_PRIORITIES = [
  { value: 'urgent', label: 'URGENT' },
  { value: 'normal', label: 'NORMAL' },
  { value: 'low', label: 'BASSE' },
]
const TASK_STATUSES = [
  { value: 'todo', label: 'À faire' },
  { value: 'in_progress', label: 'En cours' },
  { value: 'waiting', label: 'En attente' },
  { value: 'done', label: 'Terminée' },
  { value: 'cancelled', label: 'Annulée' },
]
const STAGES = [
  { value: 'prospect', label: 'Prospects & Besoins' },
  { value: 'quote_sent', label: 'Devis Envoyés' },
  { value: 'negotiation', label: 'En Négociation' },
  { value: 'won', label: 'Validés & Commandés' },
]
const CUSTOMER_TYPES = [
  { value: 'agriculteur', label: 'Agriculteur' },
  { value: 'grand_compte', label: 'Grand Compte' },
  { value: 'cooperative', label: 'Coopérative' },
  { value: 'societe', label: 'Société' },
  { value: 'atelier', label: 'Atelier' },
  { value: 'distributeur', label: 'Distributeur' },
]

const money = (v) => `${Number(v || 0).toLocaleString('fr-FR')} DH`
const fmtDate = (v) => (v ? new Date(v).toLocaleDateString('fr-FR') : '—')
const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || 'LA'

const errMsg = (error) => {
  if (!error?.response) return "Serveur Laravel injoignable."
  const d = error.response.data
  const v = Object.values(d?.errors || {}).flat()
  if (v.length) return v.join(' | ')
  return d?.message || `Erreur HTTP ${error.response.status}`
}

const emptyTask = { title: '', description: '', priority: 'normal', status: 'todo', type: '', assigned_to: '', due_date: '', related_label: '' }
const emptyOpp = { title: '', description: '', customer_id: '', assigned_to: '', customer_type: '', company_name: '', contact_name: '', city: '', stage: 'prospect', estimated_amount: '', products_interest: '', follow_up_date: '', last_note: '' }

function badgeClass(kind, value) {
  if (kind === 'priority') return `crm-badge priority-${value}`
  if (kind === 'status') return `crm-badge status-${value}`
  return 'crm-badge'
}
function priorityLabel(v) { return TASK_PRIORITIES.find((p) => p.value === v)?.label || v }
function statusLabel(v) { return TASK_STATUSES.find((p) => p.value === v)?.label || v }
function stageLabel(v) { return STAGES.find((p) => p.value === v)?.label || v }
function customerTypeLabel(v) { return CUSTOMER_TYPES.find((p) => p.value === v)?.label || 'Client' }

function AdminCrm() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const [overview, setOverview] = useState(null)
  const [tasks, setTasks] = useState([])
  const [opportunities, setOpportunities] = useState([])
  const [meta, setMeta] = useState({ users: [], customers: [], suppliers: [], warehouses: [] })

  const [taskSearch, setTaskSearch] = useState('')
  const [taskStatus, setTaskStatus] = useState('')
  const [oppSearch, setOppSearch] = useState('')

  const [taskModal, setTaskModal] = useState(null) // null | {mode, data}
  const [oppModal, setOppModal] = useState(null)
  const [activityModal, setActivityModal] = useState(null)
  const [saving, setSaving] = useState(false)

  const notify = (type, message) => { setToast({ type, message }); window.setTimeout(() => setToast((c) => (c?.message === message ? null : c)), 3200) }

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [ov, t, o, m] = await Promise.all([
        fetchAdminCrmOverview(),
        dedupedGet('/admin/crm/tasks'),
        dedupedGet('/admin/crm/opportunities'),
        fetchAdminCrmMeta(),
      ])
      setOverview(ov?.data || null)
      setTasks(Array.isArray(t.data?.data) ? t.data.data : [])
      setOpportunities(Array.isArray(o.data?.data) ? o.data.data : [])
      setMeta({
        users: m?.data?.users || [],
        customers: m?.data?.customers || [],
        suppliers: m?.data?.suppliers || [],
        warehouses: m?.data?.warehouses || [],
      })
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { queueMicrotask(() => loadAll()) }, [loadAll])

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase()
    return tasks.filter((t) => {
      if (taskStatus && t.status !== taskStatus) return false
      if (!q) return true
      return [t.title, t.description, t.related_label, t.assignee?.name].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [tasks, taskSearch, taskStatus])

  const filteredOpps = useMemo(() => {
    const q = oppSearch.trim().toLowerCase()
    if (!q) return opportunities
    return opportunities.filter((o) => [o.title, o.company_name, o.contact_name, o.city, o.products_interest, o.description].some((v) => String(v || '').toLowerCase().includes(q)))
  }, [opportunities, oppSearch])

  const activeTasksCount = useMemo(() => tasks.filter((t) => ['todo', 'in_progress', 'waiting'].includes(t.status)).length, [tasks])

  const pipeline = useMemo(() => {
    return STAGES.map((stage) => {
      const items = filteredOpps.filter((o) => o.stage === stage.value)
      const total = items.reduce((s, o) => s + Number(o.estimated_amount || 0), 0)
      return { ...stage, items, total }
    })
  }, [filteredOpps])

  const pipelineTotal = overview?.pipeline_total ?? pipeline.filter((s) => s.value !== 'won').reduce((s, st) => s + st.total, 0)

  // Task CRUD
  const openNewTask = () => setTaskModal({ mode: 'create', data: { ...emptyTask } })
  const openEditTask = (task) => setTaskModal({ mode: 'edit', id: task.id, data: { title: task.title || '', description: task.description || '', priority: task.priority || 'normal', status: task.status || 'todo', type: task.type || '', assigned_to: task.assigned_to || '', due_date: task.due_date || '', related_label: task.related_label || '' } })
  const saveTask = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = { ...taskModal.data, assigned_to: taskModal.data.assigned_to || null, due_date: taskModal.data.due_date || null }
      if (taskModal.mode === 'create') await api.post('/admin/crm/tasks', payload)
      else await api.put(`/admin/crm/tasks/${taskModal.id}`, payload)
      setTaskModal(null); notify('success', 'Tâche enregistrée.'); loadAll()
    } catch (er) { notify('error', errMsg(er)) } finally { setSaving(false) }
  }
  const deleteTask = async (task) => {
    if (!window.confirm(`Supprimer la tâche « ${task.title} » ?`)) return
    try { await api.delete(`/admin/crm/tasks/${task.id}`); notify('success', 'Tâche supprimée.'); loadAll() } catch (er) { notify('error', errMsg(er)) }
  }

  // Opportunity CRUD
  const openNewOpp = (stage = 'prospect') => setOppModal({ mode: 'create', data: { ...emptyOpp, stage } })
  const openEditOpp = (o) => setOppModal({ mode: 'edit', id: o.id, data: { title: o.title || '', description: o.description || '', customer_id: o.customer?.id || '', assigned_to: o.assignee?.id || '', customer_type: o.customer_type || '', company_name: o.company_name || '', contact_name: o.contact_name || '', city: o.city || '', stage: o.stage || 'prospect', estimated_amount: o.estimated_amount ?? '', products_interest: o.products_interest || '', follow_up_date: o.follow_up_date || '', last_note: o.last_note || '' } })
  const saveOpp = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = { ...oppModal.data, customer_id: oppModal.data.customer_id || null, assigned_to: oppModal.data.assigned_to || null, follow_up_date: oppModal.data.follow_up_date || null, estimated_amount: oppModal.data.estimated_amount === '' ? 0 : oppModal.data.estimated_amount }
      if (oppModal.mode === 'create') await api.post('/admin/crm/opportunities', payload)
      else await api.put(`/admin/crm/opportunities/${oppModal.id}`, payload)
      setOppModal(null); notify('success', 'Opportunité enregistrée.'); loadAll()
    } catch (er) { notify('error', errMsg(er)) } finally { setSaving(false) }
  }
  const deleteOpp = async (o) => {
    if (!window.confirm(`Supprimer l'opportunité « ${o.title} » ?`)) return
    try { await api.delete(`/admin/crm/opportunities/${o.id}`); notify('success', 'Opportunité supprimée.'); loadAll() } catch (er) { notify('error', errMsg(er)) }
  }
  const saveActivity = async (e) => {
    e.preventDefault(); setSaving(true)
    try {
      await api.post(`/admin/crm/opportunities/${activityModal.id}/activities`, activityModal.data)
      setActivityModal(null); notify('success', 'Relance / note enregistrée.'); loadAll()
    } catch (er) { notify('error', errMsg(er)) } finally { setSaving(false) }
  }

  const exportCsv = () => {
    const rows = [['Type', 'Titre', 'Statut/Etape', 'Priorité', 'Assigné', 'Montant', 'Date']]
    tasks.forEach((t) => rows.push(['Tâche', t.title, statusLabel(t.status), priorityLabel(t.priority), t.assignee?.name || '', '', t.due_date || '']))
    opportunities.forEach((o) => rows.push(['Opportunité', o.title, stageLabel(o.stage), customerTypeLabel(o.customer_type), o.assignee?.name || '', o.estimated_amount, o.follow_up_date || '']))
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'crm-laalej.csv'; a.click(); URL.revokeObjectURL(url)
  }

  return (
    <div className="crm-page">
      {toast && <div className={`crm-toast ${toast.type}`}>{toast.message}</div>}

      {error && <div className="crm-error">{error} <button type="button" onClick={loadAll}>Réessayer</button></div>}

      <section className="crm-panel">
        <div className="crm-panel-head">
          <div>
            <h2>La Cuisine Interne de l'Équipe (Tâches & Mémos d'Atelier)</h2>
            <p>Instructions internes, rappels de négociation et assignations entre collaborateurs.</p>
          </div>
          <div className="crm-panel-head-right">
            <span className="crm-count-pill">{activeTasksCount} tâche(s) active(s)</span>
            <button type="button" className="crm-btn primary small" onClick={openNewTask}><Plus size={14} /> Nouvelle tâche</button>
          </div>
        </div>

        <div className="crm-filters">
          <label className="crm-search"><Search size={15} /><input value={taskSearch} onChange={(e) => setTaskSearch(e.target.value)} placeholder="Rechercher une tâche, un collaborateur..." /></label>
          <select value={taskStatus} onChange={(e) => setTaskStatus(e.target.value)}>
            <option value="">Tous les statuts</option>
            {TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>

        {loading ? <div className="crm-empty">Chargement...</div> : filteredTasks.length === 0 ? (
          <div className="crm-empty">Aucune tâche. Créez une instruction interne pour l'équipe.</div>
        ) : (
          <div className="crm-task-grid">
            {filteredTasks.map((task) => (
              <article key={task.id} className={`crm-task-card priority-${task.priority}`}>
                <div className="crm-task-card-top">
                  <span className={badgeClass('priority', task.priority)}>{priorityLabel(task.priority)}</span>
                  <span className={badgeClass('status', task.status)}>{statusLabel(task.status)}</span>
                </div>
                <h3>{task.title}</h3>
                {task.description && <p className="crm-task-desc">{task.description}</p>}
                <div className="crm-task-meta">
                  <span className="crm-assignee"><span className="crm-avatar">{initials(task.assignee?.name || 'Non assigné')}</span>{task.assignee?.name || 'Non assigné'}</span>
                  {task.related_label && <span className="crm-meta-tag">{task.related_label}</span>}
                </div>
                <div className="crm-task-foot">
                  <span>{task.due_date ? `Échéance: ${fmtDate(task.due_date)}` : `Créée le ${fmtDate(task.created_at)}`}</span>
                  <div className="crm-row-actions">
                    <button type="button" className="crm-icon-action" title="Modifier" onClick={() => openEditTask(task)}><Pencil size={14} /></button>
                    <button type="button" className="crm-icon-action danger" title="Supprimer" onClick={() => deleteTask(task)}><Trash2 size={14} /></button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="crm-panel">
        <div className="crm-panel-head">
          <div>
            <h2>Pipeline Commercial &amp; Relances Devis</h2>
            <p>Suivi du cycle de vente pour les grands comptes, coopératives et exploitations agricoles.</p>
          </div>
          <div className="crm-panel-head-right">
            <div className="crm-potential">
              <span>Montant potentiel en cours</span>
              <strong>{money(pipelineTotal)}</strong>
            </div>
            <button type="button" className="crm-btn primary small" onClick={() => openNewOpp('prospect')}><Plus size={14} /> Nouvelle opportunité</button>
          </div>
        </div>

        <div className="crm-filters">
          <label className="crm-search"><Search size={15} /><input value={oppSearch} onChange={(e) => setOppSearch(e.target.value)} placeholder="Rechercher un client, une opportunité, une ville..." /></label>
        </div>

        {loading ? <div className="crm-empty">Chargement...</div> : (
          <div className="crm-pipeline">
            {pipeline.map((col) => (
              <div key={col.value} className={`crm-pipeline-col stage-${col.value}`}>
                <div className="crm-pipeline-col-head">
                  <div>
                    <h3>{col.label}</h3>
                    <span>{col.items.length} opportunité(s)</span>
                  </div>
                  <strong>{money(col.total)}</strong>
                </div>
                <div className="crm-pipeline-cards">
                  {col.items.length === 0 ? (
                    <div className="crm-pipeline-empty">Aucune opportunité.</div>
                  ) : col.items.map((o) => (
                    <article key={o.id} className="crm-opp-card">
                      <div className="crm-opp-top">
                        <span className="crm-badge type">{customerTypeLabel(o.customer_type)}</span>
                        <span className="crm-opp-amount">{money(o.estimated_amount)}</span>
                      </div>
                      <h4>{o.title}</h4>
                      <div className="crm-opp-company"><Building2 size={13} /><span>{o.company_name || o.contact_name || 'Client non renseigné'}</span></div>
                      {o.city && <div className="crm-opp-city"><MapPin size={13} /><span>{o.city}</span></div>}
                      {o.products_interest && <p className="crm-opp-products">{o.products_interest}</p>}
                      {o.description && <p className="crm-opp-desc">{o.description}</p>}
                      <div className="crm-opp-foot">
                        <span className="crm-assignee"><span className="crm-avatar small">{initials(o.assignee?.name || 'N A')}</span>{o.assignee?.name || 'Non assigné'}</span>
                        {o.follow_up_date && <span className="crm-followup"><CalendarClock size={12} /> {fmtDate(o.follow_up_date)}</span>}
                      </div>
                      <div className="crm-opp-actions">
                        <button type="button" onClick={() => setActivityModal({ id: o.id, title: o.title, data: { type: 'note', description: '', follow_up_date: o.follow_up_date || '' } })}><MessageSquarePlus size={13} /> Relance / note</button>
                        <button type="button" onClick={() => openEditOpp(o)}><Pencil size={13} /> Modifier</button>
                        <button type="button" className="danger" onClick={() => deleteOpp(o)}><Trash2 size={13} /></button>
                      </div>
                    </article>
                  ))}
                  <button type="button" className="crm-add-inline" onClick={() => openNewOpp(col.value)}>+ Ajouter</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {taskModal && (
        <div className="crm-modal-overlay" onClick={() => !saving && setTaskModal(null)}>
          <form className="crm-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveTask}>
            <div className="crm-modal-head"><div><h3>{taskModal.mode === 'create' ? 'Nouvelle tâche interne' : 'Modifier la tâche'}</h3><p>Instruction, mémo ou rappel d'équipe.</p></div><button type="button" className="crm-icon-btn" onClick={() => setTaskModal(null)}>×</button></div>
            <div className="crm-form-grid">
              <label className="crm-field full"><span>Titre *</span><input required value={taskModal.data.title} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, title: e.target.value } }))} /></label>
              <label className="crm-field full"><span>Description</span><textarea rows="3" value={taskModal.data.description} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, description: e.target.value } }))} /></label>
              <label className="crm-field"><span>Priorité</span><select value={taskModal.data.priority} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, priority: e.target.value } }))}>{TASK_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
              <label className="crm-field"><span>Statut</span><select value={taskModal.data.status} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, status: e.target.value } }))}>{TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
              <label className="crm-field"><span>Assigné à</span><select value={taskModal.data.assigned_to} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, assigned_to: e.target.value } }))}><option value="">Non assigné</option>{meta.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="crm-field"><span>Date limite</span><input type="date" value={taskModal.data.due_date || ''} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, due_date: e.target.value } }))} /></label>
              <label className="crm-field"><span>Type</span><input value={taskModal.data.type} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, type: e.target.value } }))} placeholder="Ex: négociation, expédition..." /></label>
              <label className="crm-field"><span>Référence (client/fournisseur/dépôt)</span><input value={taskModal.data.related_label} onChange={(e) => setTaskModal((m) => ({ ...m, data: { ...m.data, related_label: e.target.value } }))} /></label>
            </div>
            <div className="crm-modal-actions"><button type="button" className="crm-btn ghost" onClick={() => setTaskModal(null)} disabled={saving}>Annuler</button><button type="submit" className="crm-btn primary" disabled={saving}>{saving ? 'Enregistrement...' : 'Enregistrer'}</button></div>
          </form>
        </div>
      )}

      {oppModal && (
        <div className="crm-modal-overlay" onClick={() => !saving && setOppModal(null)}>
          <form className="crm-modal wide" onClick={(e) => e.stopPropagation()} onSubmit={saveOpp}>
            <div className="crm-modal-head"><div><h3>{oppModal.mode === 'create' ? 'Nouvelle opportunité' : "Modifier l'opportunité"}</h3><p>Dossier commercial / devis / négociation.</p></div><button type="button" className="crm-icon-btn" onClick={() => setOppModal(null)}>×</button></div>
            <div className="crm-form-grid">
              <label className="crm-field full"><span>Titre *</span><input required value={oppModal.data.title} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, title: e.target.value } }))} /></label>
              <label className="crm-field"><span>Client (existant)</span><select value={oppModal.data.customer_id} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, customer_id: e.target.value } }))}><option value="">— Aucun / prospect —</option>{meta.customers.map((c) => <option key={c.id} value={c.id}>{c.company_name || c.name} {c.city ? `(${c.city})` : ''}</option>)}</select></label>
              <label className="crm-field"><span>Type de client</span><select value={oppModal.data.customer_type} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, customer_type: e.target.value } }))}><option value="">Sélectionner</option>{CUSTOMER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <label className="crm-field"><span>Société / Exploitation</span><input value={oppModal.data.company_name} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, company_name: e.target.value } }))} /></label>
              <label className="crm-field"><span>Contact</span><input value={oppModal.data.contact_name} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, contact_name: e.target.value } }))} /></label>
              <label className="crm-field"><span>Ville / Région</span><input value={oppModal.data.city} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, city: e.target.value } }))} /></label>
              <label className="crm-field"><span>Commercial responsable</span><select value={oppModal.data.assigned_to} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, assigned_to: e.target.value } }))}><option value="">Non assigné</option>{meta.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="crm-field"><span>Étape</span><select value={oppModal.data.stage} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, stage: e.target.value } }))}>{STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
              <label className="crm-field"><span>Montant estimé (DH)</span><input type="number" min="0" step="0.01" value={oppModal.data.estimated_amount} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, estimated_amount: e.target.value } }))} /></label>
              <label className="crm-field"><span>Date de relance</span><input type="date" value={oppModal.data.follow_up_date || ''} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, follow_up_date: e.target.value } }))} /></label>
              <label className="crm-field full"><span>Produits concernés</span><input value={oppModal.data.products_interest} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, products_interest: e.target.value } }))} placeholder="Ex: pompes, joints, pneus..." /></label>
              <label className="crm-field full"><span>Description / besoin</span><textarea rows="3" value={oppModal.data.description} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, description: e.target.value } }))} /></label>
              <label className="crm-field full"><span>Note interne</span><textarea rows="2" value={oppModal.data.last_note} onChange={(e) => setOppModal((m) => ({ ...m, data: { ...m.data, last_note: e.target.value } }))} /></label>
            </div>
            <div className="crm-modal-actions"><button type="button" className="crm-btn ghost" onClick={() => setOppModal(null)} disabled={saving}>Annuler</button><button type="submit" className="crm-btn primary" disabled={saving}>{saving ? 'Enregistrement...' : 'Enregistrer'}</button></div>
          </form>
        </div>
      )}

      {activityModal && (
        <div className="crm-modal-overlay" onClick={() => !saving && setActivityModal(null)}>
          <form className="crm-modal" onClick={(e) => e.stopPropagation()} onSubmit={saveActivity}>
            <div className="crm-modal-head"><div><h3>Relance / note</h3><p>{activityModal.title}</p></div><button type="button" className="crm-icon-btn" onClick={() => setActivityModal(null)}>×</button></div>
            <div className="crm-form-grid">
              <label className="crm-field"><span>Type</span><select value={activityModal.data.type} onChange={(e) => setActivityModal((m) => ({ ...m, data: { ...m.data, type: e.target.value } }))}><option value="note">Note</option><option value="call">Appel</option><option value="follow_up">Relance</option><option value="quote">Devis</option></select></label>
              <label className="crm-field"><span>Prochaine relance</span><input type="date" value={activityModal.data.follow_up_date || ''} onChange={(e) => setActivityModal((m) => ({ ...m, data: { ...m.data, follow_up_date: e.target.value } }))} /></label>
              <label className="crm-field full"><span>Compte rendu *</span><textarea required rows="4" value={activityModal.data.description} onChange={(e) => setActivityModal((m) => ({ ...m, data: { ...m.data, description: e.target.value } }))} /></label>
            </div>
            <div className="crm-modal-actions"><button type="button" className="crm-btn ghost" onClick={() => setActivityModal(null)} disabled={saving}>Annuler</button><button type="submit" className="crm-btn primary" disabled={saving}>{saving ? 'Enregistrement...' : 'Enregistrer'}</button></div>
          </form>
        </div>
      )}
    </div>
  )
}

export default AdminCrm
