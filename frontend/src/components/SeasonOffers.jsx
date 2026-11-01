
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Tag,
  BatteryCharging,
  Cog,
  Droplets
} from 'lucide-react'

function SeasonOffers() {
  return (
    <section className="season-offers">
      <div className="wrap">
        <div className="season-offers-banner">

          {/* Texte des offres */}
          <div className="season-offers-content">

            <div className="season-offers-label">
              <Tag size={17} />
              <span>Offres de la saison</span>
            </div>

            <h2>
              Jusqu’à <span>-20%</span>
            </h2>

            <h3>sur une sélection.</h3>

            <p>
              Batteries, pompes, courroies et plus encore.
            </p>

            <Link to="/catalogue" className="season-offers-button">
              Voir les offres
              <ArrowRight size={19} />
            </Link>

          </div>

          {/* Icônes des produits */}
          <div className="season-offers-visual">

            <div className="season-icon-card">
              <BatteryCharging size={55} strokeWidth={1.5} />
            </div>

            <div className="season-icon-card">
              <Cog size={55} strokeWidth={1.5} />
            </div>

            <div className="season-icon-card">
              <Droplets size={55} strokeWidth={1.5} />
            </div>

            <div className="season-discount">
              -20%
            </div>

          </div>

        </div>
      </div>
    </section>
  )
}

export default SeasonOffers
