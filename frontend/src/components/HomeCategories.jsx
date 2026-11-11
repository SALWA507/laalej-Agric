
import { Link } from 'react-router-dom'
import pict1 from '../assets/hero/pict1.jpg'
import pict2 from '../assets/hero/pict2.jpg'

function HomeCategories() {
  return (
    <section className="home-categories">
      <div className="wrap home-categories-grid">

        <Link
          to="/catalogue?category_id=4"
          className="home-category home-category-dark"
        >
          <img
            src={pict1}
            alt="Irrigation et pompage"
            className="home-category-image"
          />

          <div className="home-category-content">
            <div className="home-category-eyebrow">
              Irrigation & pompage
            </div>

            <h2>Chaque goutte compte.</h2>
            <p>Pompes, tuyaux et raccords.</p>
            <span>Découvrir ›</span>
          </div>
        </Link>

        <Link
          to="/catalogue?category_id=5"
          className="home-category home-category-light"
        >
          <img
            src={pict2}
            alt="Pièces industrielles"
            className="home-category-image"
          />

          <div className="home-category-content">
            <div className="home-category-eyebrow">
              Pièces industrielles
            </div>

            <h2>Précision mécanique.</h2>
            <p>Roulements, courroies, moteurs.</p>
            <span>Découvrir ›</span>
          </div>
        </Link>

      </div>
    </section>
  )
}

export default HomeCategories
