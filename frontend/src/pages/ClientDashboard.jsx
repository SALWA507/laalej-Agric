
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Package,
  FileText,
  Tractor,
  Heart,
  MapPin,
  UserRound,
  Truck,
  LogOut,
  ShoppingCart,
  Clock3,
  CheckCircle2,
  Navigation,
  Phone,
  Menu,
  ChevronRight,
  ShieldCheck,
  MessageCircle,
  Printer,
  Cog,
  Wrench,
  Plus,
  X,
  Save,
  Droplets,
  Trash2,
} from 'lucide-react'

import api, {
  fetchEquipments,
  createEquipment,
  deleteEquipment,
} from '../services/api'

import './ClientDashboard.css'

const DRAFT_ORDER_STATUS = 'draft'
const DELIVERED_ORDER_STATUS = 'delivered'
const ORDER_TRACKING_STEP_COUNT = 4

const normalizeOrderStatus = (status) =>
  String(status || '').toLowerCase()

function ClientDashboard() {
  const navigate = useNavigate()

  // --------------------------------------------------
  // ÉTATS GÉNÉRAUX
  // --------------------------------------------------

  const [user, setUser] = useState(null)
  const [orders, setOrders] = useState([])
  const [cartItems, setCartItems] = useState([])
  const [quotes, setQuotes] = useState([])

  const [loading, setLoading] = useState(true)
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [quotesLoading, setQuotesLoading] = useState(false)

  const [ordersError, setOrdersError] = useState('')
  const [quotesError, setQuotesError] = useState('')
  const [error, setError] = useState('')

  const [activeSection, setActiveSection] = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const [orderFilter, setOrderFilter] = useState('all')
  const [reorderingOrderId, setReorderingOrderId] = useState(null)
  // --------------------------------------------------
  // PROFIL & FACTURATION
  // --------------------------------------------------

  const initialProfileForm = {
    first_name: '',
    last_name: '',
    phone: '',
    email: '',
    company_name: '',
    tax_id: '',
    city: '',
  }

  const [profileForm, setProfileForm] = useState(initialProfileForm)
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileSuccess, setProfileSuccess] = useState('')

  useEffect(() => {
    if (!user) return

    setProfileForm({
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      phone: user.phone || '',
      email: user.email || '',
      company_name: user.company_name || '',
      tax_id: user.tax_id || '',
      city: user.city || '',
    })
  }, [user])

  const handleProfileChange = (event) => {
    const { name, value } = event.target

    setProfileForm((current) => ({
      ...current,
      [name]: value,
    }))
  }

  const handleProfileSubmit = async (event) => {
    event.preventDefault()

    setProfileSaving(true)
    setProfileError('')
    setProfileSuccess('')

    try {
      const response = await api.put('/profile', profileForm)

      const updatedUser =
        response.data?.data ||
        response.data?.user ||
        response.data

      if (updatedUser && typeof updatedUser === 'object') {
        setUser((current) => ({ ...current, ...updatedUser }))
        localStorage.setItem(
          'auth_user',
          JSON.stringify({ ...user, ...updatedUser })
        )
      } else {
        setUser((current) => ({ ...current, ...profileForm }))
      }

      setProfileSuccess('Vos informations ont été mises à jour avec succès.')
    } catch (err) {
      console.error('Erreur mise à jour profil:', err)

      if (handleUnauthorized(err)) return

      const validationErrors = err.response?.data?.errors
      const firstValidationError = validationErrors
        ? Object.values(validationErrors).flat()[0]
        : null

      setProfileError(
        firstValidationError ||
        err.response?.data?.message ||
        'Impossible de mettre à jour vos informations.'
      )
    } finally {
      setProfileSaving(false)
    }
  }
  // --------------------------------------------------
  // FAVORIS
  // --------------------------------------------------

  const [favorites, setFavorites] = useState([])
  const [favoritesLoading, setFavoritesLoading] = useState(false)
  const [favoritesError, setFavoritesError] = useState('')
  const [removingFavoriteId, setRemovingFavoriteId] = useState(null)

  // --------------------------------------------------
  // PARC MATÉRIEL
  // --------------------------------------------------

  const [equipmentItems, setEquipmentItems] = useState([])
  const [equipmentLoading, setEquipmentLoading] = useState(false)
  const [equipmentError, setEquipmentError] = useState('')
  const [equipmentSaving, setEquipmentSaving] = useState(false)
  const [deletingEquipmentId, setDeletingEquipmentId] = useState(null)
  const [showEquipmentForm, setShowEquipmentForm] = useState(false)

  const initialEquipmentForm = {
    name: '',
    type: 'tractor',
    brand: '',
    model: '',
    year: '',
    engine: '',
    horsepower: '',
    chassis_reference: '',
    description: '',
  }

  const [equipmentForm, setEquipmentForm] = useState(initialEquipmentForm)

  // --------------------------------------------------
  // CARNET D'ADRESSES
  // --------------------------------------------------

  const [addresses, setAddresses] = useState([])
  const [addressesLoading, setAddressesLoading] = useState(false)
  const [addressesError, setAddressesError] = useState('')
  const [addressSaving, setAddressSaving] = useState(false)
  const [deletingAddressId, setDeletingAddressId] = useState(null)
  const [showAddressForm, setShowAddressForm] = useState(false)
  const [editingAddressId, setEditingAddressId] = useState(null)

  const initialAddressForm = {
    title: '',
    recipient_name: '',
    phone: '',
    address_line: '',
    city: '',
    postal_code: '',
    country: 'Maroc',
    is_default: false,
  }

  const [addressForm, setAddressForm] = useState(initialAddressForm)

  // --------------------------------------------------
  // FONCTION : ERREUR 401
  // --------------------------------------------------

  const handleUnauthorized = (err) => {
    if (err.response?.status !== 401) return false

    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_user')
    navigate('/login', { replace: true })

    return true
  }

  // --------------------------------------------------
  // CHARGEMENT INITIAL : CLIENT ET COMMANDES
  // --------------------------------------------------

  useEffect(() => {
    const loadDashboard = async () => {
      setLoading(true)
      setError('')

      try {
        const [userResponse, ordersResponse, cartResponse] =
          await Promise.all([
            api.get('/user'),
            api.get('/orders', { params: { per_page: 100 } }),
            api.get('/cart'),
          ])

        const userData =
          userResponse.data?.data ||
          userResponse.data?.user ||
          userResponse.data

        const ordersData =
          ordersResponse.data?.data?.data ||
          ordersResponse.data?.data ||
          ordersResponse.data?.orders ||
          ordersResponse.data

        const cartData = cartResponse.data?.data

        setUser(userData || null)
        setOrders(Array.isArray(ordersData) ? ordersData : [])
        setCartItems(Array.isArray(cartData) ? cartData : [])
      } catch (err) {
        console.error('Erreur chargement espace client:', err)

        if (handleUnauthorized(err)) return

        setError(
          err.response?.data?.message ||
          'Impossible de charger votre espace client.'
        )
      } finally {
        setLoading(false)
      }
    }

    loadDashboard()
  }, [])

  // --------------------------------------------------
  // CHARGEMENT DES FAVORIS
  // --------------------------------------------------

  const fetchFavorites = async () => {
    setFavoritesLoading(true)
    setFavoritesError('')

    try {
      const response = await api.get('/favorites')
      const data = response.data

      const favoriteList = Array.isArray(data)
        ? data
        : Array.isArray(data?.data)
          ? data.data
          : Array.isArray(data?.data?.data)
            ? data.data.data
            : Array.isArray(data?.favorites)
              ? data.favorites
              : Array.isArray(data?.data?.favorites)
                ? data.data.favorites
                : []

      setFavorites(favoriteList)
    } catch (err) {
      console.error('Erreur chargement favoris:', err)

      if (handleUnauthorized(err)) return

      setFavoritesError(
        err.response?.data?.message ||
        'Impossible de charger vos produits favoris.'
      )
    } finally {
      setFavoritesLoading(false)
    }
  }

  useEffect(() => {
    if (activeSection === 'favorites' || activeSection === 'overview') {
      fetchFavorites()
    }
  }, [activeSection])

  // --------------------------------------------------
  // SUPPRIMER UN FAVORI
  // --------------------------------------------------

  const handleRemoveFavorite = async (favorite) => {
    const product = favorite?.product || favorite

    const productId = favorite?.product_id || product?.id

    if (!productId) {
      setFavoritesError('Impossible d’identifier ce produit.')
      return
    }

    setRemovingFavoriteId(productId)
    setFavoritesError('')

    try {
      await api.delete(`/favorites/${productId}`)

      setFavorites((current) =>
        current.filter((item) => {
          const itemProduct = item?.product || item
          const itemId = item?.product_id || itemProduct?.id

          return Number(itemId) !== Number(productId)
        })
      )
    } catch (err) {
      console.error('Erreur suppression favori:', err)

      if (handleUnauthorized(err)) return

      setFavoritesError(
        err.response?.data?.message ||
        'Impossible de supprimer ce produit des favoris.'
      )
    } finally {
      setRemovingFavoriteId(null)
    }
  }

  // --------------------------------------------------
  // CHARGEMENT DU PARC MATÉRIEL
  // --------------------------------------------------

  const loadEquipments = async () => {
    setEquipmentLoading(true)
    setEquipmentError('')

    try {
      const response = await fetchEquipments()

      const equipments = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response?.data?.data)
          ? response.data.data
          : Array.isArray(response)
            ? response
            : []

      setEquipmentItems(equipments)
    } catch (err) {
      console.error('Erreur chargement matériel:', err)

      if (handleUnauthorized(err)) return

      setEquipmentError(
        err.response?.data?.message ||
        'Impossible de charger votre parc matériel.'
      )
    } finally {
      setEquipmentLoading(false)
    }
  }

  useEffect(() => {
    if (activeSection === 'equipment') {
      loadEquipments()
    }
  }, [activeSection])

  // --------------------------------------------------
  // FORMULAIRE MATÉRIEL
  // --------------------------------------------------

  const handleEquipmentChange = (event) => {
    const { name, value } = event.target

    setEquipmentForm((current) => ({
      ...current,
      [name]: value,
    }))
  }

  const handleEquipmentSubmit = async (event) => {
    event.preventDefault()

    if (!equipmentForm.name.trim()) return

    setEquipmentSaving(true)
    setEquipmentError('')

    const payload = {
      name: equipmentForm.name.trim(),
      type: equipmentForm.type,
      brand: equipmentForm.brand.trim() || null,
      model: equipmentForm.model.trim() || null,
      year: equipmentForm.year ? Number(equipmentForm.year) : null,
      engine: equipmentForm.engine.trim() || null,
      horsepower: equipmentForm.horsepower
        ? Number(equipmentForm.horsepower)
        : null,
      chassis_reference: equipmentForm.chassis_reference.trim() || null,
      description: equipmentForm.description.trim() || null,
    }

    try {
      const response = await createEquipment(payload)

      const newEquipment =
        response?.data?.data ||
        response?.data ||
        null

      if (newEquipment) {
        setEquipmentItems((current) => [newEquipment, ...current])
      } else {
        await loadEquipments()
      }

      setEquipmentForm(initialEquipmentForm)
      setShowEquipmentForm(false)
    } catch (err) {
      console.error('Erreur ajout matériel:', err)

      if (handleUnauthorized(err)) return

      const validationErrors = err.response?.data?.errors
      const firstValidationError = validationErrors
        ? Object.values(validationErrors).flat()[0]
        : null

      setEquipmentError(
        firstValidationError ||
        err.response?.data?.message ||
        'Impossible d’enregistrer ce matériel.'
      )
    } finally {
      setEquipmentSaving(false)
    }
  }

  const handleDeleteEquipment = async (equipmentId) => {
    const confirmed = window.confirm(
      'Voulez-vous vraiment supprimer ce matériel ?'
    )

    if (!confirmed) return

    setDeletingEquipmentId(equipmentId)
    setEquipmentError('')

    try {
      await deleteEquipment(equipmentId)

      setEquipmentItems((current) =>
        current.filter((item) => item.id !== equipmentId)
      )
    } catch (err) {
      console.error('Erreur suppression matériel:', err)

      if (handleUnauthorized(err)) return

      setEquipmentError(
        err.response?.data?.message ||
        'Impossible de supprimer ce matériel.'
      )
    } finally {
      setDeletingEquipmentId(null)
    }
  }

  // --------------------------------------------------
  // CHARGEMENT DES ADRESSES
  // --------------------------------------------------

  const fetchAddresses = async () => {
    setAddressesLoading(true)
    setAddressesError('')

    try {
      const response = await api.get('/addresses')

      const addressList = Array.isArray(response.data?.data)
        ? response.data.data
        : []

      setAddresses(addressList)
    } catch (err) {
      console.error('Erreur chargement adresses:', err)

      if (handleUnauthorized(err)) return

      setAddressesError(
        err.response?.data?.message ||
        'Impossible de charger vos adresses.'
      )
    } finally {
      setAddressesLoading(false)
    }
  }

  useEffect(() => {
    if (activeSection === 'addresses') {
      fetchAddresses()
    }
  }, [activeSection])

  // --------------------------------------------------
  // FORMULAIRE ADRESSES
  // --------------------------------------------------

  const handleAddressChange = (event) => {
    const { name, value, type, checked } = event.target

    setAddressForm((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const resetAddressForm = () => {
    setAddressForm(initialAddressForm)
    setEditingAddressId(null)
    setShowAddressForm(false)
  }

  const handleAddressSubmit = async (event) => {
    event.preventDefault()

    setAddressSaving(true)
    setAddressesError('')

    const payload = {
      title: addressForm.title.trim(),
      recipient_name: addressForm.recipient_name.trim(),
      phone: addressForm.phone.trim(),
      address_line: addressForm.address_line.trim(),
      city: addressForm.city.trim(),
      postal_code: addressForm.postal_code.trim(),
      country: addressForm.country.trim() || 'Maroc',
      is_default: Boolean(addressForm.is_default),
    }

    try {
      if (editingAddressId) {
        await api.put(`/addresses/${editingAddressId}`, payload)
      } else {
        await api.post('/addresses', payload)
      }

      await fetchAddresses()
      resetAddressForm()
    } catch (err) {
      console.error('Erreur enregistrement adresse:', err)

      if (handleUnauthorized(err)) return

      const validationErrors = err.response?.data?.errors
      const firstValidationError = validationErrors
        ? Object.values(validationErrors).flat()[0]
        : null

      setAddressesError(
        firstValidationError ||
        err.response?.data?.message ||
        'Impossible d’enregistrer cette adresse.'
      )
    } finally {
      setAddressSaving(false)
    }
  }

  const handleEditAddress = (address) => {
    setEditingAddressId(address.id)

    setAddressForm({
      title: address.title || '',
      recipient_name: address.recipient_name || '',
      phone: address.phone || '',
      address_line: address.address_line || '',
      city: address.city || '',
      postal_code: address.postal_code || '',
      country: address.country || 'Maroc',
      is_default: Boolean(address.is_default),
    })

    setShowAddressForm(true)
    setAddressesError('')
  }

  const handleDeleteAddress = async (addressId) => {
    const confirmed = window.confirm(
      'Voulez-vous vraiment supprimer cette adresse ?'
    )

    if (!confirmed) return

    setDeletingAddressId(addressId)
    setAddressesError('')

    try {
      await api.delete(`/addresses/${addressId}`)

      setAddresses((current) =>
        current.filter((address) => address.id !== addressId)
      )
    } catch (err) {
      console.error('Erreur suppression adresse:', err)

      if (handleUnauthorized(err)) return

      setAddressesError(
        err.response?.data?.message ||
        'Impossible de supprimer cette adresse.'
      )
    } finally {
      setDeletingAddressId(null)
    }
  }

  const handleSetDefaultAddress = async (addressId) => {
    setAddressesError('')

    try {
      await api.patch(`/addresses/${addressId}/default`)
      await fetchAddresses()
    } catch (err) {
      console.error('Erreur adresse par défaut:', err)

      if (handleUnauthorized(err)) return

      setAddressesError(
        err.response?.data?.message ||
        'Impossible de définir cette adresse par défaut.'
      )
    }
  }

  // --------------------------------------------------
  // CHARGEMENT DES DEVIS
  // --------------------------------------------------

  const fetchQuotes = async () => {
    setQuotesLoading(true)
    setQuotesError('')

    try {
      const response = await api.get('/price-requests')
      const responseData = response.data?.data

      const requests = Array.isArray(responseData?.data)
        ? responseData.data
        : Array.isArray(responseData)
          ? responseData
          : Array.isArray(response.data)
            ? response.data
            : []

      setQuotes(requests)
    } catch (err) {
      console.error('Erreur chargement devis:', err)

      if (handleUnauthorized(err)) return

      setQuotesError(
        err.response?.data?.message ||
        'Impossible de charger vos demandes de devis.'
      )
    } finally {
      setQuotesLoading(false)
    }
  }

  useEffect(() => {
    if (activeSection === 'quotes') {
      fetchQuotes()
    }
  }, [activeSection])

  // --------------------------------------------------
  // DÉCONNEXION
  // --------------------------------------------------

  const handleLogout = async () => {
    setLoggingOut(true)

    try {
      await api.post('/logout')
    } catch (err) {
      console.error('Erreur de déconnexion:', err)
    } finally {
      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')
      navigate('/login', { replace: true })
    }
  }

  // --------------------------------------------------
  // INFORMATIONS CLIENT
  // --------------------------------------------------

  const firstName = user?.first_name || user?.name || 'Client'
  const lastName = user?.last_name || ''
  const fullName = `${firstName} ${lastName}`.trim()

  const initials = `${firstName.charAt(0)}${lastName.charAt(0)}`
    .toUpperCase()

  const clientNumber = user?.id
    ? `CL-${String(user.id).padStart(4, '0')}`
    : 'CLIENT'

  // --------------------------------------------------
  // FORMATAGE
  // --------------------------------------------------

  const formatPrice = (price) => {
    return `${Number(price || 0).toLocaleString('fr-FR', {
      maximumFractionDigits: 2,
    })} DH`
  }

  const formatDate = (date) => {
    if (!date) return 'Date non disponible'

    const parsedDate = new Date(date)

    if (Number.isNaN(parsedDate.getTime())) {
      return 'Date non disponible'
    }

    return parsedDate.toLocaleDateString('fr-FR')
  }

  const formatDateTime = (date) => {
    if (!date) return 'Date non disponible'

    const parsedDate = new Date(date)

    if (Number.isNaN(parsedDate.getTime())) {
      return 'Date non disponible'
    }

    return `${parsedDate.toLocaleDateString('fr-FR')} à ${parsedDate.toLocaleTimeString(
      'fr-FR',
      {
        hour: '2-digit',
        minute: '2-digit',
      }
    )}`
  }

  // --------------------------------------------------
  // STATUTS COMMANDES
  // --------------------------------------------------

  const getOrderStatus = (status) => {
    const value = String(status || '').toLowerCase()

    const statuses = {
      pending: { label: 'En attente', color: 'pending' },
      confirmed: { label: 'Confirmée', color: 'confirmed' },
      processing: {
        label: 'En cours de préparation',
        color: 'processing',
      },
      shipped: { label: 'Expédiée', color: 'shipped' },
      delivered: { label: 'Livrée', color: 'delivered' },
      cancelled: { label: 'Annulée', color: 'cancelled' },
      draft: { label: 'En cours de finalisation', color: 'pending' },
    }

    return statuses[value] || {
      label: status || 'Non définie',
      color: 'pending',
    }
  }

  const getOrderProgress = (status) => {
    const value = String(status || '').toLowerCase()

    if (value === 'cancelled') return -1
    if (value === DELIVERED_ORDER_STATUS) return ORDER_TRACKING_STEP_COUNT
    if (value === 'shipped') return 2
    if (['confirmed', 'processing'].includes(value)) return 1

    return 0
  }

  // --------------------------------------------------
  // IMAGE PRODUIT
  // --------------------------------------------------

  const getProductImage = (item) => {
    const image =
      item?.product?.image_url ||
      item?.product?.image ||
      item?.product?.image_path ||
      item?.image_url ||
      item?.image ||
      null

    if (!image) return null
    if (/^https?:\/\//i.test(image)) return image

    const cleanPath = String(image)
      .replace(/^\/+/, '')
      .replace(/^storage\//, '')

    return `http://127.0.0.1:8000/storage/${cleanPath}`
  }

  // --------------------------------------------------
  // STATISTIQUES COMMANDES
  // --------------------------------------------------

  // Une commande dont le formulaire final n'a pas encore été validé n'est pas
  // enregistrée dans la table orders : elle est représentée par le panier.
  const draftOrder = cartItems.length
    ? {
        id: 'panier-en-cours',
        isDraft: true,
        status: DRAFT_ORDER_STATUS,
        order_number: 'En cours',
        created_at: cartItems.reduce(
          (oldest, item) =>
            !oldest || new Date(item.created_at) < new Date(oldest)
              ? item.created_at
              : oldest,
          null
        ),
        items: cartItems.map((item) => ({
          id: `panier-${item.id}`,
          product_id: item.product_id,
          product: item.product,
          product_name: item.product?.name || 'Produit',
          product_reference: item.product?.reference || '',
          quantity: Number(item.quantity || 0),
          unit_price: item.unit_price,
          line_total: item.line_total,
        })),
        total: cartItems.reduce(
          (sum, item) => sum + Number(item.line_total ?? 0),
          0
        ),
      }
    : null

  const inProgressOrders = draftOrder ? [draftOrder] : []

  const deliveredOrders = orders.filter(
    (order) =>
      normalizeOrderStatus(order.status) === DELIVERED_ORDER_STATUS
  )

  const allOrders = orders

  const filteredOrders =
    orderFilter === 'progress'
      ? inProgressOrders
      : orderFilter === 'delivered'
        ? deliveredOrders
        : allOrders

  const latestOrder = orders[0] || null

  const latestOrderItems = Array.isArray(latestOrder?.items)
    ? latestOrder.items
    : []

  const latestProductImage = latestOrderItems.length
    ? getProductImage(latestOrderItems[0])
    : null

  const tractorCount = equipmentItems.filter(
    (item) => item.type === 'tractor'
  ).length

  // --------------------------------------------------
  // STATUTS DEVIS
  // --------------------------------------------------

  const getQuoteProductName = (quote) => {
    return (
      quote?.product?.name ||
      quote?.product?.title ||
      quote?.product_name ||
      'Produit non renseigné'
    )
  }

  const getQuoteNumber = (quote) => {
    return quote?.quote_number || `DEV-${quote?.id}`
  }

  const getQuoteAmount = (quote) => {
    if (quote?.quoted_amount !== null && quote?.quoted_amount !== undefined) {
      return quote.quoted_amount
    }

    return quote?.subtotal
  }

  const handleQuoteWhatsApp = (quote) => {
    const message = [
      'Bonjour Laalej Agricole,',
      '',
      `Je souhaite avoir des informations concernant mon devis ${getQuoteNumber(quote)}.`,
      `Produit : ${getQuoteProductName(quote)}`,
      `Quantité : ${quote.quantity || 1}`,
      `Montant : ${formatPrice(getQuoteAmount(quote))}`,
      '',
      'Merci.',
    ].join('\n')

    const url = `https://wa.me/212658491089?text=${encodeURIComponent(message)}`

    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handlePrintQuote = (quote) => {
    const printWindow = window.open('', '_blank', 'width=900,height=700')

    if (!printWindow) {
      window.alert('Veuillez autoriser les fenêtres pop-up pour imprimer le devis.')
      return
    }

    const escapeHtml = (value) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;')

    const productName = getQuoteProductName(quote)
    const amount = getQuoteAmount(quote)

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="fr">
        <head>
          <meta charset="UTF-8" />
          <title>Devis ${escapeHtml(getQuoteNumber(quote))}</title>
          <style>
            * { box-sizing: border-box; }
            body {
              font-family: Arial, sans-serif;
              color: #17283d;
              padding: 40px;
              line-height: 1.6;
            }
            .header {
              display: flex;
              justify-content: space-between;
              border-bottom: 3px solid #e51d3f;
              padding-bottom: 20px;
            }
            .brand { font-size: 25px; font-weight: 800; }
            .brand span { color: #e51d3f; }
            h1 { margin-top: 30px; }
            .details {
              background: #f5f7fa;
              padding: 20px;
              margin: 25px 0;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-top: 20px;
            }
            th, td {
              border: 1px solid #dce2e9;
              padding: 13px;
              text-align: left;
            }
            th { background: #f1f3f6; }
            .total {
              text-align: right;
              font-size: 21px;
              font-weight: bold;
              margin-top: 25px;
            }
            .footer {
              margin-top: 60px;
              border-top: 1px solid #ddd;
              padding-top: 15px;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="brand">LA’ALEJ <span>AGRICOLE</span></div>
              <p>Pièces agricoles, industrielles et automobiles</p>
            </div>
            <div>
              <strong>DEVIS ${escapeHtml(getQuoteNumber(quote))}</strong>
              <p>Date : ${escapeHtml(formatDate(quote.quoted_at || quote.created_at))}</p>
            </div>
          </div>

          <h1>Votre devis</h1>

          <div class="details">
            <strong>Client :</strong> ${escapeHtml(fullName)}<br />
            <strong>Identifiant :</strong> ${escapeHtml(clientNumber)}<br />
            <strong>Conseiller :</strong> ${escapeHtml(quote.advisor_name || 'Non renseigné')}<br />
            <strong>Validité :</strong> ${escapeHtml(formatDate(quote.valid_until))}
          </div>

          <table>
            <thead>
              <tr>
                <th>Produit</th>
                <th>Quantité</th>
                <th>Prix unitaire</th>
                <th>Sous-total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${escapeHtml(productName)}</td>
                <td>${escapeHtml(quote.quantity || 1)}</td>
                <td>${escapeHtml(formatPrice(quote.unit_price))}</td>
                <td>${escapeHtml(formatPrice(quote.subtotal))}</td>
              </tr>
            </tbody>
          </table>

          <div class="total">
            Montant proposé :
            ${escapeHtml(
              amount !== null && amount !== undefined
                ? formatPrice(amount)
                : 'En attente'
            )}
          </div>

          <div class="footer">
            Laalej Agricole — Merci pour votre confiance.
          </div>

          <script>
            window.onload = function () {
              window.print();
            };
          </script>
        </body>
      </html>
    `)

    printWindow.document.close()
  }

  // --------------------------------------------------
  // NAVIGATION
  // --------------------------------------------------

  const menuItems = [
    { id: 'overview', label: "Vue d'ensemble", icon: LayoutDashboard },
    { id: 'orders', label: 'Mes Commandes', icon: Package, count: String(orders.length) },
    { id: 'quotes', label: 'Devis & Cotations', icon: FileText, count: String(quotes.length) },
    { id: 'equipment', label: 'Mon Parc Matériel', icon: Tractor },
    { id: 'favorites', label: 'Mes Favoris', icon: Heart, count: String(favorites.length) },
    { id: 'addresses', label: "Carnet d'Adresses", icon: MapPin },
    { id: 'profile', label: 'Profil & Sécurité', icon: ShieldCheck },
  ]

  const sectionTitles = {
    overview: "Vue d'ensemble",
    orders: 'Mes Commandes',
    quotes: 'Devis & Cotations',
    equipment: 'Mon Parc Matériel',
    favorites: 'Mes Favoris',
    addresses: "Carnet d'Adresses",
    profile: 'Profil & Sécurité',
  }

  const handleMenuClick = (id) => {
    setActiveSection(id)
    setSidebarOpen(false)
  }

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')

// Générer et imprimer la facture d'une commande
const handleInvoice = (order) => {
  const printWindow = window.open('', '_blank', 'width=1000,height=800')

  if (!printWindow) {
    window.alert('Veuillez autoriser les fenêtres pop-up pour imprimer la facture.')
    return
  }

  const items = Array.isArray(order.items) ? order.items : []
  const orderNumber = order.order_number || order.id
  const orderDate = formatDateTime(order.created_at)
  const paymentMethod =
    order.payment_method === 'cash_on_delivery'
      ? 'Paiement à la livraison'
      : order.payment_method || 'Paiement à la livraison'

  const customerName = [
    order.shipping_first_name,
    order.shipping_last_name,
  ].filter(Boolean).join(' ') || fullName

  const shippingAddress = [
    order.shipping_address,
    order.shipping_city,
    order.shipping_postal_code,
    order.shipping_country || 'Maroc',
  ].filter(Boolean).join(', ')

  const rows = items.map((item) => {
    const name = item.product_name || item.product?.name || 'Produit'
    const quantity = Number(item.quantity || 0)
    const unitPrice = Number(item.unit_price || 0)
    const lineTotal = Number(
      item.line_total ?? unitPrice * quantity
    )

    return `
      <tr>
        <td>
          <strong>${escapeHtml(name)}</strong>
          ${
            item.product_reference
              ? `<br><small>Réf. : ${escapeHtml(item.product_reference)}</small>`
              : ''
          }
        </td>
        <td>${quantity}</td>
        <td>${escapeHtml(formatPrice(unitPrice))}</td>
        <td>${escapeHtml(formatPrice(lineTotal))}</td>
      </tr>
    `
  }).join('')

  const total = Number(order.total || 0)

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="fr">
      <head>
        <meta charset="UTF-8" />
        <title>Facture ${escapeHtml(orderNumber)}</title>
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, sans-serif;
            color: #202b3c;
            padding: 40px;
            line-height: 1.6;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 20px;
            padding-bottom: 22px;
            border-bottom: 3px solid #e51d3f;
          }
          .brand {
            font-size: 25px;
            font-weight: 800;
            color: #17283d;
          }
          .brand span { color: #e51d3f; }
          .company-description {
            color: #687386;
            font-size: 13px;
          }
          .invoice-reference { text-align: right; }
          .invoice-reference h1 {
            margin: 0;
            font-size: 23px;
          }
          .invoice-reference p {
            margin: 5px 0;
            color: #687386;
          }
          .details {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
            margin: 30px 0;
          }
          .detail-box {
            padding: 18px;
            background: #f5f7fa;
            border-radius: 8px;
          }
          .detail-box h3 {
            margin: 0 0 12px;
            color: #e51d3f;
            font-size: 13px;
            text-transform: uppercase;
          }
          .detail-box p { margin: 5px 0; }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 25px;
          }
          th, td {
            padding: 13px;
            border: 1px solid #dce2e9;
            text-align: left;
          }
          th {
            background: #f1f3f6;
            font-size: 12px;
            text-transform: uppercase;
          }
          .totals {
            width: 320px;
            margin: 25px 0 0 auto;
          }
          .total-row {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            border-bottom: 1px solid #e5e9ef;
          }
          .grand-total {
            margin-top: 8px;
            padding: 14px;
            background: #17283d;
            color: white;
            font-size: 19px;
            font-weight: 800;
            display: flex;
            justify-content: space-between;
          }
          .footer {
            margin-top: 55px;
            padding-top: 15px;
            border-top: 1px solid #dce2e9;
            text-align: center;
            color: #687386;
            font-size: 12px;
          }
          @media print {
            body { padding: 10px; }
            .detail-box { break-inside: avoid; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="brand">LAALEJ <span>AGRICOLE</span></div>
            <div class="company-description">
              Société de Distribution de Matériel & Pièces Agricoles
            </div>
            <div class="company-description">Maroc</div>
          </div>

          <div class="invoice-reference">
            <h1>FACTURE</h1>
            <strong>#${escapeHtml(orderNumber)}</strong>
            <p>Date : ${escapeHtml(orderDate)}</p>
          </div>
        </div>

        <div class="details">
          <div class="detail-box">
            <h3>Client facturé</h3>
            <p><strong>${escapeHtml(customerName)}</strong></p>
            <p>${escapeHtml(order.shipping_email || user?.email || '')}</p>
            <p>${escapeHtml(order.shipping_phone || user?.phone || '')}</p>
            <p>${escapeHtml(shippingAddress || 'Adresse non renseignée')}</p>
          </div>

          <div class="detail-box">
            <h3>Paiement & livraison</h3>
            <p><strong>Paiement :</strong> ${escapeHtml(paymentMethod)}</p>
            <p><strong>Statut :</strong> ${escapeHtml(getOrderStatus(order.status).label)}</p>
            <p><strong>Livraison :</strong> ${escapeHtml(shippingAddress || 'Non renseignée')}</p>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Désignation</th>
              <th>Qté</th>
              <th>Prix unitaire</th>
              <th>Total TTC</th>
            </tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="4">Détails indisponibles</td></tr>'}
          </tbody>
        </table>

        <div class="totals">
          <div class="total-row">
            <span>Total de la commande</span>
            <strong>${escapeHtml(formatPrice(total))}</strong>
          </div>
          <div class="grand-total">
            <span>TOTAL TTC</span>
            <span>${escapeHtml(formatPrice(total))}</span>
          </div>
        </div>

        <div class="footer">
          LAALEJ AGRICOLE — Merci pour votre confiance.
        </div>

        <script>
          window.onload = function () {
            window.print();
          };
        </script>
      </body>
    </html>
  `)

  printWindow.document.close()
}

// Ajouter à nouveau les produits de la commande au panier

// Ajouter à nouveau les produits de la commande au panier
const handleReorder = async (order) => {
  const items = Array.isArray(order.items) ? order.items : []

  if (items.length === 0) {
    window.alert('Les produits de cette commande ne sont pas disponibles.')
    return
  }

  setReorderingOrderId(order.id)

  try {
    for (const item of items) {
      const productId = item.product_id || item.product?.id
      const quantity = Number(item.quantity || 1)

      if (!productId) {
        throw new Error(
          `Impossible d'identifier le produit : ${item.product_name || 'Produit'}`
        )
      }

      await api.post(`/cart/${productId}`, {
        quantity,
      })
    }

    navigate('/panier')
  } catch (err) {
    console.error('Erreur recommandation commande:', err)

    if (handleUnauthorized(err)) return

    window.alert(
      err.response?.data?.message ||
      err.message ||
      'Impossible de remettre cette commande dans votre panier.'
    )
  } finally {
    setReorderingOrderId(null)
  }
}


  // --------------------------------------------------
  // CHARGEMENT ET ERREUR
  // --------------------------------------------------

  if (loading) {
    return (
      <main className="client-loading">
        <div className="client-loader" />
        <p>Chargement de votre espace client...</p>
      </main>
    )
  }

  if (error) {
    return (
      <main className="client-error">
        <ShieldCheck size={36} />
        <h2>{error}</h2>
        <Link to="/">Retour à l'accueil</Link>
      </main>
    )
  }

  // --------------------------------------------------
  // AFFICHAGE PRINCIPAL
  // --------------------------------------------------

  return (
    <main className="client-dashboard">
      <div className="client-breadcrumb">
        <Link to="/">Accueil</Link>
        <ChevronRight size={14} />
        <span>Mon Espace Client</span>
      </div>

      <div className="client-dashboard-layout">
        {sidebarOpen && (
          <button
            type="button"
            className="client-sidebar-overlay"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fermer le menu"
          />
        )}

        {/* SIDEBAR */}
        <aside className={`client-sidebar ${sidebarOpen ? 'is-open' : ''}`}>
          <div className="client-sidebar-top">
            <div className="client-profile">
              <div className="client-profile-avatar">
                {initials || 'CL'}
              </div>

              <div className="client-profile-info">
                <div className="client-profile-name">{fullName}</div>
                <div className="client-profile-location">
                  {user?.city || user?.address || 'Client Laalej Agricole'}
                </div>
              </div>

              <span className="client-pro-badge">CLIENT</span>
            </div>

            <div className="client-number">
              <span>Identifiant client</span>
              <strong>{clientNumber}</strong>
            </div>
          </div>

          <nav className="client-sidebar-nav">
            <span className="client-nav-label">MON COMPTE</span>

            {menuItems.map((item) => {
              const Icon = item.icon

              return (
                <button
                  key={item.id}
                  type="button"
                  className={`client-nav-item ${activeSection === item.id ? 'active' : ''}`}
                  onClick={() => handleMenuClick(item.id)}
                >
                  <Icon size={18} strokeWidth={1.8} />
                  <span>{item.label}</span>

                  {item.count !== undefined && (
                    <span className="client-nav-count">{item.count}</span>
                  )}
                </button>
              )
            })}
          </nav>

          <div className="client-sidebar-bottom">
            <Link to="/mes-demandes-de-devis" className="client-nav-item">
              <FileText size={18} />
              <span>Mes demandes de devis</span>
            </Link>

            <Link to="/suivi-colis" className="client-nav-item">
              <Truck size={18} />
              <span>Suivi colis</span>
            </Link>

            <button
              type="button"
              className="client-nav-item client-logout"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              <LogOut size={18} />
              <span>{loggingOut ? 'Déconnexion...' : 'Déconnexion'}</span>
            </button>
          </div>
        </aside>

        {/* CONTENU PRINCIPAL */}
        <section className="client-main-content">
          <div className="client-mobile-header">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu size={23} />
            </button>

            <span>Mon Espace Client</span>

            <div className="client-mobile-avatar">
              {initials || 'CL'}
            </div>
          </div>

                    {/* ==========================================
              MES FAVORIS
          ========================================== */}

          {activeSection === 'favorites' ? (
            <div className="client-favorites-section">
              <div className="client-favorites-panel">

                <div className="client-favorites-heading">
                  <div>


                    <h1>Mes Produits Favoris</h1>

                    <p>
                      Retrouvez facilement les produits que vous avez enregistrés.
                    </p>
                  </div>

                  <Link to="/catalogue" className="client-order-button">
                    <ShoppingCart size={18} />
                    Découvrir les produits
                  </Link>
                </div>

                {favoritesLoading ? (
                  <div className="client-orders-message">
                    <div className="client-loader" />
                    <p>Chargement de vos produits favoris...</p>
                  </div>
                ) : favoritesError ? (
                  <div className="client-orders-message client-orders-error">
                    <p>{favoritesError}</p>

                    <button type="button" onClick={fetchFavorites}>
                      Réessayer
                    </button>
                  </div>
                ) : favorites.length === 0 ? (
                  <div className="client-orders-message client-favorites-empty">
                    <Heart size={42} />

                    <h2>Votre liste de favoris est vide</h2>

                    <p>
                      Ajoutez vos produits préférés depuis notre catalogue
                      pour les retrouver ici.
                    </p>

                    <Link to="/catalogue" className="client-order-button">
                      Explorer le catalogue
                    </Link>
                  </div>
                ) : (
                  <>
                    <div className="client-favorites-count">
                      <Heart size={18} />
                      <span>
                        {favorites.length} produit(s) enregistré(s)
                      </span>
                    </div>

                    <div className="client-favorites-grid">
                      {favorites.map((favorite) => {
                        const product = favorite?.product || favorite
                        const productId = favorite?.product_id || product?.id

                        const productName =
                          product?.name ||
                          product?.title ||
                          'Produit sans nom'

                        const productBrand =
                          product?.brand?.name ||
                          product?.brand_name ||
                          (typeof product?.brand === 'string'
                            ? product.brand
                            : '')

                        const productPrice =
                          product?.discounted_price ?? product?.price ?? 0

                        const productImage = getProductImage(favorite)

                        const isRemoving =
                          Number(removingFavoriteId) === Number(productId)

                        return (
                          <article
                            className="client-favorite-card"
                            key={productId}
                          >
                            <div className="client-favorite-image">
                              {productImage && (
                                <img
                                  src={productImage}
                                  alt={productName}
                                  onError={(event) => {
                                    event.currentTarget.style.display = 'none'

                                    const fallback =
                                      event.currentTarget.parentElement.querySelector(
                                        '.client-favorite-image-placeholder'
                                      )

                                    if (fallback) {
                                      fallback.style.display = 'flex'
                                    }
                                  }}
                                />
                              )}

                              <div
                                className="client-favorite-image-placeholder"
                                style={{
                                  display: productImage ? 'none' : 'flex',
                                }}
                              >
                                <Package size={38} />
                              </div>
                            </div>

                            <div className="client-favorite-info">
                              {productBrand && (
                                <span className="client-favorite-brand">
                                  {productBrand}
                                </span>
                              )}

                              <h3>{productName}</h3>

                              <strong className="client-favorite-price">
                                {formatPrice(productPrice)}
                              </strong>

                              <div className="client-favorite-actions">
                                <Link
                                  to={`/catalogue?search=${encodeURIComponent(
                                    productName
                                  )}`}
                                  className="client-favorite-view"
                                >
                                  Voir le produit
                                  <ChevronRight size={16} />
                                </Link>

                                <button
                                  type="button"
                                  className="client-favorite-remove"
                                  onClick={() =>
                                    handleRemoveFavorite(favorite)
                                  }
                                  disabled={isRemoving}
                                  title="Retirer des favoris"
                                  aria-label={`Retirer ${productName} des favoris`}
                                >
                                  {isRemoving ? (
                                    <span>...</span>
                                  ) : (
                                    <Trash2 size={17} />
                                  )}
                                </button>
                              </div>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  </>
                )}

              </div>
            </div>
          ) : activeSection === 'quotes' ? (
            /* ==========================================
               DEVIS & COTATIONS
            ========================================== */

            <div className="client-quotes-section">
              <div className="client-quotes-title">
                <div>
                  <h1>Mes Demandes de Devis</h1>
                  <p>
                    Cotations personnalisées pour pièces d'usure,
                    filtration en gros et matériel d'irrigation.
                  </p>
                </div>

                <Link to="/mes-demandes-de-devis" className="client-new-quote">
                  + Nouveau Devis
                </Link>
              </div>

              {quotesLoading ? (
                <div className="client-orders-message">
                  <div className="client-loader" />
                  <p>Chargement de vos demandes de devis...</p>
                </div>
              ) : quotesError ? (
                <div className="client-orders-message client-orders-error">
                  <p>{quotesError}</p>
                  <button type="button" onClick={fetchQuotes}>Réessayer</button>
                </div>
              ) : quotes.length === 0 ? (
                <div className="client-orders-message client-quotes-empty">
                  <h2>Vous n'avez pas encore de demande de devis</h2>
                  <p>Créez une demande sur-mesure depuis notre formulaire dédié.</p>
                  <Link to="/mes-demandes-de-devis" className="client-new-quote">
                    + Nouveau Devis
                  </Link>
                </div>
              ) : (
                <div className="client-quotes-list">
                  {quotes.map((quote) => {
                    const productName = getQuoteProductName(quote)
                    const statusValue = String(quote.status || '').toLowerCase()

                    const hasFinalAmount =
                      quote.quoted_amount !== null &&
                      quote.quoted_amount !== undefined

                    const isValidated =
                      ['quoted', 'approved'].includes(statusValue) &&
                      hasFinalAmount

                    const productText = [
                      productName,
                      quote.product_variant?.name,
                      quote.notes,
                    ].filter(Boolean).join(' ').toLowerCase()

                    const isIrrigation =
                      /pompe|irrigation|arrosage|immerg|solaire|eau/.test(productText)

                    const isMachinery =
                      /tracteur|pneu|agricole|machinisme|moteur/.test(productText)

                    const QuoteProductIcon = isIrrigation
                      ? Droplets
                      : isMachinery
                        ? Tractor
                        : Cog

                    const productDescription =
                      quote.product_variant?.name ||
                      quote.notes ||
                      quote.product?.description ||
                      ''

                    const statusLabel =
                      statusValue === 'rejected'
                        ? 'Demande refusée'
                        : statusValue === 'cancelled'
                          ? 'Demande annulée'
                          : isValidated
                            ? 'Devis disponible'
                            : 'En cours de traitement'

                    return (
                      <article className="client-quote-card" key={quote.id}>
                        <div className="client-quote-header">
                          <div className="client-quote-reference">
                            <strong>Devis #{getQuoteNumber(quote)}</strong>
                            <span>{formatDate(quote.created_at)}</span>
                          </div>

                          <span className={`client-quote-status ${statusValue}`}>
                            {statusLabel}
                          </span>
                        </div>

                        <div className="client-quote-product">
                          <div className="client-quote-product-icon">
                            <QuoteProductIcon size={27} strokeWidth={1.8} />
                          </div>

                          <div className="client-quote-product-info">
                            <h3>{productName}</h3>
                            {productDescription && <p>{productDescription}</p>}
                          </div>

                          <strong className="client-quote-price">
                            {isValidated
                              ? `${formatPrice(quote.quoted_amount)} HT`
                              : 'En attente de confirmation'}
                          </strong>
                        </div>

                        <div className="client-quote-confirmation">
                          <span className="client-quote-confirmation-dot" />
                          {isValidated
                            ? 'Devis disponible pour confirmation'
                            : statusValue === 'rejected'
                              ? 'Cette demande a été refusée'
                              : 'Votre demande est en cours de traitement'}
                        </div>

                        {isValidated && (
                          <div className="client-quote-footer">
                            <span>
                              Conseiller assigné : {quote.advisor_name || 'Non renseigné'}
                            </span>

                            <div className="client-quote-actions">
                              <button
                                type="button"
                                className="client-quote-whatsapp"
                                onClick={() => handleQuoteWhatsApp(quote)}
                              >
                                <MessageCircle size={16} />
                                Valider sur WhatsApp
                              </button>

                              <button
                                type="button"
                                className="client-quote-print"
                                onClick={() => handlePrintQuote(quote)}
                              >
                                <Printer size={16} />
                                Imprimer le devis
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </div>

          ) : activeSection === 'orders' ? (
            /* ==========================================
               HISTORIQUE DES COMMANDES
            ========================================== */

            <div className="client-orders-section">
              <div className="client-welcome">
                <div>

                  <h1>Historique de vos commandes</h1>
                  <p>
                    Consultez l'historique complet, téléchargez vos factures
                    ou relancez une commande en 1 clic.
                  </p>
                </div>
              </div>

              <div className="client-order-filters">
                <button
                  type="button"
                  className={orderFilter === 'all' ? 'active' : ''}
                  onClick={() => setOrderFilter('all')}
                >
                  Toutes <span>{allOrders.length}</span>
                </button>

                <button
                  type="button"
                  className={orderFilter === 'progress' ? 'active' : ''}
                  onClick={() => setOrderFilter('progress')}
                >
                  En cours <span>{inProgressOrders.length}</span>
                </button>

                <button
                  type="button"
                  className={orderFilter === 'delivered' ? 'active' : ''}
                  onClick={() => setOrderFilter('delivered')}
                >
                  Livrées <span>{deliveredOrders.length}</span>
                </button>
              </div>

              {ordersLoading ? (
                <div className="client-orders-message">
                  <div className="client-loader" />
                  <p>Chargement de vos commandes...</p>
                </div>
              ) : ordersError ? (
                <div className="client-orders-message client-orders-error">
                  <Package size={35} />
                  <p>{ordersError}</p>
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="client-orders-message">
                  <Package size={42} />
                  <h2>Aucune commande trouvée</h2>
                  <p>
                    {orderFilter === 'all'
                      ? "Vous n'avez pas encore effectué de commande."
                      : orderFilter === 'progress'
                        ? "Vous n'avez aucune commande en cours de finalisation."
                        : "Aucune commande livrée pour le moment."}
                  </p>
                  <Link to="/catalogue" className="client-order-button">
                    Découvrir nos produits
                  </Link>
                </div>
              ) : (
                <div className="client-orders-list">
                  {filteredOrders.map((order) => {
                    const status = getOrderStatus(order.status)
                    const items = Array.isArray(order.items) ? order.items : []
                    const isDraft = Boolean(order.isDraft)

                    return (
                      <article className="client-history-card" key={order.id}>
                        <div className="client-history-header">
                          <div>
                            <h2>
                              {isDraft
                                ? 'Commande en cours'
                                : `Commande #${order.order_number || order.id}`}
                            </h2>
                            <span className="client-history-date">
                              {isDraft
                                ? 'En attente de finalisation'
                                : `Passée le ${formatDateTime(order.created_at)}`}
                            </span>
                          </div>

                          <span className={`client-history-status ${status.color}`}>
                            <span className="client-status-dot" />
                            {status.label}
                          </span>
                        </div>

                        <div className="client-history-products">
                          {items.length > 0 ? (
                            items.map((item) => {
                              const productImage = getProductImage(item)

                              return (
                                <div className="client-history-product" key={item.id}>
                                  <div className="client-history-product-image">
                                    {productImage && (
                                      <img
                                        src={productImage}
                                        alt={item.product_name || 'Produit'}
                                        onError={(event) => {
                                          event.currentTarget.style.display = 'none'
                                          const fallback = event.currentTarget.parentElement.querySelector(
                                            '.client-history-product-placeholder'
                                          )
                                          if (fallback) fallback.style.display = 'flex'
                                        }}
                                      />
                                    )}

                                    <span
                                      className="client-history-product-placeholder"
                                      style={{ display: productImage ? 'none' : 'flex' }}
                                    >
                                      <Package size={30} />
                                    </span>
                                  </div>

                                  <div className="client-history-product-info">
                                    <h3>{item.product_name || 'Produit'}</h3>

                                    {item.product_reference && (
                                      <span className="client-history-reference">
                                        Réf. : {item.product_reference}
                                      </span>
                                    )}

                                    <p>
                                      Quantité : {item.quantity}
                                      {' · '}
                                      {formatPrice(item.unit_price)} / unité
                                    </p>
                                  </div>

                                  <strong className="client-history-product-total">
                                    {formatPrice(item.line_total)}
                                  </strong>
                                </div>
                              )
                            })
                          ) : (
                            <p className="client-order-no-items">
                              Détails des produits non disponibles.
                            </p>
                          )}
                        </div>

                        <div className="client-history-total">
                          <div>
                            <span>Total TTC :</span>
                            <strong>{formatPrice(order.total)}</strong>
                          </div>
                          <span className="client-history-payment">
                            {isDraft
                              ? 'Commande non finalisée'
                              : 'Paiement à la livraison'}
                          </span>
                        </div>

                        <div className="client-history-address">
                          <MapPin size={16} />
                          <span>
                            {order.shipping_address || 'Adresse non renseignée'}
                            {order.shipping_city ? `, ${order.shipping_city}` : ''}
                          </span>
                        </div>

                        <div className="client-history-actions">
                          {isDraft ? (
                            <Link to="/panier" className="client-action-track">
                              <ShoppingCart size={16} />
                              Finaliser ma commande
                            </Link>
                          ) : (
                            <>
                              <Link to="/suivi-colis" className="client-action-track">
                                <Truck size={16} />
                                Suivre le colis
                              </Link>

                              <button
                                type="button"
                                className="client-action-invoice"
                                onClick={() => handleInvoice(order)}
                              >
                                <Printer size={16} />
                                Facture
                              </button>

                              <button
                                type="button"
                                className="client-action-reorder"
                                onClick={() => handleReorder(order)}
                                disabled={reorderingOrderId === order.id}
                              >
                                <ShoppingCart size={16} />
                                {reorderingOrderId === order.id
                                  ? 'Ajout au panier...'
                                  : 'Recommander'}
                              </button>
                            </>
                          )}
                        </div>

                      </article>
                    )
                  })}
                </div>
              )}
            </div>

          ) : activeSection === 'overview' ? (
            /* ==========================================
               VUE D'ENSEMBLE
            ========================================== */

            <>
              <div className="client-welcome">
                <div>

                  <h1>Bienvenue dans votre espace, {firstName} !</h1>
                  <p>
                    Suivez vos commandes agricoles, gérez votre parc matériel
                    et profitez de vos services Laalej Agricole.
                  </p>
                </div>

                <Link to="/catalogue" className="client-order-button">
                  <ShoppingCart size={18} />
                  Commander une pièce
                </Link>
              </div>

              <div className="client-stats-grid">
                <div className="client-stat-card">
                  <div className="client-stat-top">
                    <span className="client-stat-icon blue"><Package size={21} /></span>
                    <span className="client-stat-trend">Total</span>
                  </div>
                  <strong>{orders.length}</strong>
                  <span>Commandes totales</span>
                </div>

                <div className="client-stat-card">
                  <div className="client-stat-top">
                    <span className="client-stat-icon orange"><Truck size={21} /></span>
                    <span className="client-stat-trend">En cours</span>
                  </div>
                  <strong>{inProgressOrders.length}</strong>
                  <span>Commandes en cours</span>
                </div>

                <div className="client-stat-card">
                  <div className="client-stat-top">
                    <span className="client-stat-icon purple"><Tractor size={21} /></span>
                    <span className="client-stat-trend">Matériel</span>
                  </div>
                  <strong>{tractorCount}</strong>
                  <span>Tracteurs au parc</span>
                </div>

                <div className="client-stat-card">
                  <div className="client-stat-top">
                    <span className="client-stat-icon red"><Heart size={21} /></span>
                    <span className="client-stat-trend">Favoris</span>
                  </div>
                  <strong>{favorites.length}</strong>
                  <span>Pièces favorites</span>
                </div>
              </div>

              <div className="client-shipment-card">
                <div className="client-shipment-heading">
                  <div>
                    <span className="client-section-eyebrow">SUIVI DE COMMANDE</span>
                    <h2>
                      {latestOrder
                        ? <>Dernière commande : <strong>#{latestOrder.order_number || latestOrder.id}</strong></>
                        : 'Votre dernière commande apparaîtra ici'}
                    </h2>
                  </div>

                  {latestOrder && (
                    <span className="client-shipment-status">
                      <span />
                      {getOrderStatus(latestOrder.status).label}
                    </span>
                  )}
                </div>

                {latestOrder ? (
                  <>
                    <div className="client-shipment-body">
                      <div className="client-product-visual">
                        {latestProductImage && (
                          <img
                            src={latestProductImage}
                            alt={latestOrderItems[0]?.product_name || 'Produit commandé'}
                            onError={(event) => {
                              event.currentTarget.style.display = 'none'
                              const fallback = event.currentTarget.parentElement.querySelector(
                                '.client-product-image-fallback'
                              )
                              if (fallback) fallback.style.display = 'flex'
                            }}
                          />
                        )}

                        <div
                          className="client-product-image-fallback"
                          style={{ display: latestProductImage ? 'none' : 'flex' }}
                        >
                          <Package size={42} strokeWidth={1.5} />
                        </div>
                      </div>

                      <div className="client-shipment-info">
                        <h3>Commande #{latestOrder.order_number || latestOrder.id}</h3>

                        <p className="client-product-name">
                          {latestOrderItems
                            .map((item) => (
                              `${item.product_name || item.product?.name || 'Produit'} × ${item.quantity}`
                            ))
                            .join(' · ') || 'Détails des produits non disponibles'}
                        </p>

                        <div className="client-shipment-destination">
                          <MapPin size={16} />
                          <span>Destination : {latestOrder.shipping_city || 'Non renseignée'}</span>
                        </div>

                        <div className="client-shipment-carrier">
                          <Clock3 size={16} />
                          <span>Date de commande : {formatDate(latestOrder.created_at)}</span>
                        </div>
                      </div>

                      <div className="client-shipment-price">
                        <strong>{formatPrice(latestOrder.total)}</strong>
                        <span>{getOrderStatus(latestOrder.status).label}</span>
                      </div>
                    </div>

                    <div className="client-shipment-footer">
                      {(() => {
                        const progress = getOrderProgress(latestOrder.status)
                        const isDelivered = progress === ORDER_TRACKING_STEP_COUNT

                        const steps = [
                          { label: 'Reçue', Icon: CheckCircle2 },
                          { label: 'Préparation', Icon: Clock3 },
                          { label: 'Expédition', Icon: Truck },
                          { label: 'Livrée', Icon: CheckCircle2 },
                        ]

                        return (
                          <>
                            <div className="client-shipment-progress">
                              {steps.map(({ Icon, label }, index) => {
                                const isDone =
                                  progress >= 0 &&
                                  (isDelivered || index < progress)
                                const isCurrent =
                                  progress >= 0 &&
                                  !isDelivered &&
                                  index === progress

                                return (
                                  <div className="client-progress-item" key={label}>
                                    <span
                                      className={
                                        isDone
                                          ? 'completed'
                                          : isCurrent
                                            ? 'current'
                                            : ''
                                      }
                                    >
                                      <Icon size={19} strokeWidth={1.8} />
                                    </span>

                                    {index < steps.length - 1 && (
                                      <div
                                        className={`client-progress-line ${
                                          isDone ? 'completed-line' : ''
                                        }`}
                                      />
                                    )}
                                  </div>
                                )
                              })}
                            </div>

                            <div className="client-progress-labels">
                              {steps.map((step, index) => {
                                const isDone =
                                  progress >= 0 &&
                                  (isDelivered || index < progress)
                                const isCurrent =
                                  progress >= 0 &&
                                  !isDelivered &&
                                  index === progress

                                return (
                                  <span
                                    key={step.label}
                                    className={
                                      isDone
                                        ? 'completed'
                                        : isCurrent
                                          ? 'active'
                                          : ''
                                    }
                                  >
                                    {step.label}
                                  </span>
                                )
                              })}
                            </div>
                          </>
                        )
                      })()}

                      <button
                        type="button"
                        className="client-tracking-link"
                        onClick={() => navigate('/suivi-colis')}
                      >
                        Voir mes commandes
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="client-orders-message">
                    <Package size={38} />
                    <h2>Aucune commande pour le moment</h2>
                    <p>Passez votre première commande pour la retrouver ici.</p>
                    <Link to="/catalogue" className="client-order-button">
                      Découvrir nos produits
                    </Link>
                  </div>
                )}

                {ordersError && (
                  <p className="client-orders-error">{ordersError}</p>
                )}
              </div>

              <div className="client-advisor-card">
                <div className="client-advisor-icon">
                  <Tractor size={29} />
                </div>

                <div className="client-advisor-content">
                  <h3>Besoin d'un conseil technique agricole ?</h3>
                  <p>
                    Votre conseiller pièces et machinisme dédié est disponible
                    pour vous assister.
                  </p>
                  <div className="client-advisor-phone">
                    <Phone size={15} />
                    +212 6 58 49 10 89
                  </div>
                </div>

                <a
                  href="https://wa.me/212658491089"
                  target="_blank"
                  rel="noreferrer"
                  className="client-whatsapp-button"
                >
                  WhatsApp Direct
                </a>
              </div>
            </>


            ) : activeSection === 'equipment' ? (
              /* ==========================================
                 PARC MATÉRIEL AGRICOLE
              ========================================== */

              <div className="client-equipment-section">
                <div className="client-equipment-panel">

                  <div className="client-equipment-heading">
                    <div>

                      <h1>Mon Parc de Matériel Agricole</h1>
                      <p>
                        Enregistrez vos tracteurs et machines pour trouver
                        instantanément les filtres, courroies et pièces adaptées.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="client-equipment-add"
                      onClick={() => {
                        setShowEquipmentForm((current) => !current)
                        setEquipmentError('')
                      }}
                    >
                      {showEquipmentForm ? (
                        <X size={18} />
                      ) : (
                        <Plus size={18} />
                      )}
                      {showEquipmentForm
                        ? 'Fermer'
                        : 'Ajouter un tracteur / matériel'}
                    </button>
                  </div>

                  {equipmentError && (
                    <div className="client-orders-message client-orders-error">
                      <p>{equipmentError}</p>
                      <button type="button" onClick={loadEquipments}>
                        Réessayer
                      </button>
                    </div>
                  )}

                  {showEquipmentForm && (
                    <form
                      className="client-equipment-form"
                      onSubmit={handleEquipmentSubmit}
                    >
                      <div className="client-equipment-form-title">
                        <h2>Ajouter un matériel</h2>
                        <p>
                          Renseignez les informations principales de votre équipement.
                        </p>
                      </div>

                      <div className="client-equipment-form-grid">
                        <label>
                          Nom du matériel *
                          <input
                            type="text"
                            name="name"
                            value={equipmentForm.name}
                            onChange={handleEquipmentChange}
                            placeholder="Ex. Massey Ferguson 390"
                            required
                          />
                        </label>

                        <label>
                          Type de matériel
                          <select
                            name="type"
                            value={equipmentForm.type}
                            onChange={handleEquipmentChange}
                          >
                            <option value="tractor">Tracteur</option>
                            <option value="machine">Machine agricole</option>
                            <option value="implement">Outil agricole</option>
                          </select>
                        </label>

                        <label>
                          Marque
                          <input
                            type="text"
                            name="brand"
                            value={equipmentForm.brand}
                            onChange={handleEquipmentChange}
                            placeholder="Ex. Massey Ferguson"
                          />
                        </label>

                        <label>
                          Modèle
                          <input
                            type="text"
                            name="model"
                            value={equipmentForm.model}
                            onChange={handleEquipmentChange}
                            placeholder="Ex. 390"
                          />
                        </label>

                        <label>
                          Année
                          <input
                            type="number"
                            name="year"
                            min="1950"
                            max="2099"
                            value={equipmentForm.year}
                            onChange={handleEquipmentChange}
                            placeholder="Ex. 2021"
                          />
                        </label>

                        <label>
                          Moteur
                          <input
                            type="text"
                            name="engine"
                            value={equipmentForm.engine}
                            onChange={handleEquipmentChange}
                            placeholder="Ex. Perkins 4.248"
                          />
                        </label>

                        <label>
                          Puissance (CV)
                          <input
                            type="number"
                            name="horsepower"
                            min="1"
                            max="65535"
                            value={equipmentForm.horsepower}
                            onChange={handleEquipmentChange}
                            placeholder="Ex. 80"
                          />
                        </label>

                        <label>
                          Référence châssis
                          <input
                            type="text"
                            name="chassis_reference"
                            value={equipmentForm.chassis_reference}
                            onChange={handleEquipmentChange}
                            placeholder="Référence / numéro de série"
                          />
                        </label>

                        <label className="client-equipment-form-full">
                          Détails complémentaires
                          <input
                            type="text"
                            name="description"
                            value={equipmentForm.description}
                            onChange={handleEquipmentChange}
                            placeholder="Ex. Pointes carbures, socs et versoirs..."
                          />
                        </label>
                      </div>

                      <div className="client-equipment-form-actions">
                        <button
                          type="button"
                          className="client-equipment-cancel"
                          onClick={() => {
                            setShowEquipmentForm(false)
                            setEquipmentForm(initialEquipmentForm)
                          }}
                          disabled={equipmentSaving}
                        >
                          Annuler
                        </button>

                        <button
                          type="submit"
                          className="client-equipment-save"
                          disabled={equipmentSaving}
                        >
                          {equipmentSaving ? (
                            'Enregistrement...'
                          ) : (
                            <>
                              <Save size={16} />
                              Enregistrer le matériel
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  )}

                  {equipmentLoading ? (
                    <div className="client-orders-message">
                      <div className="client-loader" />
                      <p>Chargement de votre parc matériel...</p>
                    </div>
                  ) : equipmentItems.length > 0 ? (
                    <>
                      <div className="client-equipment-list-heading">

                        <span>
                          {equipmentItems.length} équipement(s)
                        </span>
                      </div>

                      <div className="client-equipment-grid">
                        {equipmentItems.map((item) => {
                          const isTractor = item.type === 'tractor'
                          const EquipmentIcon = isTractor ? Tractor : Cog

                          const typeLabel =
                            item.type === 'tractor'
                              ? 'TRACTEUR'
                              : item.type === 'machine'
                                ? 'MACHINE AGRICOLE'
                                : 'OUTIL AGRICOLE'

                          return (
                            <article
                              className="client-equipment-card"
                              key={item.id}
                            >
                              <div className="client-equipment-card-top">
                                <span className="client-equipment-type">
                                  {typeLabel}
                                </span>

                                <button
                                  type="button"
                                  className="client-equipment-delete"
                                  onClick={() =>
                                    handleDeleteEquipment(item.id)
                                  }
                                  disabled={
                                    deletingEquipmentId === item.id
                                  }
                                  title="Supprimer ce matériel"
                                  aria-label="Supprimer ce matériel"
                                >
                                  {deletingEquipmentId === item.id ? (
                                    <span>...</span>
                                  ) : (
                                    <Trash2 size={17} />
                                  )}
                                </button>
                              </div>



                              <div className="client-equipment-card-main">
                                <div className="client-equipment-icon">
                                  <EquipmentIcon size={25} strokeWidth={1.7} />
                                </div>

                                <div className="client-equipment-card-content">
                                  <h2>{item.name}</h2>

                                  <div className="client-equipment-details">
                                    {(item.brand || item.model) && (
                                      <p>
                                        {item.brand && (
                                          <>
                                            Marque : <strong>{item.brand}</strong>
                                          </>
                                        )}
                                        {item.brand && item.model && ' · '}
                                        {item.model && (
                                          <>
                                            Modèle : <strong>{item.model}</strong>
                                          </>
                                        )}
                                      </p>
                                    )}

                                    {(item.year || item.engine) && (
                                      <p>
                                        {item.year && (
                                          <>
                                            Année : <strong>{item.year}</strong>
                                          </>
                                        )}
                                        {item.year && item.engine && ' · '}
                                        {item.engine && (
                                          <>
                                            Moteur : <strong>{item.engine}</strong>
                                          </>
                                        )}
                                      </p>
                                    )}

                                    {(item.horsepower || item.chassis_reference) && (
                                      <p>
                                        {item.horsepower && (
                                          <>
                                            Puissance : <strong>{item.horsepower} CV</strong>
                                          </>
                                        )}
                                        {item.horsepower && item.chassis_reference && ' · '}
                                        {item.chassis_reference && (
                                          <>
                                            Réf. châssis : <strong>{item.chassis_reference}</strong>
                                          </>
                                        )}
                                      </p>
                                    )}

                                    {item.description && (
                                      <p className="client-equipment-extra">
                                        {item.description}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <Link
                                to={`/catalogue?search=${encodeURIComponent(item.name)}`}
                                className="client-equipment-compatible"
                              >
                                <Wrench size={16} />
                                <span>Pièces compatibles</span>
                                <ChevronRight size={16} />
                              </Link>
                            </article>
                          )
                        })}
                      </div>
                    </>
                  ) : (
                    <div className="client-orders-message">
                      <Tractor size={42} />
                      <h2>Votre parc matériel est vide</h2>
                      <p>
                        Ajoutez votre premier tracteur ou matériel agricole
                        pour retrouver facilement les pièces compatibles.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : activeSection === 'addresses' ? (


            /* ==========================================
               CARNET D'ADRESSES
            ========================================== */

           <div className="client-addresses-section">
  <div className="client-addresses-panel">

    <div className="client-addresses-heading">
                <div>

                  <h1>Mon Carnet d'Adresses</h1>
                  <p>
                    Gérez vos adresses de livraison et choisissez
                    votre adresse par défaut.
                  </p>
                </div>

                <button
                  type="button"
                  className="client-address-add"
                  onClick={() => {
                    if (showAddressForm) {
                      resetAddressForm()
                    } else {
                      setAddressForm(initialAddressForm)
                      setEditingAddressId(null)
                      setShowAddressForm(true)
                      setAddressesError('')
                    }
                  }}
                >
                  {showAddressForm ? (
                    <>
                      <X size={18} />
                      Fermer
                    </>
                  ) : (
                    <>
                      <Plus size={18} />
                      Nouvelle adresse
                    </>
                  )}
                </button>
              </div>

              {addressesError && (
                <div className="client-orders-message client-orders-error">
                  <p>{addressesError}</p>
                  <button type="button" onClick={fetchAddresses}>Réessayer</button>
                </div>
              )}

              {showAddressForm && (
                <form className="client-address-form" onSubmit={handleAddressSubmit}>
                  <div className="client-address-form-title">
                    <h2>
                      {editingAddressId
                        ? "Modifier l'adresse"
                        : 'Ajouter une nouvelle adresse'}
                    </h2>
                    <p>Remplissez les informations de votre adresse de livraison.</p>
                  </div>

                  <div className="client-address-form-grid">
                    <label>
                      Nom de l'adresse *
                      <input
                        type="text"
                        name="title"
                        value={addressForm.title}
                        onChange={handleAddressChange}
                        placeholder="Ex. Maison, Travail, Ferme..."
                        required
                      />
                    </label>

                    <label>
                      Nom complet du destinataire *
                      <input
                        type="text"
                        name="recipient_name"
                        value={addressForm.recipient_name}
                        onChange={handleAddressChange}
                        placeholder="Votre nom complet"
                        required
                      />
                    </label>

                    <label>
                      Téléphone *
                      <input
                        type="tel"
                        name="phone"
                        value={addressForm.phone}
                        onChange={handleAddressChange}
                        placeholder="Ex. 06 12 34 56 78"
                        required
                      />
                    </label>

                    <label>
                      Ville *
                      <input
                        type="text"
                        name="city"
                        value={addressForm.city}
                        onChange={handleAddressChange}
                        placeholder="Ex. Casablanca"
                        required
                      />
                    </label>

                    <label className="client-address-form-full">
                      Adresse complète *
                      <input
                        type="text"
                        name="address_line"
                        value={addressForm.address_line}
                        onChange={handleAddressChange}
                        placeholder="Rue, quartier, numéro..."
                        required
                      />
                    </label>

                    <label>
                      Code postal *
                      <input
                        type="text"
                        name="postal_code"
                        value={addressForm.postal_code}
                        onChange={handleAddressChange}
                        placeholder="Ex. 20000"
                        required
                      />
                    </label>

                    <label>
                      Pays
                      <input
                        type="text"
                        name="country"
                        value={addressForm.country}
                        onChange={handleAddressChange}
                        placeholder="Maroc"
                      />
                    </label>
                  </div>

                  <label className="client-address-default-checkbox">
                    <input
                      type="checkbox"
                      name="is_default"
                      checked={addressForm.is_default}
                      onChange={handleAddressChange}
                    />
                    <span>Définir comme adresse de livraison par défaut</span>
                  </label>

                  <div className="client-address-form-actions">
                    <button
                      type="button"
                      className="client-address-cancel"
                      onClick={resetAddressForm}
                      disabled={addressSaving}
                    >
                      Annuler
                    </button>

                    <button
                      type="submit"
                      className="client-address-save"
                      disabled={addressSaving}
                    >
                      {addressSaving ? (
                        'Enregistrement...'
                      ) : (
                        <>
                          <Save size={17} />
                          {editingAddressId
                            ? 'Enregistrer les modifications'
                            : "Enregistrer l'adresse"}
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {addressesLoading ? (
                <div className="client-orders-message">
                  <div className="client-loader" />
                  <p>Chargement de vos adresses...</p>
                </div>
              ) : addresses.length > 0 ? (
                <div className="client-addresses-grid">
                  {addresses.map((address) => (
                    <article
                      className={`client-address-card ${address.is_default ? 'is-default' : ''}`}
                      key={address.id}
                    >
                      <div className="client-address-card-header">
                        <div className="client-address-card-icon">
                          <MapPin size={23} />
                        </div>

                        <div className="client-address-card-title">
                          <h2>{address.title}</h2>

                          {address.is_default && (
                            <span className="client-address-default-badge">
                              <CheckCircle2 size={14} />
                              Adresse par défaut
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="client-address-details">
                        <p className="client-address-recipient">
                          <UserRound size={16} />
                          <strong>{address.recipient_name}</strong>
                        </p>

                        <p>
                          <Phone size={16} />
                          {address.phone}
                        </p>

                        <p>
                          <Navigation size={16} />
                          {address.address_line}
                        </p>

                        <p>
                          <MapPin size={16} />
                          {address.postal_code}, {address.city}
                        </p>

                        <p className="client-address-country">
                          {address.country || 'Maroc'}
                        </p>
                      </div>

                      <div className="client-address-card-actions">
                        {!address.is_default && (
                          <button
                            type="button"
                            className="client-address-set-default"
                            onClick={() => handleSetDefaultAddress(address.id)}
                          >
                            <CheckCircle2 size={16} />
                            Définir par défaut
                          </button>
                        )}

                        <button
                          type="button"
                          className="client-address-edit"
                          onClick={() => handleEditAddress(address)}
                        >
                          <FileText size={16} />
                          Modifier
                        </button>

                        <button
                          type="button"
                          className="client-address-delete"
                          onClick={() => handleDeleteAddress(address.id)}
                          disabled={deletingAddressId === address.id}
                        >
                          {deletingAddressId === address.id ? (
                            '...'
                          ) : (
                            <>
                              <Trash2 size={16} />
                              Supprimer
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                !showAddressForm && (
                  <div className="client-orders-message client-addresses-empty">
                    <MapPin size={42} />
                    <h2>Votre carnet d'adresses est vide</h2>
                    <p>
                      Ajoutez votre première adresse pour faciliter
                      vos prochaines commandes.
                    </p>
                    <button
                      type="button"
                      className="client-address-add"
                      onClick={() => {
                        setAddressForm(initialAddressForm)
                        setEditingAddressId(null)
                        setShowAddressForm(true)
                      }}
                    >
                      <Plus size={17} />
                      Ajouter ma première adresse
                    </button>
                  </div>
                )
              )}
            </div>

                            </div>

                    ) : activeSection === 'profile' ? (
            /* ==========================================
               PROFIL & SÉCURITÉ
            ========================================== */

            <div className="client-profile-settings">
              <div className="client-profile-settings-heading">

                <h1>Profil & Sécurité</h1>
                <p>
                  Gérez vos informations personnelles et vos coordonnées
                  de facturation.
                </p>
              </div>

              <form
                className="client-profile-form"
                onSubmit={handleProfileSubmit}
              >
                <div className="client-profile-form-heading">
                  <div className="client-profile-form-icon">
                    <UserRound size={23} />
                  </div>

                  <div>
                    <h2>Informations du Compte & Facturation</h2>
                    <p>
                      Mettez à jour vos informations de contact et vos
                      coordonnées fiscales pour la facturation d'exploitation.
                    </p>
                  </div>
                </div>

                {profileError && (
                  <div className="client-profile-alert error">
                    {profileError}
                  </div>
                )}

                {profileSuccess && (
                  <div className="client-profile-alert success">
                    <CheckCircle2 size={17} />
                    {profileSuccess}
                  </div>
                )}

                <div className="client-profile-form-grid">
                  <label>
                    Prénom
                    <input
                      type="text"
                      name="first_name"
                      value={profileForm.first_name}
                      onChange={handleProfileChange}
                      placeholder="Votre prénom"
                      required
                    />
                  </label>

                  <label>
                    Nom
                    <input
                      type="text"
                      name="last_name"
                      value={profileForm.last_name}
                      onChange={handleProfileChange}
                      placeholder="Votre nom"
                      required
                    />
                  </label>

                  <label>
                    Téléphone de contact
                    <input
                      type="tel"
                      name="phone"
                      value={profileForm.phone}
                      onChange={handleProfileChange}
                      placeholder="Ex. 06 12 34 56 78"
                    />
                  </label>

                  <label>
                    Email
                    <input
                      type="email"
                      name="email"
                      value={profileForm.email}
                      onChange={handleProfileChange}
                      placeholder="exemple@email.com"
                      required
                    />
                  </label>

                  <label className="client-profile-form-full">
                    Nom de l'Exploitation / Société
                    <input
                      type="text"
                      name="company_name"
                      value={profileForm.company_name}
                      onChange={handleProfileChange}
                      placeholder="Nom de votre exploitation ou société"
                    />
                  </label>

                  <label className="client-profile-form-full">
                    Identifiant Fiscal / Numéro ICE (Pour Factures)
                    <input
                      type="text"
                      name="tax_id"
                      value={profileForm.tax_id}
                      onChange={handleProfileChange}
                      placeholder="Saisissez votre identifiant fiscal ou ICE"
                    />
                  </label>

                  <label className="client-profile-form-full">
                    Ville de rattachement
                    <select
                      name="city"
                      value={profileForm.city}
                      onChange={handleProfileChange}
                    >
                      <option value="">Sélectionnez votre ville</option>
                      <option value="Meknès">Meknès</option>
                      <option value="Casablanca">Casablanca</option>
                      <option value="Fès">Fès</option>
                      <option value="Rabat">Rabat</option>
                      <option value="Agadir">Agadir</option>
                      <option value="Marrakech">Marrakech</option>
                      <option value="Tanger">Tanger</option>
                      <option value="Béni Mellal">Béni Mellal</option>
                    </select>
                  </label>
                </div>

                <div className="client-profile-form-footer">
                  <button
                    type="submit"
                    className="client-profile-save"
                    disabled={profileSaving}
                  >
                    {profileSaving ? (
                      'Enregistrement...'
                    ) : (
                      <>
                        <Save size={18} />
                        Enregistrer les modifications
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

          ) : (
            <div className="client-placeholder">
              <div className="client-placeholder-icon" />
              <span className="client-welcome-label">MON ESPACE CLIENT</span>
              <h1>{sectionTitles[activeSection] || 'Mon compte'}</h1>
              <p>
                Cette rubrique sera bientôt disponible dans votre espace
                Laalej Agricole.
              </p>
              <button
                type="button"
                className="client-order-button"
                onClick={() => setActiveSection('overview')}
              >
                Retour à la vue d'ensemble
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

export default ClientDashboard
