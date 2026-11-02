
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ShoppingCart,
  Tag,
  Heart,
} from 'lucide-react'

import api, { fetchProducts } from '../services/api'

function BestSellers() {
  const [products, setProducts] = useState([])
  const [activeTab, setActiveTab] = useState('featured')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const [favoriteIds, setFavoriteIds] = useState([])
  const [updatingFavorites, setUpdatingFavorites] = useState([])

  const navigate = useNavigate()

  // Charger les produits
  useEffect(() => {
    let active = true

    const loadProducts = async () => {
      try {
        setLoading(true)
        setError(false)

        const params = {
          per_page: 7,
        }

        if (activeTab === 'promotions') {
          params.on_sale = 1
        }

        const response = await fetchProducts(params)

        if (active) {
          setProducts(response.data || [])
        }
      } catch (err) {
        console.error('Erreur chargement produits:', err)

        if (active) {
          setError(true)
          setProducts([])
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadProducts()

    return () => {
      active = false
    }
  }, [activeTab])

  // Charger les favoris de l'utilisateur connecté
  useEffect(() => {
    let active = true

    const loadFavorites = async () => {
      const token = localStorage.getItem('auth_token')

      if (!token) {
        setFavoriteIds([])
        return
      }

      try {
        const response = await api.get('/favorites')

        if (active) {
          const favorites = response.data.data || []

          setFavoriteIds(
            favorites.map((product) => Number(product.id))
          )
        }
      } catch (err) {
        console.error('Erreur chargement favoris:', err)

        if (err.response?.status === 401) {
          localStorage.removeItem('auth_token')
          localStorage.removeItem('auth_user')

          if (active) {
            setFavoriteIds([])
          }
        }
      }
    }

    loadFavorites()

    return () => {
      active = false
    }
  }, [])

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

  // Calculer le prix après réduction
  const calculateDiscountedPrice = (product) => {
    const price = Number(product.price)
    const discount = Number(product.discount_percentage)

    if (!Number.isFinite(price) || !Number.isFinite(discount)) {
      return 0
    }

    return price * (1 - discount / 100)
  }

  // Ajouter ou supprimer un favori
  const handleFavorite = async (productId) => {
    const token = localStorage.getItem('auth_token')

    // Si l'utilisateur n'est pas connecté
    if (!token) {
      navigate('/login')
      return
    }

    // Éviter les clics multiples
    if (updatingFavorites.includes(productId)) {
      return
    }

    const isFavorite = favoriteIds.includes(Number(productId))

    setUpdatingFavorites((previous) => [...previous, productId])

    try {
      if (isFavorite) {
        // Supprimer des favoris
        await api.delete(`/favorites/${productId}`)

        setFavoriteIds((previous) =>
          previous.filter((id) => id !== Number(productId))
        )
      } else {
        // Ajouter aux favoris
        await api.post(`/favorites/${productId}`)

        setFavoriteIds((previous) =>
          previous.includes(Number(productId))
            ? previous
            : [...previous, Number(productId)]
        )
      }

      // Actualiser le compteur dans Header
      window.dispatchEvent(new Event('favorites-updated'))

    } catch (err) {
      console.error('Erreur modification favori:', err)

      if (err.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')

        setFavoriteIds([])
        navigate('/login')
      } else {
        alert('Impossible de modifier vos favoris. Réessayez.')
      }
    } finally {
      setUpdatingFavorites((previous) =>
        previous.filter((id) => id !== productId)
      )
    }
  }

  return (
    <section className="best-sellers">
      <div className="wrap">

        <div className="best-sellers-heading">
          <div>
            <span className="ey">Notre sélection</span>
            <h2>Nos meilleures ventes</h2>
          </div>

          <Link to="/catalogue" className="best-sellers-all">
            Voir tous les produits
            <ArrowRight size={17} />
          </Link>
        </div>

        <div className="best-sellers-tabs">
          <button
            className={activeTab === 'featured' ? 'active' : ''}
            onClick={() => setActiveTab('featured')}
          >
            En vedette
          </button>

          <button
            className={activeTab === 'new' ? 'active' : ''}
            onClick={() => setActiveTab('new')}
          >
            Nouveautés
          </button>

          <button
            className={activeTab === 'promotions' ? 'active' : ''}
            onClick={() => setActiveTab('promotions')}
          >
            Promotions
          </button>
        </div>

        {loading && (
          <p className="best-sellers-message">
            Chargement des produits...
          </p>
        )}

        {error && (
          <p className="best-sellers-message">
            Impossible de charger les produits.
          </p>
        )}

        {!loading && !error && products.length === 0 && (
          <p className="best-sellers-message">
            Aucun produit disponible pour le moment.
          </p>
        )}

        {!loading && !error && products.length > 0 && (
          <div className="best-sellers-grid">
            {products.map((product) => {
              const discount = Math.min(
                100,
                Math.max(0, Number(product.discount_percentage) || 0)
              )

              const hasDiscount = discount > 0
              const originalPrice = Number(product.price)

              const finalPrice = hasDiscount
                ? calculateDiscountedPrice(product)
                : originalPrice

              const saving = originalPrice - finalPrice

              const isFavorite = favoriteIds.includes(
                Number(product.id)
              )

              const isUpdating = updatingFavorites.includes(
                product.id
              )

              return (
                <article className="product-card" key={product.id}>

                  <div className="product-card-image">

                    {hasDiscount && (
                      <div className="product-promo-badge">
                        <Tag size={13} />
                        <span>PROMO</span>
                        <strong>
                          -{Number.isInteger(discount)
                            ? discount
                            : discount.toFixed(2)}%
                        </strong>
                      </div>
                    )}

                    <button
                      type="button"
                      className="product-favorite-btn"
                      onClick={() => handleFavorite(product.id)}
                      disabled={isUpdating}
                      aria-label={
                        isFavorite
                          ? 'Supprimer des favoris'
                          : 'Ajouter aux favoris'
                      }
                      title={
                        isFavorite
                          ? 'Supprimer des favoris'
                          : 'Ajouter aux favoris'
                      }
                    >
                      <Heart
                        size={20}
                        fill={isFavorite ? '#dc2626' : 'none'}
                        color={isFavorite ? '#dc2626' : 'currentColor'}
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

                      {hasDiscount && (
                        <del>{formatPrice(originalPrice)}</del>
                      )}

                      <strong>{formatPrice(finalPrice)}</strong>

                      {hasDiscount && (
                        <span className="product-saving">
                          Économisez {formatPrice(saving)}
                        </span>
                      )}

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

                  </div>
                </article>
              )
            })}
          </div>
        )}

      </div>
    </section>
  )
}

export default BestSellers
