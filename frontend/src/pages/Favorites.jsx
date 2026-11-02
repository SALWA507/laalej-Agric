
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Heart,
  ShoppingCart,
  Trash2,
  ArrowRight,
} from 'lucide-react'

import api from '../services/api'

function Favorites() {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [removingId, setRemovingId] = useState(null)

  const navigate = useNavigate()

  // Charger les favoris de l'utilisateur connecté
  useEffect(() => {
    let active = true

    const loadFavorites = async () => {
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
          setProducts(response.data.data || [])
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

  // Supprimer un produit des favoris
  const handleRemoveFavorite = async (productId) => {
    if (removingId !== null) {
      return
    }

    try {
      setRemovingId(productId)

      await api.delete(`/favorites/${productId}`)

      // Actualiser la liste des favoris
      setProducts((previous) =>
        previous.filter(
          (product) => Number(product.id) !== Number(productId)
        )
      )

      // Actualiser le compteur dans Header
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
    <section className="best-sellers favorites-page">
      <div className="wrap">

        {/* En-tête */}
        <div className="best-sellers-heading">
          <div>
            <span className="ey">Votre sélection</span>
            <h2>Mes favoris ❤️</h2>

            <p>
              Retrouvez tous les produits que vous avez enregistrés.
            </p>
          </div>

          <Link to="/catalogue" className="best-sellers-all">
            Continuer mes achats
            <ArrowRight size={17} />
          </Link>
        </div>

        {/* Chargement */}
        {loading && (
          <p className="best-sellers-message">
            Chargement de vos favoris...
          </p>
        )}

        {/* Erreur */}
        {error && (
          <p className="best-sellers-message">
            Impossible de charger vos favoris. Réessayez.
          </p>
        )}

        {/* Aucun favori */}
        {!loading && !error && products.length === 0 && (
          <div className="favorites-empty">
            <Heart size={48} />

            <h3>Aucun favori pour le moment</h3>

            <p>
              Ajoutez des produits à vos favoris en cliquant sur le cœur.
            </p>

            <Link to="/catalogue" className="product-cart-btn">
              Découvrir les produits
              <ArrowRight size={17} />
            </Link>
          </div>
        )}

        {/* Liste des favoris */}
        {!loading && !error && products.length > 0 && (
          <>
            <p className="favorites-count">
              {products.length} produit(s) dans vos favoris
            </p>

            <div className="best-sellers-grid">
              {products.map((product) => (
                <article className="product-card" key={product.id}>

                  <div className="product-card-image">

                    <button
                      type="button"
                      className="product-favorite-btn"
                      onClick={() => handleRemoveFavorite(product.id)}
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
                        {formatPrice(product.price)}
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
                      onClick={() => handleRemoveFavorite(product.id)}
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
          </>
        )}

      </div>
    </section>
  )
}

export default Favorites
