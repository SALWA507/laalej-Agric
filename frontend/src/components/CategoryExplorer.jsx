import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

const categories = [
  {
    title: 'Pièces agricoles',
    description: 'Toutes les pièces pour vos équipements agricoles.',
    image: '/images/categories/pieces-agricoles.jpg',
  },
  {
    title: 'Machinisme agricole',
    description: 'Des équipements fiables pour vos travaux.',
    image: '/images/categories/machinisme-agricole.jpg',
  },
  {
    title: 'Irrigation & pompage',
    description: 'Solutions de pompage et systèmes d’irrigation.',
    image: '/images/categories/irrigation.jpg',
  },
  {
    title: 'Pièces industrielles',
    description: 'Des composants pour vos installations.',
    image: '/images/categories/pieces-industrielles.jpg',
  },
  {
    title: 'Droguerie pro',
    description: 'Produits et accessoires professionnels.',
    image: '/images/categories/drougrie.jpg',
  },
  {
    title: 'Pièces auto',
    description: 'Les pièces essentielles pour vos véhicules.',
    image: '/images/categories/pieces-auto.jpg',
  },
]

function CategoryExplorer() {
  return (
    <section className="category-explorer">
      <div className="wrap">

        <div className="category-explorer-heading">
          <span></span>
          <h2>Explorer par catégorie</h2>
          <span></span>
        </div>

        <div className="category-explorer-grid">
          {categories.map((category, index) => (
            <Link
              to="/catalogue"
              className="category-explorer-card"
              key={index}
            >
              <div className="category-explorer-image">
                <img
                  src={category.image}
                  alt={category.title}
                  loading="lazy"
                />
              </div>

              <div className="category-explorer-content">
                <h3>{category.title}</h3>

                <p>{category.description}</p>

                <span className="category-explorer-link">
                  Découvrir
                  <ArrowRight size={17} />
                </span>
              </div>
            </Link>
          ))}
        </div>

      </div>
    </section>
  )
}

export default CategoryExplorer