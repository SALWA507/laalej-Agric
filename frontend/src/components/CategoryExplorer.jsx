
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { fetchCategories } from '../services/api'

function CategoryExplorer() {
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const loadCategories = async () => {
      try {
       const data = await fetchCategories()
console.log('Categories API:', data)
console.log('First image URL:', data[0].image_url)
setCategories(data)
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

        {loading && <p>Chargement des catégories...</p>}

        {error && (
          <p>Impossible de charger les catégories.</p>
        )}

        {!loading && !error && (
          <div className="category-explorer-grid">
            {categories.map((category) => (
              <Link
                to={`/catalogue?category=${category.slug}`}
                className="category-explorer-card"
                key={category.id}
              >
                <div className="category-explorer-image">
                  <img
                    src={category.image_url}
                    alt={category.name}
                    loading="lazy"
                  />
                </div>

                <div className="category-explorer-content">
                  <h3>{category.name}</h3>

                  <p>
                    {category.description ||
                      'Découvrez nos produits dans cette catégorie.'}
                  </p>

                  <span className="category-explorer-link">
                    Découvrir
                    <ArrowRight size={17} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}

      </div>
    </section>
  )
}

export default CategoryExplorer
