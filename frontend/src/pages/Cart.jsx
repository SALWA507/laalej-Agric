
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import {
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  ArrowLeft,
  ArrowRight,
  ShoppingBag,
  CheckCircle,
  Package,
  Banknote,
  CreditCard,
} from 'lucide-react'

import api, { fetchCart, fetchPublicSettings } from '../services/api'

const cities = [
  'Casablanca',
  'Rabat',
  'Marrakech',
  'Fès',
  'Tanger',
  'Agadir',
  'Meknès',
  'Oujda',
  'Kénitra',
  'Tétouan',
  'Safi',
  'Mohammédia',
  'Khouribga',
  'Béni Mellal',
  'El Jadida',
  'Nador',
  'Settat',
  'Larache',
  'Autre ville',
]

function Cart() {
  const [cartItems, setCartItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [removingId, setRemovingId] = useState(null)
  const [updatingId, setUpdatingId] = useState(null)

  const [currentStep, setCurrentStep] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [orderSuccess, setOrderSuccess] = useState(null)
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(null)

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    custom_city: '',
    postal_code: '',
  })

  const [paymentMethod, setPaymentMethod] = useState('cash_on_delivery')

  const navigate = useNavigate()

  // Charger le seuil de livraison gratuite
  useEffect(() => {
    let active = true

    fetchPublicSettings()
      .then((data) => {
        if (!active) return

        const raw = data?.data?.free_shipping_threshold
        const value =
          raw === null || raw === undefined || raw === ''
            ? null
            : Number(raw)

        setFreeShippingThreshold(
          value !== null && Number.isFinite(value) && value >= 0
            ? value
            : null
        )
      })
      .catch((error) => {
        console.error('Erreur chargement paramètres:', error)
      })

    return () => {
      active = false
    }
  }, [])

  // Charger le panier
  useEffect(() => {
    let active = true

    async function loadCart() {
      const token = localStorage.getItem('auth_token')

      if (!token) {
        navigate('/login')
        return
      }

      try {
        const data = await fetchCart()

        if (active) {
          setCartItems(
            Array.isArray(data?.data)
              ? data.data
              : []
          )
        }
      } catch (error) {
        console.error('Erreur chargement panier:', error)

        if (error.response?.status === 401) {
          localStorage.removeItem('auth_token')
          localStorage.removeItem('auth_user')
          navigate('/login')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadCart()

    return () => {
      active = false
    }
  }, [navigate])

  // Formater les prix
  const formatPrice = (price) => {
    const value = Number(price)

    return `${(Number.isFinite(value) ? value : 0).toLocaleString(
      'fr-FR',
      { maximumFractionDigits: 2 }
    )} DH`
  }

  // Prix après réduction
  const getDiscountedPrice = (product) => {
    const originalPrice = Number(product?.price || 0)

    const discount = Math.max(
      0,
      Math.min(100, Number(product?.discount_percentage || 0))
    )

    return Math.round(
      (originalPrice - (originalPrice * discount) / 100) * 100
    ) / 100
  }

  // Quantité totale
  const totalQuantity = cartItems.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  )

  // Sous-total
  const subtotal = cartItems.reduce((total, item) => {
    const unitPrice = Number(
      item.unit_price ?? getDiscountedPrice(item.product)
    )

    const lineTotal = Number(
      item.line_total ?? unitPrice * Number(item.quantity || 0)
    )

    return total + lineTotal
  }, 0)

  // Livraison gratuite
  const hasFreeShipping =
    freeShippingThreshold !== null &&
    subtotal >= freeShippingThreshold

  // Dans cette version, la livraison est gratuite
  const shippingCost = 0
  const total = subtotal + shippingCost

  // Texte de livraison
  const shippingLabel =
    freeShippingThreshold === null
      ? 'Gratuite'
      : hasFreeShipping
        ? 'Gratuite (seuil atteint)'
        : `Gratuite dès ${formatPrice(freeShippingThreshold)}`

  // Défilement vers le haut
  function scrollToTop() {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  // Aller à la livraison
  function openCheckout() {
    if (cartItems.length === 0) return

    setCheckoutError('')
    setCurrentStep(2)
    scrollToTop()
  }

  // Retour au panier
  function backToCart() {
    setCheckoutError('')
    setCurrentStep(1)
    scrollToTop()
  }

  // Navigation entre les étapes
  function handleStepNavigation(step) {
    if (submitting || orderSuccess) return

    if (step === 1 && currentStep === 2) {
      backToCart()
    }

    if (step === 2 && currentStep === 1) {
      openCheckout()
    }
  }

  // Modifier les champs
  function handleFormChange(event) {
    const { name, value } = event.target

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  // Modifier la quantité
  async function handleQuantity(item, newQuantity) {
    if (newQuantity < 1 || updatingId !== null) return

    const product = item.product

    if (newQuantity > Number(product?.stock || 0)) {
      alert('Quantité supérieure au stock disponible.')
      return
    }

    setUpdatingId(product.id)

    try {
      await api.put(`/cart/${product.id}`, {
        quantity: newQuantity,
      })

      setCartItems((previous) =>
        previous.map((cartItem) => {
          if (Number(cartItem.product_id) !== Number(product.id)) {
            return cartItem
          }

          const unitPrice = Number(
            cartItem.unit_price ?? getDiscountedPrice(product)
          )

          return {
            ...cartItem,
            quantity: newQuantity,
            line_total: Math.round(
              unitPrice * newQuantity * 100
            ) / 100,
          }
        })
      )

      window.dispatchEvent(new Event('cart-updated'))
    } catch (error) {
      console.error('Erreur modification quantité:', error)

      if (error.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        navigate('/login')
      } else {
        alert(
          error.response?.data?.message ||
          'Impossible de modifier la quantité.'
        )
      }
    } finally {
      setUpdatingId(null)
    }
  }

  // Supprimer un produit
  async function handleRemove(productId) {
    if (removingId !== null) return

    setRemovingId(productId)

    try {
      await api.delete(`/cart/${productId}`)

      setCartItems((previous) =>
        previous.filter(
          (item) => Number(item.product_id) !== Number(productId)
        )
      )

      window.dispatchEvent(new Event('cart-updated'))
    } catch (error) {
      console.error('Erreur suppression panier:', error)

      if (error.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        navigate('/login')
      } else {
        alert(
          error.response?.data?.message ||
          'Impossible de supprimer ce produit.'
        )
      }
    } finally {
      setRemovingId(null)
    }
  }

  // Confirmer la commande
  async function handleCheckout(event) {
    event.preventDefault()
    setCheckoutError('')

    if (submitting) return

    if (form.city === 'Autre ville' && !form.custom_city.trim()) {
      setCheckoutError('Veuillez préciser votre ville.')
      return
    }

    if (!paymentMethod) {
      setCheckoutError('Veuillez sélectionner une méthode de paiement.')
      return
    }

    setSubmitting(true)

    try {
      const orderData = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        address: form.address.trim(),
        city: form.city === 'Autre ville'
          ? form.custom_city.trim()
          : form.city,
        postal_code: form.postal_code.trim() || null,
        payment_method: paymentMethod,
      }

      const response = await api.post('/orders', orderData)
      const order = response.data?.data

      setOrderSuccess({
        orderNumber: order?.order_number || '',
        total: order?.total ?? total,
      })

      setCartItems([])
      setCurrentStep(3)

      window.dispatchEvent(new Event('cart-updated'))
      scrollToTop()
    } catch (error) {
      console.error('Erreur création commande:', error)

      if (error.response?.status === 401) {
        localStorage.removeItem('auth_token')
        localStorage.removeItem('auth_user')
        navigate('/login')
        return
      }

      const errors = error.response?.data?.errors

      const firstValidationError = errors
        ? Object.values(errors).flat()[0]
        : null

      setCheckoutError(
        firstValidationError ||
        error.response?.data?.message ||
        'Une erreur est survenue. Veuillez réessayer.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  // Chargement
  if (loading) {
    return (
      <p className="best-sellers-message">
        Chargement de votre panier...
      </p>
    )
  }

  return (
    <div className="cart-page">

      {/* Étapes de commande */}
      <div className="cart-steps">

        <button
          type="button"
          className={`cart-step ${
            currentStep === 1
              ? 'active'
              : currentStep > 1
                ? 'completed'
                : ''
          }`}
          onClick={() => handleStepNavigation(1)}
          disabled={currentStep !== 2}
        >
          <span>1.</span> Panier
        </button>

        <button
          type="button"
          className={`cart-step ${
            currentStep === 2
              ? 'active'
              : currentStep > 2
                ? 'completed'
                : ''
          }`}
          onClick={() => handleStepNavigation(2)}
          disabled={currentStep !== 1}
        >
          <span>2.</span> Livraison &amp; paiement
        </button>

        <div
          className={`cart-step ${
            currentStep === 3 ? 'active' : ''
          }`}
        >
          <span>3.</span> Confirmation
        </div>

      </div>

      {/* Confirmation */}
      {orderSuccess ? (

        <div className="cart-success">
          <CheckCircle size={65} />

          <h2>Commande confirmée !</h2>

          <p>
            Votre commande a été enregistrée avec succès.
          </p>

          {orderSuccess.orderNumber && (
            <div className="cart-order-number">
              Numéro de commande :
              <strong>{orderSuccess.orderNumber}</strong>
            </div>
          )}

          <p className="cart-success-total">
            Total : <strong>{formatPrice(orderSuccess.total)}</strong>
          </p>

          <Link to="/catalogue" className="cart-continue-btn">
            Continuer mes achats
            <ArrowRight size={18} />
          </Link>
        </div>

      ) : cartItems.length === 0 ? (

        <div className="cart-empty">
          <ShoppingBag size={65} strokeWidth={1.3} />

          <h2>Votre panier est vide</h2>

          <p>
            Découvrez nos produits et ajoutez vos articles préférés.
          </p>

          <Link to="/catalogue" className="cart-continue-btn">
            Découvrir nos produits
            <ArrowRight size={18} />
          </Link>
        </div>

      ) : (

        <>
          {/* Titre */}
          <div className="cart-heading">
            <div>
              <span className="ey">Votre sélection</span>

              <h1>
                {currentStep === 2
                  ? 'Livraison & paiement'
                  : 'Mon panier'}
              </h1>

              <p>
                {currentStep === 2
                  ? 'Renseignez vos informations pour recevoir votre commande.'
                  : `${totalQuantity} article${totalQuantity > 1 ? 's' : ''} dans votre panier`}
              </p>
            </div>

            <ShoppingCart size={32} />
          </div>

          {/* Étape 1 : Panier */}
          {currentStep === 1 ? (

            <div className="cart-layout">

              <div className="cart-products">

                {cartItems.map((item) => {
                  const product = item.product

                  if (!product) return null

                  const originalPrice = Number(
                    item.original_price ?? product.price ?? 0
                  )

                  const discount = Number(
                    item.discount_percentage ??
                    product.discount_percentage ??
                    0
                  )

                  const unitPrice = Number(
                    item.unit_price ?? getDiscountedPrice(product)
                  )

                  const lineTotal = Number(
                    item.line_total ??
                    unitPrice * Number(item.quantity || 0)
                  )

                  return (
                    <article className="cart-product" key={item.id}>

                      <div className="cart-product-image">
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                          />
                        ) : (
                          <ShoppingBag size={35} />
                        )}
                      </div>

                      <div className="cart-product-info">

                        <span className="cart-product-brand">
                          {product.brand || 'Sans marque'}
                        </span>

                        <h3>{product.name}</h3>

                        <div className="cart-price-details">

                          {discount > 0 && (
                            <span className="cart-original-price">
                              {formatPrice(originalPrice)}
                            </span>
                          )}

                          <strong className="cart-product-price">
                            {formatPrice(unitPrice)}
                          </strong>

                          {discount > 0 && (
                            <span className="cart-discount">
                              -{discount}%
                            </span>
                          )}

                        </div>

                        <span className="cart-product-stock">
                          {Number(product.stock) > 0
                            ? 'En stock'
                            : 'Rupture de stock'}
                        </span>

                        <div className="cart-quantity">

                          <button
                            type="button"
                            onClick={() =>
                              handleQuantity(
                                item,
                                Number(item.quantity) - 1
                              )
                            }
                            disabled={
                              Number(item.quantity) <= 1 ||
                              updatingId !== null
                            }
                            aria-label="Diminuer la quantité"
                          >
                            <Minus size={15} />
                          </button>

                          <span>{item.quantity}</span>

                          <button
                            type="button"
                            onClick={() =>
                              handleQuantity(
                                item,
                                Number(item.quantity) + 1
                              )
                            }
                            disabled={
                              Number(item.quantity) >= Number(product.stock) ||
                              updatingId !== null
                            }
                            aria-label="Augmenter la quantité"
                          >
                            <Plus size={15} />
                          </button>

                        </div>
                      </div>

                      <div className="cart-product-actions">

                        <strong>{formatPrice(lineTotal)}</strong>

                        <button
                          type="button"
                          className="cart-remove-btn"
                          onClick={() => handleRemove(product.id)}
                          disabled={removingId !== null}
                        >
                          <Trash2 size={17} />
                          Supprimer
                        </button>

                      </div>

                    </article>
                  )
                })}

                <Link to="/catalogue" className="cart-back-link">
                  <ArrowLeft size={17} />
                  Continuer mes achats
                </Link>

              </div>

              {/* Résumé du panier */}
              <aside className="cart-summary">

                <h2>Récapitulatif</h2>

                <div className="cart-summary-line">
                  <span>Sous-total</span>
                  <strong>{formatPrice(subtotal)}</strong>
                </div>

                <div className="cart-summary-line">
                  <span>Livraison</span>
                  <strong className="cart-free">
                    {shippingLabel}
                  </strong>
                </div>

                <div className="cart-summary-total">
                  <span>Total</span>
                  <strong>{formatPrice(total)}</strong>
                </div>

                <button
                  type="button"
                  className="cart-checkout-btn"
                  onClick={openCheckout}
                >
                  Passer la commande
                  <ArrowRight size={18} />
                </button>

                <Link to="/catalogue" className="cart-continue-btn">
                  Continuer mes achats
                </Link>

              </aside>

            </div>

          ) : (

            /* Étape 2 : Livraison et paiement */
            <div className="cart-checkout-layout">

              <form
                id="checkout-form"
                className="cart-checkout-form"
                onSubmit={handleCheckout}
              >

                <div className="cart-form-heading">
                  <Package size={23} />

                  <div>
                    <h2>Informations de livraison</h2>
                    <p>
                      Veuillez renseigner vos coordonnées pour recevoir votre commande.
                    </p>
                  </div>
                </div>

                {checkoutError && (
                  <div className="cart-form-error">
                    {checkoutError}
                  </div>
                )}

                <div className="cart-form-grid">

                  <label>
                    Prénom <span>*</span>
                    <input
                      type="text"
                      name="first_name"
                      value={form.first_name}
                      onChange={handleFormChange}
                      placeholder="Votre prénom"
                      maxLength={255}
                      required
                    />
                  </label>

                  <label>
                    Nom <span>*</span>
                    <input
                      type="text"
                      name="last_name"
                      value={form.last_name}
                      onChange={handleFormChange}
                      placeholder="Votre nom"
                      maxLength={255}
                      required
                    />
                  </label>

                  <label className="cart-field-phone">
                    Téléphone <span>*</span>
                    <input
                      type="tel"
                      name="phone"
                      value={form.phone}
                      onChange={handleFormChange}
                      placeholder="+212 6 00 00 00 00"
                      maxLength={30}
                      required
                    />
                  </label>

                  <label className="cart-field-email">
                    Email
                    <input
                      type="email"
                      name="email"
                      value={form.email}
                      onChange={handleFormChange}
                      placeholder="exemple@email.com"
                      maxLength={255}
                    />
                  </label>

                  <label className="cart-form-full">
                    Adresse complète <span>*</span>
                    <input
                      type="text"
                      name="address"
                      value={form.address}
                      onChange={handleFormChange}
                      placeholder="Numéro, rue, quartier..."
                      maxLength={1000}
                      required
                    />
                  </label>

                  <label className="cart-field-city">
                    Ville <span>*</span>
                    <select
                      name="city"
                      value={form.city}
                      onChange={handleFormChange}
                      required
                    >
                      <option value="">
                        Sélectionnez votre ville
                      </option>

                      {cities.map((city) => (
                        <option key={city} value={city}>
                          {city}
                        </option>
                      ))}
                    </select>
                  </label>

                  {form.city === 'Autre ville' && (
                    <label>
                      Précisez votre ville <span>*</span>
                      <input
                        type="text"
                        name="custom_city"
                        value={form.custom_city}
                        onChange={handleFormChange}
                        placeholder="Votre ville"
                        maxLength={255}
                        required
                      />
                    </label>
                  )}

                  <label className="cart-field-postal">
                    Code postal
                    <input
                      type="text"
                      name="postal_code"
                      value={form.postal_code}
                      onChange={handleFormChange}
                      placeholder="Ex : 20000"
                      maxLength={20}
                    />
                  </label>

                </div>

                {/* Méthode de paiement */}
                <div className="cart-payment-section">

                  <div className="cart-form-heading">
                    <CreditCard size={23} />

                    <div>
                      <h2>Mode de paiement</h2>
                      <p>
                        Choisissez comment vous souhaitez régler votre commande.
                      </p>
                    </div>
                  </div>

                  <label
                    className={`cart-payment-option ${
                      paymentMethod === 'cash_on_delivery' ? 'selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment_method"
                      value="cash_on_delivery"
                      checked={paymentMethod === 'cash_on_delivery'}
                      onChange={(event) => setPaymentMethod(event.target.value)}
                    />

                    <Banknote size={25} />

                    <span>
                      <strong>Paiement à la livraison</strong>
                      <small>
                        Réglez votre commande à la réception de vos articles.
                      </small>
                    </span>
                  </label>

                  <label
                    className={`cart-payment-option ${
                      paymentMethod === 'bank_transfer' ? 'selected' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="payment_method"
                      value="bank_transfer"
                      checked={paymentMethod === 'bank_transfer'}
                      onChange={(event) => setPaymentMethod(event.target.value)}
                    />

                    <CreditCard size={25} />

                    <span>
                      <strong>Virement bancaire</strong>
                      <small>
                        Les modalités de virement vous seront communiquées après confirmation.
                      </small>
                    </span>
                  </label>

                </div>

                <div className="cart-form-actions">
                  <button
                    type="button"
                    className="cart-form-cancel"
                    onClick={backToCart}
                    disabled={submitting}
                  >
                    <ArrowLeft size={17} />
                    Retour au panier
                  </button>
                </div>

              </form>

              {/* Résumé de la commande */}
              <aside className="cart-summary cart-checkout-summary">

                <h2>Votre commande</h2>

                <div className="checkout-order-items">

                  {cartItems.map((item) => {
                    const product = item.product

                    if (!product) return null

                    const unitPrice = Number(
                      item.unit_price ?? getDiscountedPrice(product)
                    )

                    const lineTotal = Number(
                      item.line_total ??
                      unitPrice * Number(item.quantity || 0)
                    )

                    return (
                      <div className="checkout-order-item" key={item.id}>
                        <span>
                          {product.name} × {item.quantity}
                        </span>

                        <strong>{formatPrice(lineTotal)}</strong>
                      </div>
                    )
                  })}

                </div>

                <div className="cart-summary-line checkout-shipping">
                  <span>Livraison</span>
                  <strong className="cart-free">
                    {shippingLabel}
                  </strong>
                </div>

                <div className="cart-summary-total">
                  <span>Total</span>
                  <strong>{formatPrice(total)}</strong>
                </div>

                <div className="checkout-selected-payment">
                  <span>Mode de paiement :</span>
                  <strong>
                    {paymentMethod === 'cash_on_delivery'
                      ? 'Paiement à la livraison'
                      : 'Virement bancaire'}
                  </strong>
                </div>

                <button
                  type="submit"
                  form="checkout-form"
                  className="cart-checkout-btn"
                  disabled={submitting}
                >
                  {submitting
                    ? 'Enregistrement...'
                    : 'Confirmer la commande'}
                </button>

                <p className="checkout-secure-note">
                  Vos informations sont utilisées uniquement pour traiter votre commande.
                </p>

              </aside>

            </div>
          )}

        </>
      )}

    </div>
  )
}

export default Cart
