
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
} from 'lucide-react'

import {
  fetchCart,
  fetchCategories,
  fetchFavorites,
} from '../services/api'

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
  const searchTimerRef = useRef(null)

  const navigate = useNavigate()
  const location = useLocation()

  const [categories, setCategories] = useState([])
  const [selectedCategory, setSelectedCategory] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const [showSearchCategories, setShowSearchCategories] = useState(false)
  const [showCategories, setShowCategories] = useState(false)
  const [activeCategory, setActiveCategory] = useState(null)
  const [activeMenu, setActiveMenu] = useState('')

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

  // Nom et initiales de l'utilisateur connecté
  const userFirstName =
    user?.first_name ||
    user?.name?.trim()?.split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    'Mon compte'

  const userInitial = userFirstName.trim().charAt(0).toUpperCase() || 'U'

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
        const data = await fetchCategories()

        setCategories(data)
        setActiveCategory(data[0] ?? null)
      } catch (error) {
        console.error('Erreur chargement catégories:', error)
        setCategories([])
      }
    }

    loadCategories()
  }, [])

  useEffect(
    () => () => {
      window.clearTimeout(searchTimerRef.current)
    },
    [],
  )

  // Synchroniser l'utilisateur après navigation
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const savedUser = localStorage.getItem('auth_user')
        const token = localStorage.getItem('auth_token')
        const nextUser = token && savedUser ? JSON.parse(savedUser) : null

        setUser((current) =>
          JSON.stringify(current) === JSON.stringify(nextUser)
            ? current
            : nextUser,
        )
      } catch {
        setUser(null)
      }
    })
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
        const data = await fetchFavorites()
        const favorites = Array.isArray(data)
          ? data
          : Array.isArray(data?.data)
            ? data.data
            : []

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
  }, [user])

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
        const data = await fetchCart()

        if (active) {
          setCartCount(Number(data?.total_quantity) || 0)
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
  }, [user])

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
    const searchParams = new URLSearchParams(location.search)
    const nextSearch =
      location.pathname === '/catalogue'
        ? searchParams.get('search') ?? ''
        : ''
    const nextCategory =
      location.pathname === '/catalogue'
        ? searchParams.get('category_id') ?? ''
        : ''

    queueMicrotask(() => {
      setSearchInput(nextSearch)
      setSelectedCategory(nextCategory)
      setShowCategories(false)
      setShowSearchCategories(false)
      setActiveMenu('')
    })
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
    setShowCategories(false)

    window.clearTimeout(searchTimerRef.current)

    searchTimerRef.current = window.setTimeout(() => {
      const searchParams = buildSearchParams(selectedCategory, query)
      const queryString = searchParams.toString()

      navigate(
        `/catalogue${queryString ? `?${queryString}` : ''}`,
        { replace: true },
      )
    }, 350)
  }

  // Recherche avec le bouton
  function handleSearch(event) {
    event.preventDefault()

    window.clearTimeout(searchTimerRef.current)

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

  // Ouvrir le Mega Menu au survol de la navigation
  function openMegaMenu(menuType, category = null) {
    setShowCategories(true)
    setActiveMenu(menuType)

    if (category) {
      setActiveCategory(category)
    } else if (categories.length > 0) {
      setActiveCategory((current) => current ?? categories[0])
    }
  }

  // Fermer le Mega Menu lorsque la souris quitte toute la navigation
  function closeMegaMenu() {
    setShowCategories(false)
    setActiveMenu('')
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

        {/* Compte client : affichage adapté à l'état de connexion */}
        <div
          className="hb account-area"
          role="button"
          tabIndex={0}
          onClick={() => navigate(user ? '/mon-compte' : '/login')}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              navigate(user ? '/mon-compte' : '/login')
            }
          }}
          aria-label="Compte et commandes"
        >
          {user ? null : (
            <>
              <UserRound className="i" size={21} />
              <span className="hb-copy">
                Bonjour, identifiez-vous
                <b>Compte et commandes</b>
              </span>
            </>
          )}

          {user ? (
            <button
              type="button"
              className="account-avatar"
              onClick={(event) => {
                event.stopPropagation()
                navigate('/mon-compte')
              }}
              aria-label={`Ouvrir le compte de ${userFirstName}`}
              title={userFirstName}
            >
              {userInitial}
            </button>
          ) : (
            <button
              type="button"
              className="account-login-btn"
              onClick={(event) => {
                event.stopPropagation()
                navigate('/login')
              }}
              aria-label="Se connecter"
            >
              Se connecter
            </button>
          )}
        </div>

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
      <div
        className="nw"
        onMouseLeave={closeMegaMenu}
      >
        <nav className="wrap nav" aria-label="Navigation principale">
          {/* Toutes les catégories */}
          <button
            type="button"
            className={`all ${isAllCategoriesActive ? 'active' : ''}`}
            aria-expanded={showCategories}
            aria-haspopup="true"
            onMouseEnter={() => openMegaMenu('all')}
            onFocus={() => openMegaMenu('all')}
            onClick={() => {
              if (showCategories && activeMenu === 'all') {
                closeMegaMenu()
              } else {
                openMegaMenu('all')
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
            aria-expanded={showCategories && activeMenu === 'promotions'}
            onMouseEnter={() => openMegaMenu('promotions')}
            onFocus={() => openMegaMenu('promotions')}
            onClick={() => {
              closeMegaMenu()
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
                aria-expanded={
                  showCategories &&
                  activeMenu === String(category.id)
                }
                onMouseEnter={() =>
                  openMegaMenu(String(category.id), category)
                }
                onFocus={() =>
                  openMegaMenu(String(category.id), category)
                }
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
            onMouseEnter={() => setShowCategories(true)}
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
                        onClick={() => {
                          if (activeMenu === 'promotions') {
                            closeMegaMenu()
                            navigate('/promotions')
                          } else {
                            openCategory(activeCategory.id)
                          }
                        }}
                      >
                        {activeMenu === 'promotions'
                          ? 'Voir les promotions'
                          : 'Voir toute la catégorie'}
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
