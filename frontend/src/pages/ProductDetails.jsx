
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import {
  Heart,
  ShoppingCart,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  Truck,
  RotateCcw,
  Minus,
  Plus,
  Check,
  Package,
  ArrowLeft,
  ArrowRight,
  ZoomIn,
  DraftingCompass,
  Headset,
  Star,
  MapPin,
  Clock,
  Award,
  MessageCircle,
  Sprout,
  Tractor,
  Fuel,
} from 'lucide-react'

import api, {
  fetchFavorites,
  fetchProduct,
  fetchProducts,
} from '../services/api'
import './ProductDetails.css'

const API_STORAGE_URL = 'http://127.0.0.1:8000/storage/'

function getImageUrl(image) {
  if (!image || typeof image !== 'string') return ''
  if (/^https?:\/\//i.test(image)) return image

  return `${API_STORAGE_URL}${image.replace(/^\/+/, '')}`
}

function formatPrice(value) {
  const price = Number(value ?? 0)

  return new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: 2,
  }).format(Number.isFinite(price) ? price : 0)
}

function formatDate(date) {
  if (!date) return ''

  const parsedDate = new Date(date)

  if (Number.isNaN(parsedDate.getTime())) return ''

  return parsedDate.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

function getArray(data) {
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.data)) return data.data
  if (Array.isArray(data?.items)) return data.items

  return []
}

function Stars({ rating = 0, size = 17 }) {
  const value = Math.min(5, Math.max(0, Number(rating || 0)))

  return (
    <span className="pd-stars" aria-label={`${value} sur 5`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          fill={star <= Math.round(value) ? 'currentColor' : 'none'}
        />
      ))}
    </span>
  )
}

