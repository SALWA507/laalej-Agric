import { categoriesData } from '../data/categoriesData'
import './AllCategories.css'

function AllCategories() {
  return (
    <main className="all-categories-page">
      <div className="wrap">
        <h1>Toutes les catégories</h1>

        <p className="categories-intro">
          Découvrez nos catégories et trouvez les pièces adaptées à vos besoins.
        </p>

        {categoriesData.map((category, index) => (
          <section className="category-section" key={category.name}>
            <h2>{category.name}</h2>

            {category.sections.length > 0 ? (
              <div className="subcategories-grid">
                {category.sections.map((section) => (
                  <div className="subcategory-card" key={section.title}>
                    <h3>{section.title}</h3>

                    <ul>
                      {section.items.map((item) => (
                        <li key={item}>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-subcategories">
                Découvrez prochainement nos sous-catégories.
              </p>
            )}

            <p className="category-help">
              Une pièce n’est pas listée ?{' '}
              <strong>Demandez un devis</strong> – nos conseillers la trouvent
              pour vous.
            </p>

            {index !== categoriesData.length - 1 && (
              <hr />
            )}
          </section>
        ))}
      </div>
    </main>
  )
}

export default AllCategories