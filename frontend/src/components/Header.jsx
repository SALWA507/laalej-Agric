
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Tractor,
  Factory,
  Droplets,
  Car,
  Monitor,
  Cog,
  ChevronRight,
  Menu,
  Search,
  UserRound,
  Heart,
  ShoppingCart,
  Wrench,
} from 'lucide-react'

import { fetchCategories } from '../services/api'

const categoryIcons = {
  'Pièces agricoles': Tractor,
  'Pièces industrielles': Factory,
  'Droguerie pro': Droplets,
  'Pièces auto': Car,
  'Informatique et Electronique': Monitor,
  'Machinisme agricole': Cog,
  'Irrigation & pompage': Droplets,
}

const subcategoriesData = {
  'Pièces agricoles': [
    {
      title: 'Pneumatiques & roues',
      items: ['Pneus agricoles', 'Jantes', 'Chambres à air', 'Roues jumelées'],
    },
    {
      title: 'Hydraulique',
      items: [
        'Pompes hydrauliques',
        'Vérins',
        'Distributeurs',
        'Flexibles hydrauliques',
      ],
    },
    {
      title: 'Transmission',
      items: [
        'Embrayages',
        'Cardans',
        'Boîtes de vitesses',
        'Arbres de prise de force',
      ],
    },
    {
      title: 'Travail du sol',
      items: [
        'Disques de herse',
        'Socs de charrue',
        'Dents de cultivateur',
        'Lames de rotavator',
      ],
    },
  ],

  'Pièces industrielles': [
    {
      title: 'Roulements',
      items: [
        'Roulements à billes',
        'Roulements à rouleaux',
        'Paliers',
        'Butées',
      ],
    },
    {
      title: 'Courroies & chaînes',
      items: [
        'Courroies trapézoïdales',
        'Courroies crantées',
        'Chaînes à rouleaux',
        'Pignons',
      ],
    },
    {
      title: 'Moteurs électriques',
      items: [
        'Moteurs triphasés',
        'Variateurs',
        'Réducteurs',
        'Accouplements',
      ],
    },
    {
      title: 'Étanchéité',
      items: ['Joints spi', 'Joints toriques', 'Garnitures', 'Presse-étoupes'],
    },
  ],

  'Droguerie pro': [
    {
      title: 'Huiles & lubrifiants',
      items: [
        'Huile moteur',
        'Huile hydraulique',
        'Huile de boîte',
        'Lubrifiants',
      ],
    },
    {
      title: 'Graisses',
      items: [
        'Graisse multi-usage',
        'Graisse haute température',
        'Graisse alimentaire',
        'Sprays',
      ],
    },
    {
      title: 'Nettoyage',
      items: [
        'Dégraissants',
        'Nettoyants freins',
        'Savons mains',
        'Chiffons',
      ],
    },
    {
      title: 'Protection',
      items: ['Antirouille', 'Peintures', 'Gants', 'Lunettes'],
    },
  ],

  'Machinisme agricole': [
    {
      title: 'Tracteurs',
      items: ['Tracteurs agricoles', 'Chargeurs', 'Accessoires'],
    },
    {
      title: 'Matériel agricole',
      items: ['Faucheuses', 'Presses', 'Pulvérisateurs'],
    },
  ],

  'Irrigation & pompage': [
    {
      title: 'Pompage',
      items: ['Pompes à eau', 'Pompes immergées', 'Motopompes'],
    },
    {
      title: 'Irrigation',
      items: ['Tuyaux', 'Goutte-à-goutte', 'Aspersion', 'Raccords'],
    },
  ],

  'Pièces auto': [
    {
      title: 'Moteur',
      items: ['Filtres', 'Courroies', 'Pompes', 'Joints'],
    },
    {
      title: 'Équipement',
      items: ['Freinage', 'Batteries', 'Éclairage', 'Suspension'],
    },
  ],

  'Informatique et Electronique': [
    {
      title: 'Informatique',
      items: ['Ordinateurs', 'Écrans', 'Accessoires'],
    },
    {
      title: 'Électronique',
      items: ['Câbles', 'Connecteurs', 'Composants'],
    },
  ],
}