function ProductDetails() {
  const { id } = useParams()
  const navigate = useNavigate()
  const token = localStorage.getItem('auth_token')

  const [product, setProduct] = useState(null)
  const [similarProducts, setSimilarProducts] = useState([])
  const [storeReviews, setStoreReviews] = useState([])
  const [storeSummary, setStoreSummary] = useState(null)

  const [loading, setLoading] = useState(true)
  const [storeReviewsLoading, setStoreReviewsLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedImage, setSelectedImage] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [isFavorite, setIsFavorite] = useState(false)
  const [addingToCart, setAddingToCart] = useState(false)
  const [message, setMessage] = useState('')
  const [zoomOpen, setZoomOpen] = useState(false)

  const [showCustomizationDetails, setShowCustomizationDetails] = useState(false)

  const [activeReviewTab, setActiveReviewTab] = useState('store')
  const [reviewFilter, setReviewFilter] = useState('all')
  const [reviewSort, setReviewSort] = useState('latest')
  const [showAllReviews, setShowAllReviews] = useState(false)

  // Demande de prix par variante
  const [selectedVariantId, setSelectedVariantId] = useState('')
  const [requestQuantity, setRequestQuantity] = useState(1)
  const [sendingRequest, setSendingRequest] = useState(false)
  const [requestMessage, setRequestMessage] = useState('')

  const galleryImages = useMemo(() => {
    if (!product) return []

    const extraImages = Array.isArray(product.images)
      ? product.images
          .slice()
          .sort(
            (a, b) =>
              Number(a.sort_order || 0) -
              Number(b.sort_order || 0)
          )
          .map((image) =>
            getImageUrl(image.image_url || image.image || image.path)
          )
      : []

    return [
      getImageUrl(product.image_url || product.image),
      ...extraImages,
    ]
      .filter(Boolean)
      .filter((image, index, array) => array.indexOf(image) === index)
      .slice(0, 4)
  }, [product])

  useEffect(() => {
    let cancelled = false

    async function loadProduct() {
      try {
        setLoading(true)
        setError('')
        setProduct(null)
        setSimilarProducts([])
        setQuantity(1)
        setMessage('')
        setSelectedImage('')
        setIsFavorite(false)
        setShowCustomizationDetails(false)

        setSelectedVariantId('')
        setRequestQuantity(1)
        setRequestMessage('')

        const response = await fetchProduct(id)
        const data = response?.data ?? response

        if (!data?.id) {
          throw new Error('Produit introuvable')
        }

        if (cancelled) return

        setProduct(data)

        const mainImage = getImageUrl(data.image_url || data.image)

        const extraImages = Array.isArray(data.images)
          ? data.images
              .slice()
              .sort(
                (a, b) =>
                  Number(a.sort_order || 0) -
                  Number(b.sort_order || 0)
              )
              .map((image) =>
                getImageUrl(
                  image.image_url || image.image || image.path
                )
              )
          : []

        setSelectedImage(
          [mainImage, ...extraImages].filter(Boolean)[0] || ''
        )

        const secondaryRequests = []

        if (token) {
          secondaryRequests.push(
            fetchFavorites()
              .then((favoritesPayload) => {
                const favoritesData =
                  favoritesPayload?.data ?? favoritesPayload

                const favorites = getArray(
                  favoritesData?.favorites ?? favoritesData
                )

                if (!cancelled) {
                  setIsFavorite(
                    favorites.some((item) => {
                      const favoriteProductId =
                        item.product_id ??
                        item.product?.id ??
                        item.id

                      return (
                        Number(favoriteProductId) === Number(data.id)
                      )
                    })
                  )
                }
              })
              .catch((err) => {
                console.error('Erreur favoris :', err)

                if (!cancelled) setIsFavorite(false)
              })
          )
        }

        if (data.category_id) {
          secondaryRequests.push(
            fetchProducts({
              category_id: data.category_id,
              per_page: 8,
            })
              .then((similarPayload) => {
                const similarData =
                  similarPayload?.data ?? similarPayload

                const products = getArray(similarData)

                if (!cancelled) {
                  setSimilarProducts(
                    products
                      .filter(
                        (item) => Number(item.id) !== Number(data.id)
                      )
                      .slice(0, 4)
                  )
                }
              })
              .catch((err) => {
                console.error('Erreur produits similaires :', err)
              })
          )
        }

        await Promise.all(secondaryRequests)
      } catch (err) {
        console.error('Erreur chargement produit :', err)

        if (!cancelled) {
          setError(
            'Impossible de charger les informations du produit.'
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadProduct()

    return () => {
      cancelled = true
    }
  }, [id, token])

  useEffect(() => {
    let cancelled = false

    async function loadStoreReviews() {
      try {
        setStoreReviewsLoading(true)

        const response = await api.get('/store-reviews', {
          params: {
            per_page: 10,
            sort: reviewSort,
          },
        })

        const result = response.data || {}

        const reviewsData = getArray(
          result.reviews ?? result.data
        )

        if (!cancelled) {
          setStoreReviews(reviewsData)
          setStoreSummary(result.summary || null)
        }
      } catch (err) {
        console.error('Erreur avis boutique :', err)

        if (!cancelled) {
          setStoreReviews([])
          setStoreSummary(null)
        }
      } finally {
        if (!cancelled) setStoreReviewsLoading(false)
      }
    }

    loadStoreReviews()

    return () => {
      cancelled = true
    }
  }, [reviewSort])

  const price = Number(product?.price || 0)

  const discount = Math.min(
    100,
    Math.max(0, Number(product?.discount_percentage || 0))
  )

  const discountedPrice = Number(
    product?.discounted_price ??
    price * (1 - discount / 100)
  )

  const stock = Math.max(0, Number(product?.stock || 0))

  const features = Array.isArray(product?.features)
    ? product.features
    : []

  const services = Array.isArray(product?.services)
    ? product.services.filter((item) => item.is_active !== false)
    : []

  const specifications =
    product?.technical_specs &&
    typeof product.technical_specs === 'object' &&
    !Array.isArray(product.technical_specs)
      ? Object.entries(product.technical_specs)
      : []

  const attributes = Array.isArray(product?.attributes)
    ? product.attributes.filter((item) => item.is_active !== false)
    : []

  const shipping = product?.shipping || null

  const customizations = Array.isArray(product?.customizations)
    ? product.customizations.filter(
        (item) => item.is_available !== false
      )
    : []

  const reviews = Array.isArray(product?.reviews)
    ? product.reviews
    : []

  const descriptionSections = Array.isArray(
    product?.description_sections
  )
    ? product.description_sections
    : Array.isArray(product?.descriptionSections)
      ? product.descriptionSections
      : []

  const reviewsCount = Number(
    product?.reviews_count ?? reviews.length
  )

  const productAverage = reviews.length
    ? reviews.reduce(
        (sum, review) => sum + Number(review.rating || 0),
        0
      ) / reviews.length
    : Number(product?.average_rating ?? product?.rating ?? 0)

  const storeRating = Number(
    storeSummary?.average_rating || 0
  )

  const storeCount = Number(
    storeSummary?.total_reviews ?? storeReviews.length
  )

  const visibleReviews = useMemo(() => {
    let result = [...storeReviews]

    if (reviewFilter !== 'all') {
      result = result.filter(
        (review) =>
          Number(review.rating) === Number(reviewFilter)
      )
    }

    if (reviewSort === 'highest') {
      result.sort(
        (a, b) => Number(b.rating) - Number(a.rating)
      )
    } else if (reviewSort === 'lowest') {
      result.sort(
        (a, b) => Number(a.rating) - Number(b.rating)
      )
    } else {
      result.sort(
        (a, b) =>
          new Date(b.created_at || 0) -
          new Date(a.created_at || 0)
      )
    }

    return showAllReviews ? result : result.slice(0, 5)
  }, [
    storeReviews,
    reviewFilter,
    reviewSort,
    showAllReviews,
  ])

  // Variantes récupérées depuis Laravel
  const variants = Array.isArray(product?.variants)
    ? product.variants.filter(
        (variant) => variant.is_active !== false
      )
    : []

  const hasVariants = variants.length > 0

  const selectedVariant = variants.find(
    (variant) =>
      Number(variant.id) === Number(selectedVariantId)
  )

  const priceTiers = Array.isArray(selectedVariant?.price_tiers)
    ? selectedVariant.price_tiers
    : []

  // Quantité sécurisée pour éviter les valeurs invalides
  const safeRequestQuantity = Math.max(
    1,
    Number(requestQuantity) || 1
  )

  const selectedPriceTier = priceTiers.find((tier) => {
    const minimum = Number(tier.min_quantity || 1)
    const maximum =
      tier.max_quantity == null
        ? null
        : Number(tier.max_quantity)

    return (
      safeRequestQuantity >= minimum &&
      (maximum === null || safeRequestQuantity <= maximum)
    )
  })

  const requestUnitPrice = Number(
    selectedPriceTier?.unit_price || 0
  )

  const requestSubtotal =
    requestUnitPrice * safeRequestQuantity

  function closePriceDrawer() {
    setSelectedVariantId('')
    setRequestQuantity(1)
    setRequestMessage('')
    setSendingRequest(false)
  }

  function requireLogin() {
    if (!localStorage.getItem('auth_token')) {
      navigate('/login')
      return false
    }

    return true
  }

  async function handleFavorite() {
    if (!requireLogin() || !product) return

    try {
      if (isFavorite) {
        await api.delete(`/favorites/${product.id}`)
        setIsFavorite(false)
      } else {
        await api.post(`/favorites/${product.id}`)
        setIsFavorite(true)
      }

      window.dispatchEvent(new Event('favorites-updated'))
      setMessage('')
    } catch (err) {
      console.error('Erreur favoris :', err)

      setMessage(
        err.response?.data?.message ||
        'Impossible de modifier les favoris.'
      )
    }
  }

  async function handleAddToCart(redirect = false) {
    if (!requireLogin()) return
    if (!product || stock <= 0 || addingToCart) return

    if (quantity > stock) {
      setMessage(
        'La quantité demandée dépasse le stock disponible.'
      )
      return
    }

    const minimumQuantity = Math.max(
      1,
      Number(shipping?.minimum_quantity || 1)
    )

    if (quantity < minimumQuantity) {
      setMessage(
        `La quantité minimale pour ce produit est ${minimumQuantity}.`
      )
      return
    }

    try {
      setAddingToCart(true)
      setMessage('')

      await api.post(`/cart/${product.id}`, { quantity })

      window.dispatchEvent(new Event('cart-updated'))
      setMessage('Produit ajouté au panier avec succès !')

      if (redirect) navigate('/panier')
    } catch (err) {
      console.error('Erreur panier :', err)

      setMessage(
        err.response?.data?.message ||
        'Impossible d’ajouter ce produit au panier.'
      )
    } finally {
      setAddingToCart(false)
    }
  }

  // Envoyer une demande de prix
  async function handlePriceRequest() {
    if (!requireLogin()) return

    if (!selectedVariant) {
      setRequestMessage('Veuillez choisir un type.')
      return
    }

    if (!selectedPriceTier) {
      setRequestMessage(
        'Aucun tarif disponible pour cette quantité.'
      )
      return
    }

    try {
      setSendingRequest(true)
      setRequestMessage('')

      await api.post('/price-requests', {
        product_id: product.id,
        product_variant_id: selectedVariant.id,
        quantity: safeRequestQuantity,
      })

      setRequestMessage(
        'Votre demande de prix a été envoyée avec succès !'
      )
    } catch (err) {
      console.error('Erreur demande de prix :', err)

      setRequestMessage(
        err.response?.data?.message ||
        'Impossible d’envoyer votre demande. Veuillez réessayer.'
      )
    } finally {
      setSendingRequest(false)
    }
  }

  // Contacter le fournisseur sur WhatsApp
  function handleDiscussPriceRequest() {
    const phone = product?.supplier?.phone

    if (!phone) {
      setRequestMessage(
        'Les coordonnées du fournisseur ne sont pas disponibles.'
      )
      return
    }

    const whatsappNumber = String(phone).replace(/\D/g, '')

    if (!whatsappNumber) {
      setRequestMessage(
        'Le numéro WhatsApp du fournisseur est invalide.'
      )
      return
    }

    const text = encodeURIComponent(
      `Bonjour, je souhaite avoir des informations sur ${product.name}, ${selectedVariant?.name || ''}, quantité : ${safeRequestQuantity}.`
    )

    window.open(
      `https://wa.me/${whatsappNumber}?text=${text}`,
      '_blank',
      'noopener,noreferrer'
    )
  }

  function renderReview(review, index) {
    const reviewRating = Number(review.rating || 0)

    const customerName =
      review.customer_name ||
      review.user?.name ||
      review.name ||
      'Client'

    return (
      <article
        className="pd-review-card"
        key={review.id || index}
      >
        <div className="pd-review-customer">
          <div className="pd-review-avatar">
            {customerName.charAt(0).toUpperCase()}
          </div>

          <div className="pd-review-customer-info">
            <strong>{customerName}</strong>

            {review.is_verified_purchase && (
              <span className="pd-verified">
                <Check size={13} />
                Achat vérifié
              </span>
            )}
          </div>
        </div>

        <div className="pd-review-body">
          <div className="pd-review-date">
            {formatDate(review.created_at)}
          </div>

          <Stars rating={reviewRating} />

          {review.title && <h4>{review.title}</h4>}

          <p>
            {review.comment ||
              review.content ||
              'Aucun commentaire.'}
          </p>

          {review.service_rating ||
          review.delivery_rating ||
          review.quality_rating ? (
            <div className="pd-review-metrics">
              {review.service_rating && (
                <span>
                  Service : <strong>{review.service_rating}/5</strong>
                </span>
              )}

              {review.delivery_rating && (
                <span>
                  Livraison : <strong>{review.delivery_rating}/5</strong>
                </span>
              )}

              {review.quality_rating && (
                <span>
                  Qualité : <strong>{review.quality_rating}/5</strong>
                </span>
              )}
            </div>
          ) : null}
        </div>
      </article>
    )
  }

  if (loading) {
    return (
      <div className="product-details-state">
        <div className="product-details-loader" />
        <p>Chargement du produit...</p>
      </div>
    )
  }

  if (error || !product) {
    return (
      <div className="product-details-state">
        <Package size={42} />
        <h2>Produit introuvable</h2>
        <p>{error || 'Ce produit n’existe pas.'}</p>

        <Link to="/catalogue" className="details-back-link">
          <ArrowLeft size={16} />
          Retour au catalogue
        </Link>
      </div>
    )
  }

  // Informations spécifiques au pneu Michelin PNEU-001
  const isMichelinPneu =
    String(product.reference || '').toUpperCase() === 'PNEU-001'

  const modelNumber =
    product.model_number || (isMichelinPneu ? 'AGRIBIB' : '')

  const warranty =
    product.warranty || (isMichelinPneu ? '2 ans' : '')

  return (
    <div className="product-details-page">
      <div className="product-details-container">

        <nav className="product-breadcrumb">
          <Link to="/">Accueil</Link>
          <ChevronRight size={15} />
          <Link to="/catalogue">Catalogue</Link>

          {product.category && (
            <>
              <ChevronRight size={15} />
              <Link
                to={`/catalogue?category_id=${product.category_id}`}
              >
                {product.category.name}
              </Link>
            </>
          )}

          <ChevronRight size={15} />
          <span>{product.name}</span>
        </nav>

        <section className="product-showcase-grid">

          {/* Galerie des images */}
          <div className="product-gallery">
            <div className="product-main-image">
              {selectedImage ? (
                <img
                  src={selectedImage}
                  alt={product.name}
                  onError={(event) => {
                    event.currentTarget.style.display = 'none'
                  }}
                />
              ) : (
                <Package size={65} />
              )}

              {discount > 0 && (
                <span className="details-discount">
                  -{discount}%
                </span>
              )}

              {selectedImage && (
                <button
                  type="button"
                  className="product-zoom-button"
                  onClick={() => setZoomOpen(true)}
                >
                  <ZoomIn size={18} />
                  Agrandir
                </button>
              )}
            </div>

            <div className="product-gallery-counter">
              {galleryImages.length} / 4 photos disponibles
            </div>

            {galleryImages.length > 0 && (
              <div className="product-thumbnails">
                {galleryImages.map((image, index) => (
                  <button
                    type="button"
                    key={`${image}-${index}`}
                    className={
                      selectedImage === image
                        ? 'product-thumbnail active'
                        : 'product-thumbnail'
                    }
                    onMouseEnter={() => setSelectedImage(image)}
                    onFocus={() => setSelectedImage(image)}
                    onClick={() => setSelectedImage(image)}
                    aria-label={`Afficher image ${index + 1}`}
                  >
                    <img
                      src={image}
                      alt={`${product.name} ${index + 1}`}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Informations principales */}
          <div className="product-middle-info">
            <div className="details-brand-line">
              {product.brand || 'Marque non renseignée'}

              {product.reference && (
                <>
                  <span className="details-reference-dot">·</span>
                  Réf. {product.reference}
                </>
              )}
            </div>

            <h1>{product.name}</h1>

            {reviewsCount > 0 && (
              <div className="details-rating">
                <Stars rating={productAverage} />
                <strong>{productAverage.toFixed(1)}</strong>
                <span>{reviewsCount} avis</span>
              </div>
            )}

            <div className="middle-price-area">
              {discount > 0 && (
                <span className="details-old-price">
                  {formatPrice(price)} DH
                </span>
              )}

              <div className="details-current-price">
                {formatPrice(discountedPrice)} DH
              </div>

              <span className="details-tva">TVA incluse</span>
            </div>

            <div className="middle-divider" />

            {/* Description */}
            <div className="middle-description">
              <p>
                {product.description ||
                  'Aucune description disponible pour ce produit.'}
              </p>
            </div>

            {/* Caractéristiques */}
            {features.length > 0 && (
              <ul className="middle-features">
                {features.map((feature, index) => (
                  <li key={index}>
                    <Check size={19} />
                    <span>
                      {typeof feature === 'string'
                        ? feature
                        : feature.label || feature.name || ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {/* Choix des variantes */}
            {hasVariants && (
              <div className="pd-variants">
                <h3>Choisissez votre type</h3>

                <div className="pd-variant-options">
                  {variants.map((variant) => (
                    <button
                      type="button"
                      key={variant.id}
                      className={
                        Number(selectedVariantId) === Number(variant.id)
                          ? 'pd-variant-button active'
                          : 'pd-variant-button'
                      }
                      onClick={() => {
                        setSelectedVariantId(String(variant.id))
                        setRequestQuantity(1)
                        setRequestMessage('')
                      }}
                    >
                      {variant.name}
                    </button>
                  ))}
                </div>

                {selectedVariant && (
                  <p className="pd-selected-variant">
                    Type sélectionné :
                    <strong>{selectedVariant.name}</strong>

                    {selectedVariant.model_number && (
                      <span> — {selectedVariant.model_number}</span>
                    )}
                  </p>
                )}
              </div>
            )}

            {/* Informations complémentaires */}
            {(modelNumber ||
              warranty ||
              product.brand ||
              product.reference) && (
              <div className="middle-product-details">
                {modelNumber && (
                  <div className="middle-detail-line">
                    <span>Numéro de modèle</span>
                    <strong>{modelNumber}</strong>
                  </div>
                )}

                {warranty && (
                  <div className="middle-detail-line">
                    <span>Garantie constructeur</span>
                    <strong>{warranty}</strong>
                  </div>
                )}

                {product.brand && (
                  <div className="middle-detail-line">
                    <span>Marque</span>
                    <strong>{product.brand}</strong>
                  </div>
                )}

                {product.reference && (
                  <div className="middle-detail-line">
                    <span>Référence produit</span>
                    <strong>{product.reference}</strong>
                  </div>
                )}
              </div>
            )}

            {/* Lien vers les caractéristiques */}
            {(specifications.length > 0 || attributes.length > 0) && (
              <a href="#attributes" className="middle-spec-link">
                Consulter les caractéristiques du produit
                <ArrowRight size={16} />
              </a>
            )}
          </div>

          {/* Colonne droite : carte d'achat originale */}
          <div className="product-right-column">
            <aside className="product-purchase-card">
              <div className="purchase-price">
                {formatPrice(discountedPrice)} DH
              </div>

              {discount > 0 && (
                <div className="purchase-old-price">
                  {formatPrice(price)} DH
                </div>
              )}

              <p className="purchase-delivery">
                {shipping?.delivery_information ||
                  'Livraison selon votre adresse'}
              </p>

              <div className="purchase-stock">
                {stock > 0 ? (
                  <>
                    <span className="stock-dot" />
                    En stock ({stock} disponible{stock > 1 ? 's' : ''})
                  </>
                ) : (
                  <span className="stock-unavailable">
                    Rupture de stock
                  </span>
                )}
              </div>

              {modelNumber && (
                <div className="purchase-model">
                  Modèle :
                  <strong>{modelNumber}</strong>
                </div>
              )}

              {warranty && (
                <div className="purchase-warranty">
                  <ShieldCheck size={17} />
                  Garantie : {warranty}
                </div>
              )}

              <div className="purchase-quantity">
                <button
                  type="button"
                  onClick={() =>
                    setQuantity((current) => Math.max(1, current - 1))
                  }
                  disabled={quantity <= 1}
                  aria-label="Diminuer la quantité"
                >
                  <Minus size={17} />
                </button>

                <span>{quantity}</span>

                <button
                  type="button"
                  onClick={() =>
                    setQuantity((current) =>
                      Math.min(stock, current + 1)
                    )
                  }
                  disabled={quantity >= stock || stock <= 0}
                  aria-label="Augmenter la quantité"
                >
                  <Plus size={17} />
                </button>
              </div>

              <button
                type="button"
                className="purchase-cart-button"
                onClick={() => handleAddToCart(false)}
                disabled={stock <= 0 || addingToCart}
              >
                <ShoppingCart size={19} />
                {addingToCart ? 'Ajout...' : 'Ajouter au panier'}
              </button>

              <button
                type="button"
                className="purchase-buy-button"
                onClick={() => handleAddToCart(true)}
                disabled={stock <= 0 || addingToCart}
              >
                Acheter maintenant
              </button>

              <button
                type="button"
                className={
                  isFavorite
                    ? 'purchase-favorite-button active'
                    : 'purchase-favorite-button'
                }
                onClick={handleFavorite}
              >
                <Heart
                  size={19}
                  fill={isFavorite ? 'currentColor' : 'none'}
                />
                {isFavorite
                  ? 'Retirer des favoris'
                  : 'Ajouter aux favoris'}
              </button>

              {message && (
                <p className="details-message">{message}</p>
              )}

              <div className="purchase-separator" />

              <div className="purchase-seller">
                Expédié et vendu par
                <strong>
                  {product.supplier?.name || 'Laalej Agricole'}
                </strong>
              </div>

              <div className="purchase-services">
                <div>
                  <Truck size={18} />
                  <span>Livraison selon disponibilité</span>
                </div>

                <div>
                  <ShieldCheck size={18} />
                  <span>Paiement sécurisé</span>
                </div>

                <div>
                  <RotateCcw size={18} />
                  <span>Service client</span>
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* Navigation des sections */}
        <nav className="details-section-nav">
          <a href="#service">Service</a>
          <a href="#attributes">Attribut</a>
          <a href="#shipping">Livraison</a>
          <a href="#customizations">Personnalisation</a>
          <a href="#reviews">Avis</a>
          <a href="#supplier">Fournisseur</a>
          <a href="#description">Description</a>
        </nav>

        {/* SERVICE */}
        <section className="pd-section" id="service">
          <h2>Service</h2>

          {services.length > 0 ? (
            <div className="pd-service-list">
              {services.map((service, index) => {
                const ServiceIcon =
                  index === 0
                    ? ShieldCheck
                    : index === 1
                      ? DraftingCompass
                      : Headset

                return (
                  <div
                    className="pd-service-row"
                    key={service.id || index}
                  >
                    <span className="pd-service-svg">
                      <ServiceIcon size={25} strokeWidth={1.8} />
                    </span>

                    <div>
                      <strong>
                        {service.name || service.title || 'Service'}
                      </strong>

                      {service.description && (
                        <p>{service.description}</p>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="pd-empty">
              Aucun service renseigné pour ce produit.
            </p>
          )}
        </section>

        {/* CARACTÉRISTIQUES */}
        <section className="pd-section" id="attributes">
          <h2>Caractéristiques du produit</h2>

          {attributes.length > 0 ? (
            <div className="pd-attributes-table-wrap">
              <table className="pd-attributes-table">
                <tbody>
                  {Array.from(
                    { length: Math.ceil(attributes.length / 2) },
                    (_, rowIndex) => {
                      const first = attributes[rowIndex * 2]
                      const second = attributes[rowIndex * 2 + 1]

                      return (
                        <tr key={rowIndex}>
                          <th>{first?.name}</th>
                          <td>
                            {first?.value || '—'}
                            {first?.unit ? ` ${first.unit}` : ''}
                          </td>

                          {second ? (
                            <>
                              <th>{second.name}</th>
                              <td>
                                {second.value || '—'}
                                {second.unit ? ` ${second.unit}` : ''}
                              </td>
                            </>
                          ) : (
                            <>
                              <th />
                              <td />
                            </>
                          )}
                        </tr>
                      )
                    }
                  )}
                </tbody>
              </table>
            </div>
          ) : specifications.length > 0 ? (
            <div className="pd-attributes-table-wrap">
              <table className="pd-attributes-table">
                <tbody>
                  {Array.from(
                    { length: Math.ceil(specifications.length / 2) },
                    (_, rowIndex) => {
                      const first = specifications[rowIndex * 2]
                      const second = specifications[rowIndex * 2 + 1]

                      return (
                        <tr key={rowIndex}>
                          <th>
                            {first?.[0].replaceAll('_', ' ')}
                          </th>
                          <td>{String(first?.[1] ?? '—')}</td>

                          <th>
                            {second?.[0].replaceAll('_', ' ') || ''}
                          </th>
                          <td>
                            {second ? String(second[1] ?? '—') : ''}
                          </td>
                        </tr>
                      )
                    }
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pd-empty">
              Aucune caractéristique renseignée pour ce produit.
            </p>
          )}
        </section>

        {/* LIVRAISON */}
        <section className="pd-section" id="shipping">
          <h2>Emballage et livraison</h2>

          {shipping ? (
            <div className="pd-shipping-grid">
              <div className="pd-shipping-item">
                <Package size={22} />
                <span>Unités de vente</span>
                <strong>
                  {shipping.sales_unit || 'Non renseigné'}
                </strong>
              </div>

              <div className="pd-shipping-item">
                <Package size={22} />
                <span>Quantité minimale</span>
                <strong>
                  {shipping.minimum_quantity ?? 1}
                </strong>
              </div>

              <div className="pd-shipping-item">
                <Truck size={22} />
                <span>Type d'emballage</span>
                <strong>
                  {shipping.packaging_type || 'Non renseigné'}
                </strong>
              </div>

              <div className="pd-shipping-item">
                <Clock size={22} />
                <span>Délai de préparation</span>
                <strong>
                  {shipping.preparation_time_days !== null &&
                  shipping.preparation_time_days !== undefined
                    ? `${shipping.preparation_time_days} jour(s)`
                    : 'Non renseigné'}
                </strong>
              </div>

              {shipping.packaging_description && (
                <div className="pd-shipping-description">
                  <strong>Description de l'emballage</strong>
                  <p>{shipping.packaging_description}</p>
                </div>
              )}

              {shipping.delivery_information && (
                <div className="pd-shipping-description">
                  <strong>Informations de livraison</strong>
                  <p>{shipping.delivery_information}</p>
                </div>
              )}
            </div>
          ) : (
            <p className="pd-empty">
              Les informations d'emballage et de livraison ne sont pas encore disponibles.
            </p>
          )}
        </section>

        {/* PERSONNALISATION */}
        <section className="pd-section" id="customizations">
          <div className="pd-section-heading">
            <h2>Options de personnalisation</h2>
          </div>

          <div className="pd-customization-list">
            {customizations.length > 0 ? (
              customizations.map((option, index) => (
                <div
                  className="pd-customization-item"
                  key={option.id || index}
                >
                  <div className="pd-customization-info">
                    <h3>{option.title || option.name}</h3>

                    <p>
                      + à partir de{' '}
                      {Number(option.additional_price) > 0
                        ? `${formatPrice(option.additional_price)} DH`
                        : 'sur demande'}
                    </p>

                    <span>
                      Commande minimale : {option.minimum_quantity || 1}{' '}
                      {Number(option.minimum_quantity || 1) > 1
                        ? 'jeux'
                        : 'jeu'}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <p className="pd-empty-message">
                Aucune option de personnalisation disponible pour ce produit.
              </p>
            )}
          </div>

          {customizations.length > 0 && (
            <div className="pd-customization-actions">
              <button
                type="button"
                className="pd-customization-details"
                onClick={() => {
                  setShowCustomizationDetails((previous) => !previous)
                }}
              >
                {showCustomizationDetails
                  ? 'Masquer les détails'
                  : 'Afficher les détails'}

                <ChevronDown
                  size={16}
                  className={
                    showCustomizationDetails ? 'pd-chevron-open' : ''
                  }
                />
              </button>

              <button
                type="button"
                className="pd-discuss-online"
                onClick={() => {
                  const phone = product?.supplier?.phone

                  if (phone) {
                    const whatsappNumber = String(phone).replace(/\D/g, '')

                    window.open(
                      `https://wa.me/${whatsappNumber}`,
                      '_blank',
                      'noopener,noreferrer'
                    )
                  } else {
                    setMessage(
                      'Les coordonnées du fournisseur ne sont pas disponibles pour le moment.'
                    )
                  }
                }}
              >
                <MessageCircle size={17} />
                Discuter en ligne
              </button>
            </div>
          )}

          {showCustomizationDetails && customizations.length > 0 && (
            <div className="pd-customization-expanded">
              {customizations.map((option, index) => (
                <div key={option.id || index}>
                  <h4>{option.title || option.name}</h4>
                  <p>
                    {option.description ||
                      'Détails disponibles sur demande auprès du fournisseur.'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* AVIS */}
        <section className="pd-section" id="reviews">
          <h2>Donnez votre avis</h2>

          <div className="pd-review-tabs">
            <button
              type="button"
              className={
                activeReviewTab === 'product' ? 'active' : ''
              }
              onClick={() => setActiveReviewTab('product')}
            >
              Avis sur les produits ({reviewsCount})
            </button>

            <button
              type="button"
              className={
                activeReviewTab === 'store' ? 'active' : ''
              }
              onClick={() => setActiveReviewTab('store')}
            >
              Avis sur la boutique ({storeCount})
            </button>
          </div>

          {activeReviewTab === 'product' ? (
            <div className="pd-review-content">
              <div className="pd-rating-summary">
                <strong className="pd-rating-number">
                  {reviewsCount > 0
                    ? productAverage.toFixed(1)
                    : '—'}
                </strong>

                <div>
                  <Stars rating={productAverage} size={22} />
                  <span>
                    {reviewsCount > 0
                      ? `Basé sur ${reviewsCount} avis sur ce produit`
                      : 'Pas encore de note pour ce produit'}
                  </span>
                </div>
              </div>

              {reviews.length > 0 ? (
                <div className="pd-review-list">
                  {reviews.map(renderReview)}
                </div>
              ) : (
                <p className="pd-empty">
                  Aucun avis sur ce produit pour le moment.
                </p>
              )}
            </div>
          ) : (
            <div className="pd-review-content">
              {storeReviewsLoading ? (
                <p className="pd-empty">
                  Chargement des avis...
                </p>
              ) : (
                <>
                  <div className="pd-rating-summary">
                    <strong className="pd-rating-number">
                      {storeCount > 0
                        ? storeRating.toFixed(1)
                        : '—'}
                    </strong>

                    <div>
                      <Stars rating={storeRating} size={22} />

                      <strong className="pd-rating-label">
                        {storeRating >= 4.5
                          ? 'Très satisfait'
                          : storeRating >= 3.5
                            ? 'Satisfait'
                            : storeRating > 0
                              ? 'Avis des clients'
                              : 'Pas encore de note'}
                      </strong>

                      <span>
                        Basé sur {storeCount} avis
                      </span>
                    </div>
                  </div>

                  <div className="pd-review-metrics-summary">
                    {storeSummary?.average_service != null && (
                      <span>
                        Service{' '}
                        <strong>
                          {Number(
                            storeSummary.average_service
                          ).toFixed(1)}
                        </strong>
                      </span>
                    )}

                    {storeSummary?.average_delivery != null && (
                      <span>
                        Livraison{' '}
                        <strong>
                          {Number(
                            storeSummary.average_delivery
                          ).toFixed(1)}
                        </strong>
                      </span>
                    )}

                    {storeSummary?.average_quality != null && (
                      <span>
                        Qualité{' '}
                        <strong>
                          {Number(
                            storeSummary.average_quality
                          ).toFixed(1)}
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="pd-review-toolbar">
                    <div className="pd-review-rating-filters">
                      <button
                        type="button"
                        className={
                          reviewFilter === 'all' ? 'active' : ''
                        }
                        onClick={() => setReviewFilter('all')}
                      >
                        Tous
                      </button>

                      {[5, 4, 3, 2, 1].map((value) => (
                        <button
                          type="button"
                          key={value}
                          className={
                            Number(reviewFilter) === value
                              ? 'active'
                              : ''
                          }
                          onClick={() =>
                            setReviewFilter(String(value))
                          }
                        >
                          {value}{' '}
                          <Star size={13} fill="currentColor" />
                        </button>
                      ))}
                    </div>

                    <label className="pd-review-sort">
                      Trier par

                      <select
                        value={reviewSort}
                        onChange={(event) =>
                          setReviewSort(event.target.value)
                        }
                      >
                        <option value="latest">
                          Les plus récents
                        </option>
                        <option value="highest">
                          Meilleures notes
                        </option>
                        <option value="lowest">
                          Notes les plus basses
                        </option>
                      </select>
                    </label>
                  </div>

                  {visibleReviews.length > 0 ? (
                    <>
                      <div className="pd-review-list">
                        {visibleReviews.map(renderReview)}
                      </div>

                      {storeReviews.length > 5 && (
                        <button
                          type="button"
                          className="pd-show-reviews"
                          onClick={() =>
                            setShowAllReviews((value) => !value)
                          }
                        >
                          {showAllReviews
                            ? 'Afficher moins'
                            : 'Tout afficher'}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="pd-empty">
                      Aucun avis ne correspond à ce filtre.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        {/* FOURNISSEUR */}
        <section className="pd-section" id="supplier">
          <h2>Profil du fournisseur</h2>

          <div className="pd-supplier-card">
            <div className="pd-supplier-logo">LA</div>

            <div className="pd-supplier-main">
              <div className="pd-supplier-heading">
                <h3>Laalej Agricole Maroc</h3>

                <span className="pd-supplier-badge">
                  <ShieldCheck size={15} />
                  Fournisseur professionnel
                </span>
              </div>

              <p className="pd-supplier-description">
                Distributeur & Importateur agréé de pièces agricoles,
                hydrauliques et industrielles depuis plus de 25 ans.
              </p>

              <div className="pd-supplier-details">
                <div className="pd-supplier-detail">
                  <MapPin size={18} />
                  <span>
                    <strong>Dépôts :</strong>
                    Casablanca & Meknès
                  </span>
                </div>

                <div className="pd-supplier-detail">
                  <Award size={18} />
                  <span>
                    <strong>Taux de satisfaction :</strong>
                    98.6%
                  </span>
                </div>

                <div className="pd-supplier-detail">
                  <Clock size={18} />
                  <span>
                    <strong>Temps de réponse moyen :</strong>
                    &lt; 2 heures
                  </span>
                </div>

                <div className="pd-supplier-detail">
                  <ShieldCheck size={18} />
                  <span>
                    <strong>Garantie origine :</strong>
                    100% pièces constructeurs certifiées
                  </span>
                </div>
              </div>

              {product.supplier?.phone || product.supplier?.email ? (
                <a
                  className="pd-contact-supplier"
                  href={
                    product.supplier.email
                      ? `mailto:${product.supplier.email}`
                      : `tel:${product.supplier.phone}`
                  }
                >
                  <MessageCircle size={17} />
                  Contacter le fournisseur
                </a>
              ) : (
                <button
                  type="button"
                  className="pd-contact-supplier"
                  disabled
                  title="Les coordonnées de contact ne sont pas encore renseignées."
                >
                  <MessageCircle size={17} />
                  Contacter le fournisseur
                </button>
              )}
            </div>
          </div>
        </section>

        {/* DESCRIPTION DÉTAILLÉE */}
        <section className="pd-section" id="description">
          <h2>Description du produit</h2>

          {product.description && (
            <div className="pd-main-description-card">
              <p>{product.description}</p>
            </div>
          )}

          {descriptionSections.length > 0 ? (
            <div className="pd-description-cards">
              {descriptionSections
                .filter((section) => section.is_active !== false)
                .map((section, index) => {
                  const icons = [
                    Sprout,
                    Tractor,
                    ShieldCheck,
                    Fuel,
                  ]

                  const DescriptionIcon =
                    icons[index % icons.length]

                  return (
                    <article
                      className="pd-description-card"
                      key={section.id || index}
                    >
                      {section.image ? (
                        <img
                          className="pd-description-card-image"
                          src={getImageUrl(section.image)}
                          alt={section.title}
                          onError={(event) => {
                            event.currentTarget.style.display = 'none'
                          }}
                        />
                      ) : (
                        <div className="pd-description-card-icon">
                          <DescriptionIcon
                            size={27}
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        </div>
                      )}

                      <h3>{section.title}</h3>
                      <p>{section.content}</p>
                    </article>
                  )
                })}
            </div>
          ) : features.length > 0 ? (
            <div className="pd-description-cards">
              {features.map((feature, index) => {
                const icons = [
                  Sprout,
                  Tractor,
                  ShieldCheck,
                  Fuel,
                ]

                const DescriptionIcon =
                  icons[index % icons.length]

                return (
                  <article
                    className="pd-description-card"
                    key={feature.id || index}
                  >
                    <div className="pd-description-card-icon">
                      <DescriptionIcon
                        size={27}
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </div>

                    <h3>{feature.title || feature.name}</h3>

                    <p>
                      {feature.content || feature.description}
                    </p>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="pd-empty">
              Aucune description détaillée disponible.
            </p>
          )}
        </section>

        {/* PRODUITS SIMILAIRES */}
        <section className="pd-section" id="similar">
          <div className="details-similar-heading">
            <h2>Produits similaires</h2>

            <Link to="/catalogue">
              Voir le catalogue
              <ArrowRight size={16} />
            </Link>
          </div>

          {similarProducts.length > 0 ? (
            <div className="details-similar-grid">
              {similarProducts.map((item) => {
                const itemPrice = Number(item.price || 0)

                const itemDiscount = Math.min(
                  100,
                  Math.max(
                    0,
                    Number(item.discount_percentage || 0)
                  )
                )

                const finalPrice = Number(
                  item.discounted_price ??
                  itemPrice * (1 - itemDiscount / 100)
                )

                const itemImage = getImageUrl(
                  item.image_url || item.image
                )

                return (
                  <article
                    className="details-similar-card"
                    key={item.id}
                  >
                    <Link
                      to={`/produit/${item.id}`}
                      className="details-similar-image"
                    >
                      {itemImage ? (
                        <img
                          src={itemImage}
                          alt={item.name}
                        />
                      ) : (
                        <Package size={35} />
                      )}

                      {itemDiscount > 0 && (
                        <span className="pd-similar-discount">
                          -{itemDiscount}%
                        </span>
                      )}
                    </Link>

                    <div className="details-similar-info">
                      <span>
                        {item.brand || 'Marque non renseignée'}
                      </span>

                      <Link to={`/produit/${item.id}`}>
                        <h3>{item.name}</h3>
                      </Link>

                      <div className="pd-similar-rating">
                        <Stars
                          rating={
                            item.average_rating || item.rating || 0
                          }
                          size={13}
                        />
                        <span>
                          ({item.reviews_count || 0})
                        </span>
                      </div>

                      {itemDiscount > 0 && (
                        <del>
                          {formatPrice(itemPrice)} DH
                        </del>
                      )}

                      <strong>
                        {formatPrice(finalPrice)} DH
                      </strong>

                      <span
                        className={
                          Number(item.stock) > 0
                            ? 'pd-similar-stock'
                            : 'pd-similar-out'
                        }
                      >
                        {Number(item.stock) > 0
                          ? 'En stock'
                          : 'Rupture de stock'}
                      </span>

                      <button
                        type="button"
                        className="pd-similar-cart"
                        disabled={Number(item.stock) <= 0}
                        onClick={async () => {
                          if (!requireLogin()) return

                          try {
                            await api.post(`/cart/${item.id}`, {
                              quantity: 1,
                            })

                            window.dispatchEvent(
                              new Event('cart-updated')
                            )

                            setMessage('Produit ajouté au panier.')
                          } catch (err) {
                            console.error(err)

                            setMessage(
                              err.response?.data?.message ||
                              'Impossible d’ajouter ce produit au panier.'
                            )
                          }
                        }}
                      >
                        <ShoppingCart size={16} />
                        Ajouter au panier
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="pd-empty">
              Aucun produit similaire disponible pour le moment.
            </p>
          )}
        </section>
      </div>

      {/* DRAWER DEMANDE DE PRIX */}
      {selectedVariant && (
        <div
          className="pd-drawer-overlay"
          onClick={closePriceDrawer}
        >
          <aside
            className="pd-price-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pd-drawer-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="pd-drawer-header">
              <div>
                <span className="pd-request-eyebrow">
                  DEMANDE DE PRIX
                </span>

                <h2 id="pd-drawer-title">
                  Demander un tarif
                </h2>

                <p>{product.name}</p>
              </div>

              <button
                type="button"
                className="pd-drawer-close"
                onClick={closePriceDrawer}
                aria-label="Fermer le formulaire"
              >
                ×
              </button>
            </div>

            <div className="pd-drawer-body">
              <div className="pd-request-selected">
                <span>Type sélectionné</span>
                <strong>{selectedVariant.name}</strong>

                {selectedVariant.model_number && (
                  <small>{selectedVariant.model_number}</small>
                )}
              </div>

              <div className="pd-request-tiers">
                <h4>Tarifs selon la quantité</h4>

                {priceTiers.length > 0 ? (
                  priceTiers.map((tier) => (
                    <div
                      className={
                        selectedPriceTier?.id === tier.id
                          ? 'pd-request-tier active'
                          : 'pd-request-tier'
                      }
                      key={tier.id}
                    >
                      <span>
                        {tier.max_quantity == null
                          ? `${tier.min_quantity}+ jeux`
                          : `${tier.min_quantity} à ${tier.max_quantity} jeux`}
                      </span>

                      <strong>
                        {formatPrice(tier.unit_price)} DH
                      </strong>
                    </div>
                  ))
                ) : (
                  <p className="pd-request-no-tier">
                    Aucun tarif disponible pour ce type.
                  </p>
                )}
              </div>

              <div className="pd-request-quantity">
                <label htmlFor="request-quantity">
                  Quantité souhaitée
                </label>

                <div className="pd-request-quantity-control">
                  <button
                    type="button"
                    onClick={() =>
                      setRequestQuantity((current) =>
                        Math.max(1, Number(current || 1) - 1)
                      )
                    }
                    disabled={safeRequestQuantity <= 1}
                    aria-label="Diminuer la quantité"
                  >
                    <Minus size={16} />
                  </button>

                  <input
                    id="request-quantity"
                    type="number"
                    min="1"
                    step="1"
                    value={requestQuantity}
                    onChange={(event) => {
                      const value = event.target.value

                      setRequestQuantity(
                        value === ''
                          ? ''
                          : Math.max(1, Math.floor(Number(value) || 1))
                      )

                      setRequestMessage('')
                    }}
                    onBlur={() => {
                      if (
                        requestQuantity === '' ||
                        Number(requestQuantity) < 1
                      ) {
                        setRequestQuantity(1)
                      }
                    }}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setRequestQuantity((current) =>
                        Number(current || 1) + 1
                      )
                    }
                    aria-label="Augmenter la quantité"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </div>

              {selectedPriceTier && (
                <div className="pd-request-total">
                  <div>
                    <span>Prix unitaire</span>
                    <strong>
                      {formatPrice(requestUnitPrice)} DH
                    </strong>
                  </div>

                  <div>
                    <span>Quantité</span>
                    <strong>{safeRequestQuantity}</strong>
                  </div>

                  <div className="pd-request-subtotal">
                    <span>Total estimé</span>
                    <strong>
                      {formatPrice(requestSubtotal)} DH
                    </strong>
                  </div>
                </div>
              )}

              <p className="pd-request-note">
                Frais de livraison et date de livraison à négocier.
                Contactez le fournisseur dès maintenant pour plus
                d’informations.
              </p>

              {requestMessage && (
                <p className="pd-request-message">
                  {requestMessage}
                </p>
              )}
            </div>

            <div className="pd-drawer-footer">
              <button
                type="button"
                className="pd-request-submit"
                onClick={handlePriceRequest}
                disabled={sendingRequest || !selectedPriceTier}
              >
                {sendingRequest
                  ? 'Envoi en cours...'
                  : 'Envoyer demande'}
              </button>

              <button
                type="button"
                className="pd-request-discuss"
                onClick={handleDiscussPriceRequest}
              >
                <MessageCircle size={17} />
                Discuter sur WhatsApp
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Zoom image */}
      {zoomOpen && selectedImage && (
        <div
          className="product-image-modal"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            className="product-image-modal-close"
            onClick={() => setZoomOpen(false)}
            aria-label="Fermer"
          >
            ×
          </button>

          <img
            src={selectedImage}
            alt={product.name}
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </div>
  )
}

export default ProductDetails
