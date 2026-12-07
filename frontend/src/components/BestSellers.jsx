
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ShoppingCart,
  Tag,
  Heart,
  Check,
} from 'lucide-react'

import api, { fetchProducts } from '../services/api'

function BestSellers() {
  const [products, setProducts] = useState([])
  const [activeTab, setActiveTab] = useState('featured')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const [favoriteIds, setFavoriteIds] = useState([])
  const [updatingFavorites, setUpdatingFavorites] = useState([])
  const [updatingCart, setUpdatingCart] = useState([])
  const [addedToCart, setAddedToCart] = useState([])

  const navigate = useNavigate()

  // Récupérer les produits selon l'onglet sélectionné
  useEffect(() => {
    let active = true

    const loadProducts = async () => {
      try {
        setLoading(true)
        setError(false)

        const params = {
          per_page: 7,
        }

        if (activeTab === 'new') {
          params.latest = 1
        }

        if (activeTab === 'promotions') {
          params.on_sale = 1
        }

        const response = await fetchProducts(params)

        const result = Array.isArray(response)
          ? response
          : Array.isArray(response?.data)
            ? response.data
            : Array.isArray(response?.data?.data)
              ? response.data.data
              : []

        let finalProducts = [...result]

        // Ajouter PNEU-001 uniquement dans En vedette
        if (activeTab === 'featured') {
          const pneuResponse = await fetchProducts({
            search: 'PNEU-001',
            per_page: 10,
          })

          const pneuResults = Array.isArray(pneuResponse)
            ? pneuResponse
            : Array.isArray(pneuResponse?.data)
              ? pneuResponse.data
              : Array.isArray(pneuResponse?.data?.data)
                ? pneuResponse.data.data
                : []

          const pneuMichelin = pneuResults.find(
            (product) =>
              String(product.reference || '').toUpperCase() === 'PNEU-001'
          )

          if (pneuMichelin) {
            const alreadyExists = finalProducts.some(
              (product) => Number(product.id) === Number(pneuMichelin.id)
            )

            if (!alreadyExists) {
              finalProducts = [...finalProducts, pneuMichelin]
            }
          }
        }

        if (active) {
          setProducts(finalProducts)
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

  // Charger les favoris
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

        const favorites = Array.isArray(response.data)
          ? response.data
          : Array.isArray(response.data?.data)
            ? response.data.data
            : []

        if (active) {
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

    const discount = Math.min(
      100,
      Math.max(0, Number(product.discount_percentage) || 0)
    )

    if (!Number.isFinite(price)) {
      return 0
    }

    return price * (1 - discount / 100)
  }

  // Ajouter ou supprimer un favori
  const handleFavorite = async (productId) => {
    const id = Number(productId)
    const token = localStorage.getItem('auth_token')

    if (!token) {
      navigate('/login')
      return
    }

    if (updatingFavorites.includes(id)) {
      return
    }

    const isFavorite = favoriteIds.includes(id)

    setUpdatingFavorites((previous) => [...previous, id])

    try {
      if (isFavorite) {
        await api.delete(`/favorites/${id}`)

        setFavoriteIds((previous) =>
          previous.filter((favoriteId) => favoriteId !== id)
        )
      } else {
        await api.post(`/favorites/${id}`)

        setFavoriteIds((previous) =>
          previous.includes(id) ? previous : [...previous, id]
        )
      }

      window.dispatchEvent(new Event('favorites-updated'))
    } catch (err) {
      console.error('Erreur modification favori:', err)

      if (err.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        setFavoriteIds([])
        navigate('/login')
      } else {
        alert(
          err.response?.data?.message ||
          'Impossible de modifier vos favoris. Réessayez.'
        )
      }
    } finally {
      setUpdatingFavorites((previous) =>
        previous.filter((favoriteId) => favoriteId !== id)
      )
    }
  }

  // Ajouter un produit au panier
  const handleAddToCart = async (product) => {
    const id = Number(product.id)
    const token = localStorage.getItem('auth_token')

    if (!token) {
      navigate('/login')
      return
    }

    if (updatingCart.includes(id)) {
      return
    }

    if (Number(product.stock) <= 0) {
      alert('Ce produit est en rupture de stock.')
      return
    }

    setUpdatingCart((previous) => [...previous, id])

    try {
      await api.post(`/cart/${id}`, {
        quantity: 1,
      })

      window.dispatchEvent(new Event('cart-updated'))

      setAddedToCart((previous) =>
        previous.includes(id) ? previous : [...previous, id]
      )

      alert('Produit ajouté au panier avec succès !')

      setTimeout(() => {
        setAddedToCart((previous) =>
          previous.filter((productId) => productId !== id)
        )
      }, 2000)
    } catch (err) {
      console.error('Erreur ajout panier:', err)

      if (err.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        navigate('/login')
      } else {
        alert(
          err.response?.data?.message ||
          'Impossible d’ajouter ce produit au panier. Réessayez.'
        )
      }
    } finally {
      setUpdatingCart((previous) =>
        previous.filter((productId) => productId !== id)
      )
    }
  }

  return (
    <section className="best-sellers">
      <div className="wrap">

        {/* Titre */}
        <div className="best-sellers-section-title">
          <span></span>
          <h2>Nos meilleures ventes</h2>
          <span></span>
        </div>

        {/* Onglets + catalogue */}
        <div className="best-sellers-heading">
          <div className="best-sellers-tabs">
            <button
              type="button"
              className={activeTab === 'featured' ? 'active' : ''}
              onClick={() => setActiveTab('featured')}
            >
              En vedette
            </button>

            <button
              type="button"
              className={activeTab === 'new' ? 'active' : ''}
              onClick={() => setActiveTab('new')}
            >
              Nouveautés
            </button>

            <button
              type="button"
              className={activeTab === 'promotions' ? 'active' : ''}
              onClick={() => setActiveTab('promotions')}
            >
              Promotions
            </button>
          </div>

          <Link to="/catalogue" className="best-sellers-all">
            Voir tous les produits
            <ArrowRight size={17} />
          </Link>
        </div>

        {/* Chargement */}
        {loading && (
          <p className="best-sellers-message">
            Chargement des produits...
          </p>
        )}

        {/* Erreur */}
        {!loading && error && (
          <p className="best-sellers-message">
            Impossible de charger les produits.
          </p>
        )}

        {/* Aucun produit */}
        {!loading && !error && products.length === 0 && (
          <p className="best-sellers-message">
            Aucun produit disponible pour le moment.
          </p>
        )}

        {/* Liste des produits */}
        {!loading && !error && products.length > 0 && (
          <div className="best-sellers-grid">
            {products.map((product) => {
              const id = Number(product.id)

              const discount = Math.min(
                100,
                Math.max(0, Number(product.discount_percentage) || 0)
              )

              const hasDiscount = discount > 0
              const originalPrice = Number(product.price) || 0

              const finalPrice = hasDiscount
                ? calculateDiscountedPrice(product)
                : originalPrice

              const saving = originalPrice - finalPrice

              const isFavorite = favoriteIds.includes(id)
              const isUpdatingFavorite = updatingFavorites.includes(id)
              const isUpdatingCart = updatingCart.includes(id)
              const isAdded = addedToCart.includes(id)

              return (
                <article className="product-card" key={id}>

                  {/* Image cliquable */}
                  <Link
                    to={`/produit/${id}`}
                    className="product-card-image product-details-link"
                    aria-label={`Voir les détails de ${product.name}`}
                  >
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
                  </Link>

                  {/* Informations produit */}
                  <div className="product-card-content">

                    {/* Nom cliquable */}
                    <Link
                      to={`/produit/${id}`}
                      className="product-details-link product-card-title-link"
                    >
                      <h3>{product.name}</h3>
                    </Link>

                    <span className="product-card-brand">
                      {product.brand || 'Sans marque'}
                    </span>

                    {/* Note */}
                    <div
                      className="product-card-rating"
                      aria-label="Note de démonstration : 4 sur 5"
                    >
                      <span className="stars">★★★★☆</span>
                      <span>(27)</span>
                    </div>

                    {/* Prix */}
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

                    {/* Stock et boutons */}
                    <div className="product-card-footer">
                      <span className="product-stock">
                        {Number(product.stock) > 0
                          ? 'En stock'
                          : 'Rupture de stock'}
                      </span>

                      <div className="product-card-actions">

                        {/* Bouton panier */}
                        <button
                          type="button"
                          className="product-cart-btn"
                          onClick={() => handleAddToCart(product)}
                          disabled={
                            isUpdatingCart || Number(product.stock) <= 0
                          }
                        >
                          {isUpdatingCart ? (
                            <>
                              <ShoppingCart size={16} />
                              Ajout...
                            </>
                          ) : isAdded ? (
                            <>
                              <Check size={16} />
                              Ajouté
                            </>
                          ) : (
                            <>
                              <ShoppingCart size={16} />
                              Ajouter au panier
                            </>
                          )}
                        </button>

                        {/* Bouton favori */}
                        <button
                          type="button"
                          className={`product-favorite-btn-card ${
                            isFavorite ? 'active' : ''
                          }`}
                          onClick={() => handleFavorite(id)}
                          disabled={isUpdatingFavorite}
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
                            size={19}
                            fill={isFavorite ? '#e51d3f' : 'none'}
                            color={isFavorite ? '#e51d3f' : 'currentColor'}
                          />
                        </button>

                      </div>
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
