
const brands = [
  'Bosch',
  'SKF',
  'Michelin',
  'Kuhn',
  'Stihl',
  'Castrol',
  'Gates',
  'Irritec',
  'Total',
  'Claas',
  'Siemens',
]

function BrandNames() {
  return (
    <section className="brand-names">
      <div className="wrap">

        <div className="brand-names-heading">
          <h2>Nos marques partenaires</h2>
          <p>Les grandes marques à votre service.</p>
        </div>

        <div className="brand-names-list">
          {brands.map((brand) => (
            <span className="brand-name" key={brand}>
              {brand}
            </span>
          ))}
        </div>

      </div>
    </section>
  )
}

export default BrandNames
