import { Link } from 'react-router-dom'
import heroImage from '../assets/hero/laalej-hero.jpg'
import HomeCategories from './HomeCategories'
import SeasonOffers from './SeasonOffers'
import CategoryExplorer from './CategoryExplorer'
import BrandNames from './BrandNames'
import BestSellers from './BestSellers'
function Hero() {
  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <div className="ey">Pièces de rechange mécaniques</div>

            <h1>
              Chaque pièce.
              <br />
              Livrée sans attendre.
            </h1>

            <p>
              Plus de 25 000 références agricoles, industrielles et automobiles,
              des plus grandes marques, expédiées partout au Maroc.
            </p>

            <div className="ln">
              <Link to="/catalogue" className="btn">
                Découvrir le catalogue
              </Link>

              <button type="button" className="l">
                Voir les promotions ›
              </button>
            </div>
          </div>

          <div className="hero-media">
            <img
              src={heroImage}
              alt="Pièces mécaniques et pièces de rechange"
            />
          </div>
        </div>
      </section>

      <HomeCategories />
      <SeasonOffers />
      <CategoryExplorer />
      <BrandNames />
      <BestSellers />
    </>
  )
}

export default Hero