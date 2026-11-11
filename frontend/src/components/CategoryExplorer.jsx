
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Wheat,
  Tractor,
  Droplets,
  Factory,
  Wrench,
  CarFront,
} from 'lucide-react'

import { fetchCategories } from '../services/api'

function getCategoryIcon(categoryName = '') {
  const name = categoryName.toLowerCase()

  if (name.includes('pièces agricoles')) return Wheat
  if (name.includes('machinisme')) return Tractor
  if (name.includes('irrigation') || name.includes('pompage')) {
    return Droplets
  }
  if (name.includes('industrielles')) return Factory
  if (name.includes('droguerie')) return Wrench
  if (name.includes('auto')) return CarFront

  return Factory
}

function CategoryExplorer() {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const data = await fetchCategories()

        setCategories(
          Array.isArray(data)
            ? data
            : Array.isArray(data?.data)
              ? data.data
              : []
        )
      } catch (err) {
        console.error('Erreur chargement catégories:', err)
        setError(true)
      } finally {
        setLoading(false)
      }
    }

    loadCategories()
  }, [])

  return (
    <section className="category-explorer">
      <div className="wrap">

        <div className="category-explorer-heading">
          <span></span>
          <h2>Explorer par catégorie</h2>
          <span></span>
        </div>

        {loading && (
          <p className="category-explorer-message">
            Chargement des catégories...
          </p>
        )}

        {error && (
          <p className="category-explorer-message">
            Impossible de charger les catégories.
          </p>
        )}

        {!loading && !error && (
          <div className="category-explorer-grid">
            {categories.map((category) => {
              const Icon = getCategoryIcon(category.name)

              return (
                <Link
                  to={`/catalogue?category_id=${category.id}`}
                  className="category-explorer-card"
                  key={category.id}
                >
                  <Icon
                    className="category-explorer-icon"
                    size={35}
                    strokeWidth={1.8}
                  />

                  <h3>{category.name}</h3>
                </Link>
              )
            })}
          </div>
        )}

      </div>
    </section>
  )
}

export default CategoryExplorer
