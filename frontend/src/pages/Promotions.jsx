
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchPromotions } from '../services/api'

const priceFormatter = new Intl.NumberFormat('fr-MA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function formatPrice(value) {
  const price = Number(value)

  if (
    value === null ||
    value === undefined ||
    value === '' ||
    !Number.isFinite(price)
  ) {
    return 'Prix non renseigné'
  }

  return `${priceFormatter.format(price)} DH`
}

function Promotions() {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let active = true

    async function loadPromotions() {
      try {
        setLoading(true)
        setError(null)

        const data = await fetchPromotions()

        if (active) {
          const promotionList = Array.isArray(data)
            ? data
            : Array.isArray(data?.data)
              ? data.data
              : []

          setProducts(promotionList)
        }
      } catch (error) {
        console.error('Erreur chargement promotions:', error)

        if (active) {
          setError('Impossible de charger les promotions.')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadPromotions()

    return () => {
      active = false
    }
  }, [])

  return (
    <>
      {/* En-tête */}
      <div className="catalogue-head">
        <div>
          <div className="ey">Nos offres</div>
          <h1>Promotions</h1>
          <p>Découvrez nos produits à prix réduits.</p>
        </div>

        {!loading && !error && products.length > 0 && (
          <span className="catalogue-count">
            {products.length} promotion{products.length > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Chargement */}
      {loading && (
        <div className="catalogue-status" role="status">
          <p>Chargement des promotions…</p>
        </div>
      )}

      {/* Erreur */}
      {!loading && error && (
        <div className="catalogue-status" role="alert">
          <h2>Promotions indisponibles</h2>
          <p>{error}</p>
        </div>
      )}

      {/* Aucune promotion */}
      {!loading && !error && products.length === 0 && (
        <div className="catalogue-status">
          <h2>Aucune promotion disponible</h2>
          <p>
            Aucun produit ne bénéficie actuellement d'une réduction.
          </p>

          <Link to="/catalogue" className="btn">
            Découvrir le catalogue
          </Link>
        </div>
      )}

      {/* Produits en promotion */}
      {!loading && !error && products.length > 0 && (
        <div className="product-grid">
          {products.map((product) => {
            const stock = Number(product.stock)
            const discount = Number(product.discount_percentage)

            return (
              <article className="product-card" key={product.id}>
                <div className="product-card-media">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      loading="lazy"
                    />
                  ) : (
                    <span className="product-card-placeholder">
                      Image non disponible
                    </span>
                  )}

                  <span className="promotion-badge">
                    -{discount}%
                  </span>
                </div>

                <div className="product-card-body">
                  <span className="product-card-category">
                    {product.category?.name || 'Catégorie non renseignée'}
                  </span>

                  <h2 className="product-card-name">
                    {product.name}
                  </h2>

                  <span className="product-card-brand">
                    {product.brand || 'Marque non renseignée'}
                  </span>

                  <div className="product-card-footer">
                    <div>
                      <span className="product-card-price">
                        {formatPrice(product.discounted_price)}
                      </span>

                      <span className="promotion-old-price">
                        {formatPrice(product.price)}
                      </span>
                    </div>

                    <span
                      className={`product-card-stock${stock > 0 ? '' : ' is-out'}`}
                    >
                      {stock > 0
                        ? `Stock : ${stock}`
                        : 'Rupture de stock'}
                    </span>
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

export default Promotions
