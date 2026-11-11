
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
} from 'lucide-react'

import api from '../services/api'

function Cart() {
  const [cartItems, setCartItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [removingId, setRemovingId] = useState(null)
  const [updatingId, setUpdatingId] = useState(null)

  const navigate = useNavigate()

  // Charger le panier
  useEffect(() => {
    let active = true

    const loadCart = async () => {
      const token = localStorage.getItem('auth_token')

      if (!token) {
        navigate('/login')
        return
      }

      try {
        const response = await api.get('/cart')

        if (active) {
          setCartItems(response.data.data || [])
        }
      } catch (error) {
        console.error('Erreur chargement panier:', error)

        if (error.response?.status === 401) {
          localStorage.removeItem('auth_token')
          localStorage.removeItem('auth_user')
          navigate('/login')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadCart()

    return () => {
      active = false
    }
  }, [navigate])

  // Formater le prix
  const formatPrice = (price) => {
    const value = Number(price)

    return `${(Number.isFinite(value) ? value : 0).toLocaleString(
      'fr-FR',
      { maximumFractionDigits: 2 }
    )} DH`
  }

  // Calculer le prix après réduction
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

  // Calculer le total des quantités
  const totalQuantity = cartItems.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  )

  // Calculer le sous-total avec les réductions
  const subtotal = cartItems.reduce((total, item) => {
    const unitPrice = Number(
      item.unit_price ?? getDiscountedPrice(item.product)
    )

    const lineTotal = Number(
      item.line_total ?? unitPrice * Number(item.quantity || 0)
    )

    return total + lineTotal
  }, 0)

  // Modifier la quantité
  const handleQuantity = async (item, newQuantity) => {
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
          if (cartItem.product_id !== product.id) {
            return cartItem
          }

          const updatedItem = {
            ...cartItem,
            quantity: newQuantity,
          }

          const unitPrice = Number(
            cartItem.unit_price ?? getDiscountedPrice(product)
          )

          updatedItem.line_total = Math.round(
            unitPrice * newQuantity * 100
          ) / 100

          return updatedItem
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
  const handleRemove = async (productId) => {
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

  if (loading) {
    return (
      <section className="cart-page">
        <div className="wrap">
          <p className="best-sellers-message">
            Chargement de votre panier...
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="cart-page">
      <div className="wrap">

        <div className="cart-heading">
          <div>
            <span className="ey">Votre sélection</span>
            <h1>Mon panier</h1>
            <p>
              {totalQuantity} article{totalQuantity > 1 ? 's' : ''} dans votre panier
            </p>
          </div>

          <ShoppingCart size={32} />
        </div>

        {cartItems.length === 0 ? (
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
                  <article
                    className="cart-product"
                    key={item.id}
                  >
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
                      <strong>
                        {formatPrice(lineTotal)}
                      </strong>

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

            <aside className="cart-summary">
              <h2>Résumé de commande</h2>

              <div className="cart-summary-line">
                <span>Articles ({totalQuantity})</span>
                <strong>{formatPrice(subtotal)}</strong>
              </div>

              <div className="cart-summary-line">
                <span>Livraison</span>
                <span>À confirmer</span>
              </div>

              <div className="cart-summary-total">
                <span>Sous-total</span>
                <strong>{formatPrice(subtotal)}</strong>
              </div>

              <p className="cart-summary-note">
                Les frais de livraison seront confirmés lors de la commande.
              </p>

              <button
                type="button"
                className="cart-checkout-btn"
                onClick={() =>
                  alert(
                    'La fonctionnalité de commande sera ajoutée prochainement.'
                  )
                }
              >
                Passer la commande
                <ArrowRight size={18} />
              </button>
            </aside>

          </div>
        )}

      </div>
    </section>
  )
}

export default Cart