function Header() {
  const searchInputRef = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()

  const [categories, setCategories] = useState([])
  const [selectedCategory, setSelectedCategory] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [showCategories, setShowCategories] = useState(false)
  const [activeCategory, setActiveCategory] = useState(null)

  const params = new URLSearchParams(location.search)

  const urlSearch =
    location.pathname === '/catalogue'
      ? params.get('search') ?? ''
      : ''

  useEffect(() => {
    async function loadCategories() {
      try {
        const result = await fetchCategories()
        const data = Array.isArray(result) ? result : result.data ?? []

        setCategories(data)

        if (data.length > 0) {
          setActiveCategory(data[0])
        }
      } catch (error) {
        console.error('Erreur chargement catégories:', error)
      }
    }

    loadCategories()
  }, [])

  // Synchroniser le champ de recherche et la catégorie avec l'URL
  useEffect(() => {
    setSearchInput(urlSearch)

    setSelectedCategory(
      location.pathname === '/catalogue'
        ? params.get('category_id') ?? ''
        : '',
    )

    setShowCategories(false)
  }, [location.pathname, location.search])

  // Recherche instantanée à chaque caractère
  function handleSearchChange(event) {
    const query = event.target.value
    setSearchInput(query)

    const searchParams = new URLSearchParams(location.search)

    if (query.trim()) {
      searchParams.set('search', query.trim())
    } else {
      searchParams.delete('search')
    }

    // Garder la catégorie sélectionnée pendant la recherche
    if (selectedCategory) {
      searchParams.set('category_id', selectedCategory)
    }

    const queryString = searchParams.toString()

    navigate(
      `/catalogue${queryString ? `?${queryString}` : ''}`,
      { replace: true },
    )

    setShowCategories(false)
  }

  function handleSearch(event) {
    event.preventDefault()

    const searchParams = new URLSearchParams()

    if (searchInput.trim()) {
      searchParams.set('search', searchInput.trim())
    }

    if (selectedCategory) {
      searchParams.set('category_id', selectedCategory)
    }

    navigate(
      `/catalogue${searchParams.toString() ? `?${searchParams}` : ''}`,
    )

    setShowCategories(false)
  }

  function handleCategoryChange(event) {
    const categoryId = event.target.value
    setSelectedCategory(categoryId)

    const searchParams = new URLSearchParams()

    if (searchInput.trim()) {
      searchParams.set('search', searchInput.trim())
    }

    if (categoryId) {
      searchParams.set('category_id', categoryId)
    }

    navigate(
      `/catalogue${searchParams.toString() ? `?${searchParams}` : ''}`,
      { replace: true },
    )
  }

  function openCategory(categoryId) {
    const searchParams = new URLSearchParams()

    if (urlSearch) searchParams.set('search', urlSearch)
    if (categoryId) searchParams.set('category_id', categoryId)

    setSelectedCategory(categoryId || '')

    setShowCategories(false)

    navigate(
      `/catalogue${searchParams.toString() ? `?${searchParams}` : ''}`,
    )
  }

  function openSubcategory(categoryId, item) {
    const searchParams = new URLSearchParams()

    searchParams.set('category_id', categoryId)
    searchParams.set('search', item)

    setSelectedCategory(String(categoryId))
    setSearchInput(item)
    setShowCategories(false)

    navigate(`/catalogue?${searchParams.toString()}`)
  }

  return (
    <header>
      <div className="wrap hr">
        <Link to="/" className="logo">
          laalej<i>.</i>
          <small>AGRICOLE</small>
        </Link>

        <form className="sb" role="search" onSubmit={handleSearch}>
          <select
            aria-label="Catégorie"
            value={selectedCategory}
            onChange={handleCategoryChange}
          >
            <option value="">Toutes les catégories</option>

            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>

          <input
            ref={searchInputRef}
            type="text"
            value={searchInput}
            onChange={handleSearchChange}
            aria-label="Rechercher"
            placeholder="Rechercher une pièce, une marque ou une référence"
          />

          <button type="submit" aria-label="Rechercher">
            <Search className="i" size={20} />
          </button>
        </form>

        <button
          type="button"
          className="hb"
          aria-label="Compte et commandes"
          onClick={() => navigate('/login')}
        >
          <UserRound className="i" size={21} />
          <span className="hb-copy">
            Bonjour, identifiez-vous
            <b>Compte et commandes</b>
          </span>
        </button>

        <button
          type="button"
          className="hb"
          aria-label="Favoris"
          onClick={() => navigate('/favoris')}
        >
          <Heart className="i" size={21} />
          <span>Favoris</span>
          <b className="n">0</b>
        </button>

        <button
          type="button"
          className="hb"
          aria-label="Panier"
          onClick={() => navigate('/panier')}
        >
          <ShoppingCart className="i" size={21} />
          <span>Panier</span>
          <b className="n">0</b>
        </button>
      </div>

      <div className="nw">
        <nav className="wrap nav" aria-label="Navigation principale">
          <button
            type="button"
            className="all"
            aria-expanded={showCategories}
            onClick={() => {
              setShowCategories((previous) => !previous)

              if (categories.length > 0) {
                setActiveCategory((current) => current ?? categories[0])
              }
            }}
          >
            <Menu className="i" size={20} />
            Toutes les catégories
          </button>

          <button
            type="button"
            className="red"
            onClick={() => navigate('/promotions')}
          >
            Promotions
          </button>

          {categories.map((category) => (
            <button
              type="button"
              key={category.id}
              onClick={() => openCategory(category.id)}
            >
              {category.name}
            </button>
          ))}
        </nav>

        {showCategories && (
          <div
            className="mega-menu"
            onMouseLeave={() => setShowCategories(false)}
          >
            <div className="mega-menu-content">
              <div className="mega-sidebar">
                {categories.map((category) => {
                  const Icon = categoryIcons[category.name] || Wrench

                  return (
                    <button
                      type="button"
                      key={category.id}
                      className={`mega-sidebar-item ${
                        activeCategory?.id === category.id ? 'active' : ''
                      }`}
                      onMouseEnter={() => setActiveCategory(category)}
                      onFocus={() => setActiveCategory(category)}
                      onClick={() => setActiveCategory(category)}
                    >
                      <Icon size={20} strokeWidth={1.8} />
                      <span>{category.name}</span>
                      <ChevronRight size={17} />
                    </button>
                  )
                })}
              </div>

              <div className="mega-panel">
                {activeCategory && (
                  <>
                    <div className="mega-panel-header">
                      <h3>{activeCategory.name}</h3>

                      <button
                        type="button"
                        className="mega-view-all"
                        onClick={() => openCategory(activeCategory.id)}
                      >
                        Voir toute la catégorie
                        <ChevronRight size={16} />
                      </button>
                    </div>

                    <div className="mega-sections">
                      {(subcategoriesData[activeCategory.name] ?? []).map(
                        (section) => (
                          <div
                            className="mega-subcategory"
                            key={section.title}
                          >
                            <h4>{section.title}</h4>

                            <ul>
                              {section.items.map((item) => (
                                <li key={item}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openSubcategory(activeCategory.id, item)
                                    }
                                  >
                                    {item}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ),
                      )}

                      {(subcategoriesData[activeCategory.name] ?? []).length ===
                        0 && (
                        <p className="mega-empty">
                          Découvrez prochainement nos sous-catégories.
                        </p>
                      )}
                    </div>

                    <div className="mega-quote">
                      Une pièce n’est pas listée ?{' '}
                      <strong>Demandez un devis</strong> – nos conseillers
                      la trouvent pour vous.
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}

export default Header
