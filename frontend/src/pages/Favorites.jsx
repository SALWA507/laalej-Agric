
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Heart,
  ShoppingCart,
  Trash2,
  SlidersHorizontal,
  ChevronDown,
  FileText,
} from 'lucide-react'

import api from '../services/api'

const WHATSAPP_URL =
  'https://wa.me/212658491089?text=Bonjour%20Laalej%20Agricole,%20je%20cherche%20une%20pi%C3%A8ce%20sur%20mes%20favoris'

function Favorites() {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [removingId, setRemovingId] = useState(null)

  const [sortBy, setSortBy] = useState('relevance')
  const [showFilters, setShowFilters] = useState(false)
  const [inStockOnly, setInStockOnly] = useState(false)

  const navigate = useNavigate()

  // Charger les favoris
  useEffect(() => {
    let active = true

    async function loadFavorites() {
      const token = localStorage.getItem('auth_token')

      if (!token) {
        setProducts([])
        navigate('/login')
        return
      }

      try {
        setLoading(true)
        setError(false)

        const response = await api.get('/favorites')

        if (active) {
          setProducts(
            Array.isArray(response.data?.data)
              ? response.data.data
              : []
          )
        }
      } catch (err) {
        console.error('Erreur chargement favoris:', err)

        if (err.response?.status === 401) {
          localStorage.removeItem('auth_token')
          localStorage.removeItem('auth_user')

          if (active) {
            setProducts([])
          }

          navigate('/login')
        } else if (active) {
          setError(true)
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadFavorites()

    return () => {
      active = false
    }
  }, [navigate])

  // Formater le prix
  const formatPrice = (price) => {
    const value = Number(price)

    if (!Number.isFinite(value)) {
      return '0 DH'
    }

    return `${value.toLocaleString('fr-FR', {
      maximumFractionDigits: 2,
    })} DH`
  }

  // Trier et filtrer les favoris
  const displayedProducts = useMemo(() => {
    let result = [...products]

    if (inStockOnly) {
      result = result.filter(
        (product) => Number(product.stock) > 0
      )
    }

    if (sortBy === 'price-asc') {
      result.sort(
        (a, b) =>
          Number(a.discounted_price ?? a.price) -
          Number(b.discounted_price ?? b.price)
      )
    }

    if (sortBy === 'price-desc') {
      result.sort(
        (a, b) =>
          Number(b.discounted_price ?? b.price) -
          Number(a.discounted_price ?? a.price)
      )
    }

    if (sortBy === 'best-selling') {
      result.sort(
        (a, b) =>
          Number(b.sales_count ?? b.total_sold ?? b.orders_count ?? 0) -
          Number(a.sales_count ?? a.total_sold ?? a.orders_count ?? 0)
      )
    }

    return result
  }, [products, sortBy, inStockOnly])

  // Supprimer un produit des favoris
  async function handleRemoveFavorite(productId) {
    if (removingId !== null) return

    try {
      setRemovingId(productId)

      await api.delete(`/favorites/${productId}`)

      setProducts((previous) =>
        previous.filter(
          (product) => Number(product.id) !== Number(productId)
        )
      )

      window.dispatchEvent(new Event('favorites-updated'))
    } catch (err) {
      console.error('Erreur suppression favori:', err)

      if (err.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')

        setProducts([])
        navigate('/login')
      } else {
        alert('Impossible de supprimer ce produit des favoris.')
      }
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <section className="favorites-page">

      {/* En-tête */}
      <div className="favorites-heading">
        <div>
          <h1>Mes favoris</h1>
          <p>{products.length} produit(s)</p>
        </div>
      </div>

      {/* Chargement */}
      {loading && (
        <p className="best-sellers-message">
          Chargement de vos favoris...
        </p>
      )}

      {/* Erreur */}
      {!loading && error && (
        <p className="best-sellers-message">
          Impossible de charger vos favoris. Réessayez.
        </p>
      )}

      {!loading && !error && (
        <>
          {/* Barre de tri */}
          <div className="favorites-toolbar">

            <div className="favorites-sort">
              <label htmlFor="favorites-sort">
                Trier par
              </label>

              <div className="favorites-custom-select">
                <select
                  id="favorites-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="relevance">
                    Pertinence
                  </option>

                  <option value="price-asc">
                    Prix : croissant
                  </option>

                  <option value="price-desc">
                    Prix : décroissant
                  </option>

                  <option value="best-selling">
                    Meilleures ventes
                  </option>
                </select>

                <ChevronDown size={17} />
              </div>
            </div>

            <button
              type="button"
              className={`favorites-filter-btn ${
                showFilters ? 'active' : ''
              }`}
              onClick={() =>
                setShowFilters((previous) => !previous)
              }
            >
              <SlidersHorizontal size={17} />
              Afficher les filtres
            </button>
          </div>

          {/* Filtres */}
          {showFilters && (
            <div className="favorites-filter-panel">
              <label>
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) =>
                    setInStockOnly(e.target.checked)
                  }
                />

                Afficher uniquement les produits en stock
              </label>
            </div>
          )}

          {/* Aucun favori */}
          {products.length === 0 && (
            <div className="favorites-empty">
              <h2>Aucun produit trouvé</h2>

              <p>
                Cette pièce n’est pas en ligne ?
                Nos conseillers la recherchent pour vous.
              </p>

              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="favorites-quote-btn"
              >
                <FileText size={18} />
                Demander un devis
              </a>
            </div>
          )}

          {/* Aucun résultat après filtrage */}
          {products.length > 0 &&
            displayedProducts.length === 0 && (
              <div className="favorites-empty">
                <h2>Aucun produit trouvé</h2>

                <p>
                  Aucun favori ne correspond à ce filtre.
                </p>

                <button
                  type="button"
                  className="favorites-reset-btn"
                  onClick={() => setInStockOnly(false)}
                >
                  Réinitialiser les filtres
                </button>
              </div>
            )}

          {/* Liste des favoris */}
          {displayedProducts.length > 0 && (
            <div className="best-sellers-grid">
              {displayedProducts.map((product) => (
                <article
                  className="product-card"
                  key={product.id}
                >
                  <div className="product-card-image">
                    <button
                      type="button"
                      className="product-favorite-btn"
                      onClick={() =>
                        handleRemoveFavorite(product.id)
                      }
                      disabled={removingId !== null}
                      title="Supprimer des favoris"
                      aria-label="Supprimer des favoris"
                    >
                      <Heart
                        size={20}
                        fill="#dc2626"
                        color="#dc2626"
                      />
                    </button>

                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        loading="lazy"
                      />
                    ) : (
                      <span className="product-no-image">
                        Image non disponible
                      </span>
                    )}
                  </div>

                  <div className="product-card-content">
                    <span className="product-card-brand">
                      {product.brand || 'Sans marque'}
                    </span>

                    <h3>{product.name}</h3>

                    <div className="product-card-price">
                      <strong>
                        {formatPrice(
                          product.discounted_price ?? product.price
                        )}
                      </strong>
                    </div>

                    <div className="product-card-footer">
                      <span className="product-stock">
                        {Number(product.stock) > 0
                          ? 'En stock'
                          : 'Rupture de stock'}
                      </span>

                      <Link
                        to="/catalogue"
                        className="product-cart-btn"
                      >
                        <ShoppingCart size={17} />
                        Découvrir
                      </Link>
                    </div>

                    <button
                      type="button"
                      className="favorites-remove-btn"
                      onClick={() =>
                        handleRemoveFavorite(product.id)
                      }
                      disabled={removingId !== null}
                    >
                      <Trash2 size={15} />

                      {removingId === product.id
                        ? 'Suppression...'
                        : 'Retirer des favoris'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

export default Favorites
