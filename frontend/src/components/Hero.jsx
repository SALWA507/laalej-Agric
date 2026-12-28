
import { Link } from 'react-router-dom'

import HomeCategories from './HomeCategories'
import SeasonOffers from './SeasonOffers'
import CategoryExplorer from './CategoryExplorer'
import BrandNames from './BrandNames'
import BestSellers from './BestSellers'

const heroProducts = [
  {
    name: 'Pneu Michelin',
    image: 'http://127.0.0.1:8000/storage/products/pneu-michelin.png',
  },
  {
    name: 'Pompe Irritec',
    image: 'http://127.0.0.1:8000/storage/products/pompe-irritec.png',
  },
  {
    name: 'Roulement SKF',
    image: 'http://127.0.0.1:8000/storage/products/roulement-skf.png',
  },
]

function Hero() {
  return (
    <>
      <section className="hero">
        <div className="wrap">

          <div className="hero-copy">
            <span className="ey">
              Pièces de rechange mécaniques
            </span>

            <h1>
              Chaque pièce.
              <br />
              Livrée sans attendre.
            </h1>

            <p>
              Plus de 25 000 références agricoles, industrielles et
              automobiles, des plus grandes marques, expédiées partout
              au Maroc.
            </p>

            <div className="ln">
              <Link to="/catalogue" className="btn">
                Découvrir le catalogue
              </Link>

              <Link to="/promotions" className="l">
                Voir les promotions ›
              </Link>
            </div>
          </div>

          <div className="hero-products">
            {heroProducts.map((product) => (
              <div className="hero-product" key={product.name}>
                <img
                  src={product.image}
                  alt={product.name}
                  loading="eager"
                />
              </div>
            ))}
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
