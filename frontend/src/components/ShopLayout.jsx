
import { useEffect, useRef, useState } from 'react'
import {
  Outlet,
  useNavigate,
  useSearchParams,
  useLocation,
} from 'react-router-dom'

import {
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  Check,
} from 'lucide-react'

import { fetchCategories } from '../services/api'

const BRANDS = [
  'Bosch',
  'Bosch Rexroth',
  'Castrol',
  'Claas',
  'Donaldson',
  'Gates',
  'Irritec',
  'Kuhn',
  'Massey Ferguson',
  'Michelin',
  'Renold',
  'SKF',
  'Siemens',
  'Stihl',
  'Total',
]

const SUBCATEGORIES = [
  'Huiles & lubrifiants',
  'Graisses',
  'Nettoyage',
  'Protection',
]

function ShopLayout() {
  const [categories, setCategories] = useState([])
  const [categoriesError, setCategoriesError] = useState(null)
  const [brandOpen, setBrandOpen] = useState(false)

  const brandRef = useRef(null)

  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()

  // Détecter la page ProductDetails
  const isProductDetails = location.pathname.startsWith('/produit/')

  const selectedCategory = searchParams.get('category_id') ?? ''
  const selectedSubcategory = searchParams.get('subcategory') ?? ''
  const selectedBrand = searchParams.get('brand') ?? ''
  const maxPrice = searchParams.get('max_price') ?? ''
  const inStockOnly = searchParams.get('in_stock') === '1'

  const [priceInput, setPriceInput] = useState(maxPrice)
  const priceTimerRef = useRef(null)

  useEffect(
    () => () => {
      window.clearTimeout(priceTimerRef.current)
    },
    [],
  )

  // Charger les catégories
  useEffect(() => {
    let active = true

    async function loadCategories() {
      try {
        const data = await fetchCategories()

        const categoryList = Array.isArray(data)
          ? data
          : Array.isArray(data?.data)
            ? data.data
            : []

        if (active) {
          setCategories(categoryList)
          setCategoriesError(null)
        }
      } catch (error) {
        console.error('Erreur chargement catégories:', error)

        if (active) {
          setCategoriesError('Impossible de charger les catégories.')
        }
      }
    }

    loadCategories()

    return () => {
      active = false
    }
  }, [])

  // Fermer le dropdown en cliquant à l'extérieur
  useEffect(() => {
    function handleOutsideClick(event) {
      if (
        brandRef.current &&
        !brandRef.current.contains(event.target)
      ) {
        setBrandOpen(false)
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setBrandOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  // Appliquer les filtres
  function applyFilters(changes) {
    const params = new URLSearchParams(searchParams)

    Object.entries(changes).forEach(([key, value]) => {
      if (value === '' || value === null || value === false) {
        params.delete(key)
      } else {
        params.set(key, String(value))
      }
    })

    navigate({
      pathname: '/catalogue',
      search: params.toString() ? `?${params.toString()}` : '',
    })
  }

  // Changer de catégorie
  function handleCategoryChange(categoryId) {
    applyFilters({
      category_id: categoryId,
      subcategory: '',
    })
  }

  // Changer de marque
  function handleBrandChange(brand) {
    applyFilters({ brand })
    setBrandOpen(false)
  }

  // Réinitialiser les filtres
  function handleReset() {
    setBrandOpen(false)
    navigate('/catalogue')
  }

  const hasActiveFilters =
    Boolean(selectedCategory) ||
    Boolean(selectedSubcategory) ||
    Boolean(selectedBrand) ||
    Boolean(maxPrice) ||
    inStockOnly ||
    Boolean(searchParams.get('search'))

  return (
    <section className="catalogue shop-page">
      <div className="wrap">
        <div
          className={`catalogue-layout ${
            isProductDetails ? 'no-sidebar' : ''
          }`}
        >

          {/* SIDEBAR : visible uniquement hors ProductDetails */}
          {!isProductDetails && (
            <aside className="catalogue-sidebar">

              <div className="catalogue-sidebar-heading">
                <h2>Filtres</h2>
                <SlidersHorizontal size={18} />
              </div>

              {/* CATÉGORIES */}
              <section className="sidebar-section">
                <div className="sidebar-section-heading">
                  <h3>Catégories</h3>
                  <span className="sidebar-section-count">
                    {categories.length}
                  </span>
                </div>

                <div
                  className="sidebar-radio-group"
                  role="radiogroup"
                  aria-label="Catégories"
                >
                  <label className="sidebar-radio-option">
                    <input
                      type="radio"
                      name="category"
                      value=""
                      checked={!selectedCategory}
                      onChange={() => handleCategoryChange('')}
                    />

                    <span className="sidebar-radio-circle" />

                    <span className="sidebar-radio-text">
                      Toutes les catégories
                    </span>
                  </label>

                  {categories.map((category) => (
                    <label
                      className="sidebar-radio-option"
                      key={category.id}
                    >
                      <input
                        type="radio"
                        name="category"
                        value={String(category.id)}
                        checked={
                          selectedCategory === String(category.id)
                        }
                        onChange={() =>
                          handleCategoryChange(category.id)
                        }
                      />

                      <span className="sidebar-radio-circle" />

                      <span className="sidebar-radio-text">
                        {category.name}
                      </span>
                    </label>
                  ))}
                </div>
              </section>

              <div className="sidebar-separator" />

              {/* SOUS-CATÉGORIES */}
              <section className="sidebar-section">
                <div className="sidebar-section-heading">
                  <h3>Sous-catégories</h3>
                </div>

                <div
                  className="sidebar-radio-group"
                  role="radiogroup"
                  aria-label="Sous-catégories"
                >
                  <label className="sidebar-radio-option">
                    <input
                      type="radio"
                      name="subcategory"
                      value=""
                      checked={!selectedSubcategory}
                      onChange={() =>
                        applyFilters({ subcategory: '' })
                      }
                    />

                    <span className="sidebar-radio-circle" />

                    <span className="sidebar-radio-text">
                      Toutes
                    </span>
                  </label>

                  {SUBCATEGORIES.map((subcategory) => (
                    <label
                      className="sidebar-radio-option"
                      key={subcategory}
                    >
                      <input
                        type="radio"
                        name="subcategory"
                        value={subcategory}
                        checked={
                          selectedSubcategory === subcategory
                        }
                        onChange={() =>
                          applyFilters({ subcategory })
                        }
                      />

                      <span className="sidebar-radio-circle" />

                      <span className="sidebar-radio-text">
                        {subcategory}
                      </span>
                    </label>
                  ))}
                </div>
              </section>

              <div className="sidebar-separator" />

              {/* MARQUES */}
              <section className="sidebar-section">
                <div className="sidebar-section-heading">
                  <h3>Marque</h3>
                </div>

                <div className="brand-dropdown" ref={brandRef}>
                  <button
                    type="button"
                    className={`brand-dropdown-trigger ${
                      brandOpen ? 'is-open' : ''
                    } ${selectedBrand ? 'has-value' : ''}`}
                    onClick={() =>
                      setBrandOpen((previous) => !previous)
                    }
                    aria-expanded={brandOpen}
                    aria-haspopup="listbox"
                  >
                    <span>
                      {selectedBrand || 'Toutes les marques'}
                    </span>

                    <ChevronDown
                      size={17}
                      className="brand-dropdown-arrow"
                    />
                  </button>

                  {brandOpen && (
                    <div
                      className="brand-dropdown-menu"
                      role="listbox"
                    >
                      <button
                        type="button"
                        className={`brand-dropdown-option ${
                          !selectedBrand ? 'selected' : ''
                        }`}
                        onClick={() => handleBrandChange('')}
                        role="option"
                        aria-selected={!selectedBrand}
                      >
                        <span>Toutes les marques</span>
                        {!selectedBrand && <Check size={16} />}
                      </button>

                      {BRANDS.map((brand) => (
                        <button
                          type="button"
                          key={brand}
                          className={`brand-dropdown-option ${
                            selectedBrand === brand ? 'selected' : ''
                          }`}
                          onClick={() => handleBrandChange(brand)}
                          role="option"
                          aria-selected={selectedBrand === brand}
                        >
                          <span>{brand}</span>

                          {selectedBrand === brand && (
                            <Check size={16} />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              <div className="sidebar-separator" />

              {/* PRIX */}
              <section className="sidebar-section">
                <h3>Prix maximum (DH)</h3>

                <div className="sidebar-price-input-wrapper">
                  <input
                    key={maxPrice}
                    type="number"
                    className="sidebar-price-input"
                    min="0"
                    max="20000"
                    step="100"
                    placeholder="Tous les prix"
                    value={priceInput}
                    onChange={(event) => {
                      const value = event.target.value
                      setPriceInput(value)

                      window.clearTimeout(priceTimerRef.current)

                      priceTimerRef.current = window.setTimeout(() => {
                        if (value === '') {
                          applyFilters({ max_price: '' })
                          return
                        }

                        const number = Math.min(
                          20000,
                          Math.max(0, Number(value))
                        )

                        applyFilters({ max_price: number })
                      }, 350)
                    }}
                  />

                  <span>DH</span>
                </div>

                <div className="sidebar-price-limits">
                  <span>Minimum : 0 DH</span>
                  <span>Maximum : 20 000 DH</span>
                </div>
              </section>

              <div className="sidebar-separator" />

              {/* STOCK */}
              <label className="sidebar-stock">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(event) =>
                    applyFilters({
                      in_stock: event.target.checked ? '1' : '',
                    })
                  }
                />

                <span>En stock uniquement</span>
              </label>

              {/* RÉINITIALISER */}
              <button
                type="button"
                className="sidebar-reset"
                onClick={handleReset}
                disabled={!hasActiveFilters}
              >
                <RotateCcw size={14} />
                Réinitialiser les filtres
              </button>

              {categoriesError && (
                <p className="sidebar-error">
                  {categoriesError}
                </p>
              )}
            </aside>
          )}

          {/* CONTENU PRINCIPAL */}
          <main className="catalogue-main">
            <Outlet />
          </main>

        </div>
      </div>
    </section>
  )
}

export default ShopLayout
