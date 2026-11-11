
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
  ChevronDown,
  Check,
  Menu,
  Search,
  UserRound,
  Heart,
  ShoppingCart,
  Wrench,
  LogOut,
} from 'lucide-react'

import api, { fetchCategories } from '../services/api'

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
      items: ['Pompes hydrauliques', 'Vérins', 'Distributeurs', 'Flexibles hydrauliques'],
    },
    {
      title: 'Transmission',
      items: ['Embrayages', 'Cardans', 'Boîtes de vitesses', 'Arbres de prise de force'],
    },
    {
      title: 'Travail du sol',
      items: ['Disques de herse', 'Socs de charrue', 'Dents de cultivateur', 'Lames de rotavator'],
    },
  ],

  'Pièces industrielles': [
    {
      title: 'Roulements',
      items: ['Roulements à billes', 'Roulements à rouleaux', 'Paliers', 'Butées'],
    },
    {
      title: 'Courroies & chaînes',
      items: ['Courroies trapézoïdales', 'Courroies crantées', 'Chaînes à rouleaux', 'Pignons'],
    },
    {
      title: 'Moteurs électriques',
      items: ['Moteurs triphasés', 'Variateurs', 'Réducteurs', 'Accouplements'],
    },
    {
      title: 'Étanchéité',
      items: ['Joints spi', 'Joints toriques', 'Garnitures', 'Presse-étoupes'],
    },
  ],

  'Droguerie pro': [
    {
      title: 'Huiles & lubrifiants',
      items: ['Huile moteur', 'Huile hydraulique', 'Huile de boîte', 'Lubrifiants'],
    },
    {
      title: 'Graisses',
      items: ['Graisse multi-usage', 'Graisse haute température', 'Graisse alimentaire', 'Sprays'],
    },
    {
      title: 'Nettoyage',
      items: ['Dégraissants', 'Nettoyants freins', 'Savons mains', 'Chiffons'],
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
  const categoryDropdownRef = useRef(null)

  const navigate = useNavigate()
  const location = useLocation()

  const [categories, setCategories] = useState([])
  const [selectedCategory, setSelectedCategory] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const [showSearchCategories, setShowSearchCategories] = useState(false)
  const [showCategories, setShowCategories] = useState(false)
  const [activeCategory, setActiveCategory] = useState(null)

  const [favoriteCount, setFavoriteCount] = useState(0)
  const [cartCount, setCartCount] = useState(0)

  // Utilisateur connecté
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('auth_user')) || null
    } catch {
      return null
    }
  })

  const params = new URLSearchParams(location.search)

  const isPromotionsActive = location.pathname === '/promotions'
  const isCatalogueActive = location.pathname === '/catalogue'

  const activeNavCategoryId = isCatalogueActive
    ? params.get('category_id')
    : null

  const isAllCategoriesActive =
    isCatalogueActive && !activeNavCategoryId

  const urlSearch =
    location.pathname === '/catalogue'
      ? params.get('search') ?? ''
      : ''

  const selectedCategoryName =
    categories.find(
      (category) => String(category.id) === String(selectedCategory),
    )?.name || 'Toutes les catégories'

  // Charger les catégories
  useEffect(() => {
    async function loadCategories() {
      try {
        const result = await fetchCategories()
        const payload = result?.data ?? result

        const data = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.data)
            ? payload.data
            : Array.isArray(payload?.data?.data)
              ? payload.data.data
              : []

        setCategories(data)

        if (data.length > 0) {
          setActiveCategory(data[0])
        }
      } catch (error) {
        console.error('Erreur chargement catégories:', error)
        setCategories([])
      }
    }

    loadCategories()
  }, [])

  // Synchroniser l'utilisateur après navigation
  useEffect(() => {
    try {
      const savedUser = localStorage.getItem('auth_user')
      const token = localStorage.getItem('auth_token')

      setUser(token && savedUser ? JSON.parse(savedUser) : null)
    } catch {
      setUser(null)
    }
  }, [location.pathname])

  // Charger le nombre de favoris depuis Laravel
  useEffect(() => {
    let active = true

    const loadFavoriteCount = async () => {
      const token = localStorage.getItem('auth_token')

      if (!token) {
        if (active) {
          setFavoriteCount(0)
        }
        return
      }

      try {
        const response = await api.get('/favorites')
        const favorites = response.data.data || []

        if (active) {
          setFavoriteCount(favorites.length)
        }
      } catch (error) {
        console.error('Erreur chargement compteur favoris:', error)

        if (active) {
          setFavoriteCount(0)
        }

        if (error.response?.status === 401) {
          localStorage.removeItem('auth_token')
          localStorage.removeItem('auth_user')
          setUser(null)
        }
      }
    }

    loadFavoriteCount()

    const handleFavoritesUpdated = () => {
      loadFavoriteCount()
    }

    window.addEventListener('favorites-updated', handleFavoritesUpdated)

    return () => {
      active = false
      window.removeEventListener(
        'favorites-updated',
        handleFavoritesUpdated,
      )
    }
  }, [user, location.pathname])

  // Charger le nombre d'articles du panier depuis Laravel
  useEffect(() => {
    let active = true

    const loadCartCount = async () => {
      const token = localStorage.getItem('auth_token')

      if (!token) {
        if (active) {
          setCartCount(0)
        }
        return
      }

      try {
        const response = await api.get('/cart')

        if (active) {
          setCartCount(Number(response.data.total_quantity) || 0)
        }
      } catch (error) {
        console.error('Erreur chargement compteur panier:', error)

        if (active) {
          setCartCount(0)
        }

        if (error.response?.status === 401) {
          localStorage.removeItem('auth_token')
          localStorage.removeItem('auth_user')
          setUser(null)
        }
      }
    }

    loadCartCount()

    const handleCartUpdated = () => {
      loadCartCount()
    }

    window.addEventListener('cart-updated', handleCartUpdated)

    return () => {
      active = false
      window.removeEventListener('cart-updated', handleCartUpdated)
    }
  }, [user, location.pathname])

  // Déconnexion
  async function handleLogout() {
    try {
      await api.post('/logout')
    } catch (error) {
      console.error('Erreur déconnexion:', error)
    } finally {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')

      setUser(null)
      setFavoriteCount(0)
      setCartCount(0)

      navigate('/')
    }
  }

  // Fermer le dropdown en cliquant à l'extérieur
  useEffect(() => {
    function handleClickOutside(event) {
      if (
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(event.target)
      ) {
        setShowSearchCategories(false)
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setShowSearchCategories(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  // Synchroniser avec l'URL
  useEffect(() => {
    setSearchInput(urlSearch)

    setSelectedCategory(
      location.pathname === '/catalogue'
        ? params.get('category_id') ?? ''
        : '',
    )

    setShowCategories(false)
    setShowSearchCategories(false)
  }, [location.pathname, location.search])

  // Construire les paramètres de recherche
  function buildSearchParams(
    categoryId = selectedCategory,
    query = searchInput,
  ) {
    const searchParams = new URLSearchParams()

    if (query.trim()) {
      searchParams.set('search', query.trim())
    }

    if (categoryId) {
      searchParams.set('category_id', categoryId)
    }

    return searchParams
  }

  // Recherche instantanée
  function handleSearchChange(event) {
    const query = event.target.value
    setSearchInput(query)

    const searchParams = buildSearchParams(selectedCategory, query)
    const queryString = searchParams.toString()

    navigate(
      `/catalogue${queryString ? `?${queryString}` : ''}`,
      { replace: true },
    )

    setShowCategories(false)
  }

  // Recherche avec le bouton
  function handleSearch(event) {
    event.preventDefault()

    const searchParams = buildSearchParams()
    const queryString = searchParams.toString()

    navigate(`/catalogue${queryString ? `?${queryString}` : ''}`)

    setShowCategories(false)
    setShowSearchCategories(false)
  }

  // Sélectionner une catégorie dans la recherche
  function handleCategorySelect(categoryId) {
    const id = String(categoryId || '')

    setSelectedCategory(id)
    setShowSearchCategories(false)

    const searchParams = buildSearchParams(id)
    const queryString = searchParams.toString()

    navigate(
      `/catalogue${queryString ? `?${queryString}` : ''}`,
      { replace: true },
    )
  }

  // Ouvrir une catégorie
  function openCategory(categoryId) {
    const searchParams = new URLSearchParams()

    if (urlSearch) {
      searchParams.set('search', urlSearch)
    }

    if (categoryId) {
      searchParams.set('category_id', categoryId)
    }

    setSelectedCategory(String(categoryId || ''))
    setShowCategories(false)
    setShowSearchCategories(false)

    navigate(
      `/catalogue${searchParams.toString() ? `?${searchParams}` : ''}`,
    )
  }

  // Ouvrir une sous-catégorie
  function openSubcategory(categoryId, item) {
    const searchParams = new URLSearchParams()

    searchParams.set('category_id', categoryId)
    searchParams.set('search', item)

    setSelectedCategory(String(categoryId))
    setSearchInput(item)
    setShowCategories(false)
    setShowSearchCategories(false)

    navigate(`/catalogue?${searchParams.toString()}`)
  }

  return (
    <header>
      <div className="wrap hr">
        <Link to="/" className="logo">
          laalej<i>.</i>
          <small>AGRICOLE</small>
        </Link>

        {/* Search bar */}
        <form className="sb" role="search" onSubmit={handleSearch}>
          <div className="search-category" ref={categoryDropdownRef}>
            <button
              type="button"
              className={`search-category-trigger ${
                showSearchCategories ? 'is-open' : ''
              }`}
              aria-expanded={showSearchCategories}
              aria-haspopup="listbox"
              onClick={() =>
                setShowSearchCategories((previous) => !previous)
              }
            >
              <span className="search-category-label">
                {selectedCategoryName}
              </span>

              <ChevronDown
                size={17}
                className="search-category-chevron"
              />
            </button>

            {showSearchCategories && (
              <div className="search-category-dropdown" role="listbox">
                <button
                  type="button"
                  className={`search-category-option ${
                    !selectedCategory ? 'selected' : ''
                  }`}
                  onClick={() => handleCategorySelect('')}
                >
                  <span className="search-category-option-icon">
                    <Menu size={17} />
                  </span>

                  <span className="search-category-option-name">
                    Toutes les catégories
                  </span>

                  {!selectedCategory && <Check size={17} />}
                </button>

                <div className="search-category-divider" />

                {categories.map((category) => {
                  const Icon = categoryIcons[category.name] || Wrench
                  const isSelected =
                    String(selectedCategory) === String(category.id)

                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      key={category.id}
                      className={`search-category-option ${
                        isSelected ? 'selected' : ''
                      }`}
                      onClick={() => handleCategorySelect(category.id)}
                    >
                      <span className="search-category-option-icon">
                        <Icon size={17} />
                      </span>

                      <span className="search-category-option-name">
                        {category.name}
                      </span>

                      {isSelected && <Check size={17} />}
                    </button>
                  )
                })}

                {categories.length === 0 && (
                  <p className="search-category-empty">
                    Aucune catégorie disponible
                  </p>
                )}
              </div>
            )}
          </div>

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

        {/* Account */}
        <div className="hb">
          <UserRound className="i" size={21} />

          <span className="hb-copy">
            {user ? (
              <>
                Bienvenue, {user.first_name || user.name || 'Client'}
                <b>Compte et commandes</b>
              </>
            ) : (
              <>
                Bonjour, identifiez-vous
                <b>Compte et commandes</b>
              </>
            )}
          </span>

          {!user && (
            <button
              type="button"
              className="account-login-btn"
              onClick={() => navigate('/login')}
              aria-label="Se connecter"
            >
              Se connecter
            </button>
          )}
        </div>

        {/* Déconnexion */}
        {user && (
          <button
            type="button"
            className="hb"
            onClick={handleLogout}
            title="Déconnexion"
          >
            <LogOut className="i" size={20} />
            <span>Déconnexion</span>
          </button>
        )}

        {/* Favorites */}
        <button
          type="button"
          className="hb"
          aria-label={`Favoris : ${favoriteCount}`}
          onClick={() => navigate('/favorites')}
        >
          <Heart className="i" size={21} />
          <span>Favoris</span>
          <b className="n">{favoriteCount}</b>
        </button>

        {/* Cart */}
        <button
          type="button"
          className="hb"
          aria-label={`Panier : ${cartCount} articles`}
          onClick={() => navigate('/panier')}
        >
          <ShoppingCart className="i" size={21} />
          <span>Panier</span>
          <b className="n">{cartCount}</b>
        </button>
      </div>

      {/* Navigation */}
      <div className="nw">
        <nav className="wrap nav" aria-label="Navigation principale">

          {/* Toutes les catégories */}
          <button
            type="button"
            className={`all ${isAllCategoriesActive ? 'active' : ''}`}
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

          {/* Promotions */}
          <button
            type="button"
            className={isPromotionsActive ? 'active' : ''}
            onClick={() => {
              setShowCategories(false)
              navigate('/promotions')
            }}
          >
            Promotions
          </button>

          {/* Catégories */}
          {categories.map((category) => {
            const isActive =
              isCatalogueActive &&
              String(activeNavCategoryId) === String(category.id)

            return (
              <button
                type="button"
                key={category.id}
                className={isActive ? 'active' : ''}
                onClick={() => openCategory(category.id)}
              >
                {category.name}
              </button>
            )
          })}
        </nav>

        {/* Mega Menu */}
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

                      {(subcategoriesData[activeCategory.name] ?? []).length === 0 && (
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
