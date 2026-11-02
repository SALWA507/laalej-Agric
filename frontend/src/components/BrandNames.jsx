
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchBrands } from '../services/api'

function BrandNames() {
  const [brands, setBrands] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const navigate = useNavigate()

  useEffect(() => {
    let active = true

    async function loadBrands() {
      try {
        const data = await fetchBrands()

        if (active) {
          setBrands(Array.isArray(data) ? data : data.data || [])
        }
      } catch (err) {
        console.error('Erreur chargement marques:', err)

        if (active) {
          setError(true)
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadBrands()

    return () => {
      active = false
    }
  }, [])

  function handleBrandClick(brand) {
    navigate(`/catalogue?brand=${encodeURIComponent(brand)}`)
  }

  return (
    <section className="brand-names">
      <div className="wrap">
        <div className="brand-names-heading">
          <h2>Nos marques partenaires</h2>
          <p>Les grandes marques à votre service.</p>
        </div>

        <div className="brand-names-list">
          {loading ? (
            <p>Chargement des marques...</p>
          ) : error ? (
            <p>Impossible de charger les marques.</p>
          ) : brands.length > 0 ? (
            brands.map((brand) => (
              <button
                type="button"
                className="brand-name"
                key={brand}
                onClick={() => handleBrandClick(brand)}
              >
                {brand}
              </button>
            ))
          ) : (
            <p>Aucune marque disponible.</p>
          )}
        </div>
      </div>
    </section>
  )
}

export default BrandNames
