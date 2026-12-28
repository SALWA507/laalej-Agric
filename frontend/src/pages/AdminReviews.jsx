
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Star,
  RefreshCw,
  MessageSquare,
  CheckCircle,
  Clock,
  Search,
  Check,
  X,
  Trash2,
  User,
  CalendarDays,
} from 'lucide-react'

import api from '../services/api'
import './AdminReviews.css'

function AdminReviews() {
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [processingId, setProcessingId] = useState(null)

  const fetchReviews = useCallback(async () => {
    try {
      setLoading(true)
      setError('')

      const response = await api.get('/admin/store-reviews')

      const data = response.data
      setReviews(Array.isArray(data.data) ? data.data : [])
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Impossible de charger les avis.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchReviews()
  }, [fetchReviews])

  const filteredReviews = useMemo(() => {
    const value = search.trim().toLowerCase()

    return reviews.filter((review) => {
      const matchesSearch =
        !value ||
        (review.customer_name || '').toLowerCase().includes(value) ||
        (review.title || '').toLowerCase().includes(value) ||
        (review.comment || '').toLowerCase().includes(value)

      const matchesFilter =
        filter === 'all' ||
        (filter === 'approved' && review.is_approved) ||
        (filter === 'pending' && !review.is_approved)

      return matchesSearch && matchesFilter
    })
  }, [reviews, search, filter])

  const stats = useMemo(() => ({
    total: reviews.length,
    approved: reviews.filter((review) => review.is_approved).length,
    pending: reviews.filter((review) => !review.is_approved).length,
    average: reviews.length
      ? (
          reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) /
          reviews.length
        ).toFixed(1)
      : '0.0',
  }), [reviews])

  const updateReview = async (review, action) => {
    const labels = {
      approve: 'approuver',
      reject: 'refuser',
      delete: 'supprimer',
    }

    if (
      action === 'delete' &&
      !window.confirm('Voulez-vous vraiment supprimer cet avis ?')
    ) {
      return
    }

    try {
      setProcessingId(review.id)
      setError('')

      if (action === 'delete') {
        await api.delete(`/admin/store-reviews/${review.id}`)
        setReviews((current) =>
          current.filter((item) => item.id !== review.id)
        )
      } else {
        const response = await api.patch(
          `/admin/store-reviews/${review.id}/${action}`
        )

        const updatedReview = response.data.review

        setReviews((current) =>
          current.map((item) =>
            item.id === review.id ? updatedReview : item
          )
        )
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
        `Impossible de ${labels[action]} cet avis.`
      )
    } finally {
      setProcessingId(null)
    }
  }

  const formatDate = (date) => {
    if (!date) return '—'

    return new Date(date).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  }

  const renderStars = (rating) => {
    const value = Number(rating || 0)

    return (
      <div className="admin-review-stars" aria-label={`${value} sur 5`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            size={15}
            fill={star <= value ? 'currentColor' : 'none'}
          />
        ))}
        <span>{value}/5</span>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="admin-reviews-loading">
        Chargement des avis...
      </div>
    )
  }

  return (
    <main className="admin-reviews-page">
      <header className="admin-reviews-header">
        <div>
          <span className="admin-reviews-eyebrow">
            ADMINISTRATION
          </span>

          <h1>Gestion des avis</h1>

          <p>
            Consultez, approuvez et gérez les avis de vos clients.
          </p>
        </div>

        <button
          type="button"
          className="admin-reviews-refresh"
          onClick={fetchReviews}
          disabled={loading}
        >
          <RefreshCw size={17} />
          Actualiser
        </button>
      </header>

      <section className="admin-reviews-summary">
        <article className="admin-review-stat">
          <MessageSquare size={22} />
          <div>
            <strong>{stats.total}</strong>
            <span>Total des avis</span>
          </div>
        </article>

        <article className="admin-review-stat">
          <CheckCircle size={22} />
          <div>
            <strong>{stats.approved}</strong>
            <span>Avis approuvés</span>
          </div>
        </article>

        <article className="admin-review-stat">
          <Clock size={22} />
          <div>
            <strong>{stats.pending}</strong>
            <span>En attente</span>
          </div>
        </article>

        <article className="admin-review-stat">
          <Star size={22} />
          <div>
            <strong>{stats.average}</strong>
            <span>Note moyenne / 5</span>
          </div>
        </article>
      </section>

      {error && (
        <div className="admin-reviews-error">
          {error}
        </div>
      )}

      <section className="admin-reviews-card">
        <div className="admin-reviews-toolbar">
          <div>
            <h2>Liste des avis</h2>
            <span>{filteredReviews.length} avis affiché(s)</span>
          </div>

          <div className="admin-reviews-search">
            <Search size={17} />
            <input
              type="text"
              placeholder="Rechercher un avis..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        <div className="admin-reviews-filters">
          <button
            type="button"
            className={filter === 'all' ? 'active' : ''}
            onClick={() => setFilter('all')}
          >
            Tous ({stats.total})
          </button>

          <button
            type="button"
            className={filter === 'pending' ? 'active' : ''}
            onClick={() => setFilter('pending')}
          >
            En attente ({stats.pending})
          </button>

          <button
            type="button"
            className={filter === 'approved' ? 'active' : ''}
            onClick={() => setFilter('approved')}
          >
            Approuvés ({stats.approved})
          </button>
        </div>

        {filteredReviews.length === 0 ? (
          <div className="admin-reviews-empty">
            Aucun avis trouvé.
          </div>
        ) : (
          <div className="admin-reviews-list">
            {filteredReviews.map((review) => (
              <article className="admin-review-item" key={review.id}>
                <div className="admin-review-main">
                  <div className="admin-review-avatar">
                    <User size={21} />
                  </div>

                  <div className="admin-review-content">
                    <div className="admin-review-top">
                      <div>
                        <h3>{review.customer_name || 'Client'}</h3>
                        <span className="admin-review-date">
                          <CalendarDays size={13} />
                          {formatDate(review.created_at)}
                        </span>
                      </div>

                      <span
                        className={`admin-review-status ${
                          review.is_approved ? 'approved' : 'pending'
                        }`}
                      >
                        {review.is_approved
                          ? 'Approuvé'
                          : 'En attente'}
                      </span>
                    </div>

                    {renderStars(review.rating)}

                    {review.title && (
                      <h4>{review.title}</h4>
                    )}

                    <p className="admin-review-comment">
                      {review.comment || 'Aucun commentaire.'}
                    </p>

                    {review.is_verified_purchase && (
                      <span className="admin-review-verified">
                        <CheckCircle size={13} />
                        Achat vérifié
                      </span>
                    )}

                    <div className="admin-review-actions">
                      {!review.is_approved && (
                        <button
                          type="button"
                          className="admin-review-approve"
                          disabled={processingId === review.id}
                          onClick={() => updateReview(review, 'approve')}
                        >
                          <Check size={15} />
                          Approuver
                        </button>
                      )}

                      {review.is_approved && (
                        <button
                          type="button"
                          className="admin-review-reject"
                          disabled={processingId === review.id}
                          onClick={() => updateReview(review, 'reject')}
                        >
                          <X size={15} />
                          Refuser
                        </button>
                      )}

                      <button
                        type="button"
                        className="admin-review-delete"
                        disabled={processingId === review.id}
                        onClick={() => updateReview(review, 'delete')}
                      >
                        <Trash2 size={15} />
                        Supprimer
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

export default AdminReviews
