
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import {
  Heart,
  ShoppingCart,
  Check,
  FileText,
  ChevronDown,
} from 'lucide-react'

import api, { fetchFavorites, fetchProducts } from '../services/api'

const priceFormatter = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function formatPrice(value) {
  if (value === null || value === undefined || value === '') {
    return 'Prix non renseigné'
  }

  const price = Number(value)

  if (!Number.isFinite(price)) {
    return 'Prix non renseigné'
  }

  return `${priceFormatter.format(price)} DH`
}

function getProductPrice(product) {
  return Number(product.discounted_price ?? product.price ?? 0)
}

function Catalogue() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [failedImages, setFailedImages] = useState([])
  const hasLoadedProductsRef = useRef(false)

  // Filtres
  const search = searchParams.get('search')?.trim() ?? ''
  const selectedCategory = searchParams.get('category_id') ?? ''
  const selectedSubcategory = searchParams.get('subcategory') ?? ''
  const selectedBrand = searchParams.get('brand') ?? ''
  const maxPrice = searchParams.get('max_price') ?? ''
  const inStockOnly = searchParams.get('in_stock') === '1'

  // Tri
  const [sortOrder, setSortOrder] = useState('relevance')
  const [showSortOptions, setShowSortOptions] = useState(false)

  // Favoris
  const [favoriteIds, setFavoriteIds] = useState([])
  const [updatingFavorites, setUpdatingFavorites] = useState([])

  // Panier
  const [updatingCart, setUpdatingCart] = useState([])
  const [addedToCart, setAddedToCart] = useState([])

  // Charger les produits
  useEffect(() => {
    let active = true

    async function loadProducts() {
      if (hasLoadedProductsRef.current) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }

      setError(null)

      const params = { per_page: 50 }

      if (search) params.search = search
      if (selectedCategory) params.category_id = selectedCategory
      if (selectedSubcategory) params.subcategory = selectedSubcategory
      if (selectedBrand) params.brand = selectedBrand

      try {
        const data = await fetchProducts(params)

        if (!active) return

        const productList = Array.isArray(data)
          ? data
          : Array.isArray(data?.data)
            ? data.data
            : Array.isArray(data?.data?.data)
              ? data.data.data
              : []

        setProducts(productList)
        setFailedImages([])
        hasLoadedProductsRef.current = true
      } catch (error) {
        console.error('Erreur chargement produits:', error)

        if (active) {
          setError(
            'Impossible de charger les produits. Vérifiez que l’API Laravel est accessible.'
          )
        }
      } finally {
        if (active) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    loadProducts()

    return () => {
      active = false
    }
  }, [search, selectedCategory, selectedSubcategory, selectedBrand])

  // Filtrer et trier les produits
  const displayedProducts = useMemo(() => {
    let result = [...products]

    if (maxPrice !== '') {
      result = result.filter(
        (product) => getProductPrice(product) <= Number(maxPrice)
      )
    }

    if (inStockOnly) {
      result = result.filter(
        (product) => Number(product.stock) > 0
      )
    }

    if (sortOrder === 'price-asc') {
      result.sort(
        (a, b) => getProductPrice(a) - getProductPrice(b)
      )
    }

    if (sortOrder === 'price-desc') {
      result.sort(
        (a, b) => getProductPrice(b) - getProductPrice(a)
      )
    }

    if (sortOrder === 'rating') {
      result.sort(
        (a, b) =>
          Number(b.average_rating ?? b.rating ?? 0) -
          Number(a.average_rating ?? a.rating ?? 0)
      )
    }

    return result
  }, [products, maxPrice, inStockOnly, sortOrder])

  // Charger les favoris
  useEffect(() => {
    let active = true

    async function loadFavorites() {
      const token = localStorage.getItem('auth_token')

      if (!token) {
        setFavoriteIds([])
        return
      }

      try {
        const data = await fetchFavorites()

        const favorites = Array.isArray(data?.data)
          ? data.data
          : Array.isArray(data)
            ? data
            : []

        if (active) {
          const ids = favorites
            .map((item) =>
              Number(item.product_id ?? item.product?.id ?? item.id)
            )
            .filter((id) => Number.isFinite(id))

          setFavoriteIds(ids)
        }
      } catch (error) {
        console.error('Erreur chargement favoris:', error)

        if (error.response?.status === 401 && active) {
          setFavoriteIds([])
        }
      }
    }

    loadFavorites()

    return () => {
      active = false
    }
  }, [])

  // Ouvrir les détails du produit
  function openProductDetails(productId) {
    navigate(`/produit/${productId}`)
  }

  // Vérifier la connexion
  function requireLogin() {
    if (!localStorage.getItem('auth_token')) {
      navigate('/login')
      return false
    }

    return true
  }

  // Gérer les favoris
  async function handleFavorite(product) {
    if (!requireLogin()) return

    const productId = Number(product.id)

    if (updatingFavorites.includes(productId)) return

    setUpdatingFavorites((previous) => [...previous, productId])

    const isFavorite = favoriteIds.includes(productId)

    try {
      if (isFavorite) {
        await api.delete(`/favorites/${productId}`)

        setFavoriteIds((previous) =>
          previous.filter((id) => id !== productId)
        )
      } else {
        await api.post(`/favorites/${productId}`)

        setFavoriteIds((previous) =>
          previous.includes(productId)
            ? previous
            : [...previous, productId]
        )
      }

      window.dispatchEvent(new Event('favorites-updated'))
    } catch (error) {
      console.error('Erreur favoris:', error)

      if (error.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        navigate('/login')
      } else {
        alert(
          error.response?.data?.message ||
          'Impossible de modifier les favoris.'
        )
      }
    } finally {
      setUpdatingFavorites((previous) =>
        previous.filter((id) => id !== productId)
      )
    }
  }

  // Ajouter au panier
  async function handleAddToCart(product) {
    if (!requireLogin()) return

    const productId = Number(product.id)

    if (Number(product.stock) <= 0) {
      alert('Ce produit est en rupture de stock.')
      return
    }

    if (updatingCart.includes(productId)) return

    setUpdatingCart((previous) => [...previous, productId])

    try {
      await api.post(`/cart/${productId}`, { quantity: 1 })

      window.dispatchEvent(new Event('cart-updated'))

      setAddedToCart((previous) =>
        previous.includes(productId)
          ? previous
          : [...previous, productId]
      )

      alert('Produit ajouté au panier avec succès !')

      setTimeout(() => {
        setAddedToCart((previous) =>
          previous.filter((id) => id !== productId)
        )
      }, 2000)
    } catch (error) {
      console.error('Erreur ajout panier:', error)

      if (error.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        navigate('/login')
      } else {
        alert(
          error.response?.data?.message ||
          'Impossible d’ajouter ce produit au panier.'
        )
      }
    } finally {
      setUpdatingCart((previous) =>
        previous.filter((id) => id !== productId)
      )
    }
  }

  // Gestion des images
  function handleImageError(productId) {
    setFailedImages((previous) =>
      previous.includes(productId)
        ? previous
        : [...previous, productId]
    )
  }

  // Navigation clavier pour ouvrir les détails
  function handleDetailsKeyDown(event, productId) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openProductDetails(productId)
    }
  }

  // Options de tri
  const sortLabels = {
    relevance: 'Trier par pertinence',
    'price-asc': 'Trier par prix croissant',
    'price-desc': 'Trier par prix décroissant',
    rating: 'Trier par mieux notés',
  }

  return (
    <>
      {/* Titre */}
      <div className="catalogue-head">
        <h1>Tous les produits</h1>

        {!loading && !error && (
          <span className="catalogue-count">
            {displayedProducts.length} produit(s)
          </span>
        )}
      </div>

      {/* Barre de tri */}
      <div className="catalogue-main-toolbar">
        <div className="catalogue-sort">
          <div className="sort-dropdown">
            <button
              type="button"
              className="sort-dropdown-trigger"
              onClick={() =>
                setShowSortOptions((previous) => !previous)
              }
              aria-expanded={showSortOptions}
            >
              <span>{sortLabels[sortOrder]}</span>
              <ChevronDown size={16} />
            </button>

            {showSortOptions && (
              <div className="sort-dropdown-menu">
                <button
                  type="button"
                  className={sortOrder === 'relevance' ? 'active' : ''}
                  onClick={() => {
                    setSortOrder('relevance')
                    setShowSortOptions(false)
                  }}
                >
                  Pertinence
                </button>

                <button
                  type="button"
                  className={sortOrder === 'price-asc' ? 'active' : ''}
                  onClick={() => {
                    setSortOrder('price-asc')
                    setShowSortOptions(false)
                  }}
                >
                  Prix croissant
                </button>

                <button
                  type="button"
                  className={sortOrder === 'price-desc' ? 'active' : ''}
                  onClick={() => {
                    setSortOrder('price-desc')
                    setShowSortOptions(false)
                  }}
                >
                  Prix décroissant
                </button>

                <button
                  type="button"
                  className={sortOrder === 'rating' ? 'active' : ''}
                  onClick={() => {
                    setSortOrder('rating')
                    setShowSortOptions(false)
                  }}
                >
                  Mieux notés
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Chargement */}
      {loading && (
        <div className="catalogue-status" role="status">
          <p>Chargement du catalogue…</p>
        </div>
      )}

      {refreshing && (
        <div className="catalogue-status catalogue-refreshing" role="status">
          <p>Mise à jour du catalogue…</p>
        </div>
      )}

      {/* Erreur */}
      {!loading && error && (
        <div className="catalogue-status" role="alert">
          <h2>Catalogue indisponible</h2>
          <p>{error}</p>

          <button
            type="button"
            className="btn"
            onClick={() => navigate('/')}
          >
            Retour à l’accueil
          </button>
        </div>
      )}

      {/* Aucun produit */}
      {!loading && !error && displayedProducts.length === 0 && (
        <div className="catalogue-status">
          <h2>Aucun produit trouvé</h2>

          <p>
            Cette pièce n’est pas en ligne ?
            Nos conseillers la recherchent pour vous.
          </p>

          <button
            type="button"
            className="catalogue-quote-btn"
            onClick={() =>
              alert('Contactez nos conseillers pour demander un devis.')
            }
          >
            <FileText size={18} />
            Demander un devis
          </button>
        </div>
      )}

      {/* Produits */}
      {!loading && displayedProducts.length > 0 && (
        <div className="product-grid">
          {displayedProducts.map((product) => {
            const stock = Number(product.stock)
            const inStock = stock > 0
            const productId = Number(product.id)

            const isFavorite = favoriteIds.includes(productId)
            const isUpdatingFavorite =
              updatingFavorites.includes(productId)
            const isUpdatingCart =
              updatingCart.includes(productId)
            const isAdded = addedToCart.includes(productId)

            const imageUrl = product.image_url || null
            const imageFailed = failedImages.includes(productId)

            return (
              <article className="product-card" key={product.id}>
                {/* Image cliquable */}
                <div
                  className="product-card-media"
                  role="link"
                  tabIndex={0}
                  aria-label={`Voir les détails de ${product.name}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => openProductDetails(product.id)}
                  onKeyDown={(event) =>
                    handleDetailsKeyDown(event, product.id)
                  }
                >
                  {imageUrl && !imageFailed ? (
                    <img
                      src={imageUrl}
                      alt={product.name}
                      loading="lazy"
                      onError={() => handleImageError(productId)}
                    />
                  ) : (
                    <span className="product-card-placeholder">
                      Image non disponible
                    </span>
                  )}
                </div>

                <div className="product-card-body">
                  <span className="product-card-category">
                    {product.subcategory ||
                      product.category?.name ||
                      'Catégorie non renseignée'}
                  </span>

                  {/* Nom cliquable */}
                  <h2
                    className="product-card-name"
                    role="link"
                    tabIndex={0}
                    aria-label={`Voir les détails de ${product.name}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => openProductDetails(product.id)}
                    onKeyDown={(event) =>
                      handleDetailsKeyDown(event, product.id)
                    }
                  >
                    {product.name}
                  </h2>

                  <span className="product-card-brand">
                    {product.brand || 'Marque non renseignée'}
                  </span>

                  <div className="product-card-rating">
                    <span className="rating-stars">★★★★☆</span>
                    <span className="rating-count">Avis</span>
                  </div>

                  {product.reference && (
                    <span className="product-card-reference">
                      Réf. : {product.reference}
                    </span>
                  )}

                  <div className="product-card-footer">
                    <span className="product-card-price">
                      {formatPrice(
                        product.discounted_price ?? product.price
                      )}
                    </span>

                    <span
                      className={`product-card-stock${inStock ? '' : ' is-out'}`}
                    >
                      {inStock
                        ? `Stock : ${stock}`
                        : 'Rupture de stock'}
                    </span>
                  </div>

                  <div className="catalogue-product-actions">
                    <button
                      type="button"
                      className="catalogue-add-cart-btn"
                      onClick={() => handleAddToCart(product)}
                      disabled={!inStock || isUpdatingCart}
                    >
                      {isUpdatingCart ? (
                        'Ajout...'
                      ) : isAdded ? (
                        <>
                          <Check size={17} />
                          Ajouté
                        </>
                      ) : (
                        <>
                          <ShoppingCart size={17} />
                          Ajouter au panier
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className={`catalogue-favorite-btn ${
                        isFavorite ? 'active' : ''
                      }`}
                      onClick={() => handleFavorite(product)}
                      disabled={isUpdatingFavorite}
                      aria-label={
                        isFavorite
                          ? 'Retirer des favoris'
                          : 'Ajouter aux favoris'
                      }
                      title={
                        isFavorite
                          ? 'Retirer des favoris'
                          : 'Ajouter aux favoris'
                      }
                    >
                      <Heart
                        size={19}
                        fill={isFavorite ? '#e51d3f' : 'none'}
                        color={isFavorite ? '#e51d3f' : '#999'}
                      />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}

export default Catalogue
