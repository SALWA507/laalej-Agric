
import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api',
  headers: {
    Accept: 'application/json',
  },
})

const GET_CACHE = new Map()
const GET_INFLIGHT = new Map()
const DEDUPE_INFLIGHT = new Map()
let cacheGeneration = 0

const CACHE_TTL = {
  categories: 5 * 60 * 1000,
  brands: 5 * 60 * 1000,
  settings: 5 * 60 * 1000,
  promotions: 30 * 1000,
  products: 5 * 1000,
  product: 30 * 1000,
  favorites: 2 * 1000,
  cart: 2 * 1000,
  adminOverview: 15 * 1000,
  adminMeta: 60 * 1000,
}

export function invalidateApiCache() {
  cacheGeneration += 1
  GET_CACHE.clear()
}

export const dedupedGet = (path, config) => {
  const key = `${path}|${JSON.stringify(config?.params ?? {})}|${authKey()}`

  if (DEDUPE_INFLIGHT.has(key)) {
    return DEDUPE_INFLIGHT.get(key)
  }

  const request = api
    .get(path, config)
    .finally(() => {
      DEDUPE_INFLIGHT.delete(key)
    })

  DEDUPE_INFLIGHT.set(key, request)

  return request
}

export function fetchAdminStockOverview() {
  return cachedGet(
    '/admin/stock/overview',
    undefined,
    CACHE_TTL.adminOverview,
  )
}

export function fetchAdminCrmOverview() {
  return cachedGet(
    '/admin/crm/overview',
    undefined,
    CACHE_TTL.adminOverview,
  )
}

export function fetchAdminCrmMeta() {
  return cachedGet('/admin/crm/meta', undefined, CACHE_TTL.adminMeta)
}

const authKey = () => localStorage.getItem('auth_token') || ''

const cachedGet = (path, config, ttl) => {
  const key = `${path}|${JSON.stringify(config?.params ?? {})}|${authKey()}`
  const generation = cacheGeneration
  const cached = GET_CACHE.get(key)

  if (cached && Date.now() - cached.at < ttl) {
    return Promise.resolve(cached.value)
  }

  if (GET_INFLIGHT.has(key)) {
    return GET_INFLIGHT.get(key)
  }

  const request = api
    .get(path, config)
    .then((response) => {
      if (generation === cacheGeneration) {
        GET_CACHE.set(key, { at: Date.now(), value: response.data })
      }

      return response.data
    })
    .finally(() => {
      GET_INFLIGHT.delete(key)
    })

  GET_INFLIGHT.set(key, request)

  return request
}

// Ajouter automatiquement le token si le client est connecté
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token')

  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
})

api.interceptors.response.use((response) => {
  if (response.config.method && response.config.method !== 'get') {
    invalidateApiCache()
  }

  return response
})

// ==========================================
// AUTHENTIFICATION
// ==========================================

export async function loginUser(credentials) {
  const response = await api.post('/login', credentials)

  localStorage.setItem('auth_token', response.data.token)
  localStorage.setItem('auth_user', JSON.stringify(response.data.user))

  return response.data
}

export async function registerUser(userData) {
  const response = await api.post('/register', userData)

  localStorage.setItem('auth_token', response.data.token)
  localStorage.setItem('auth_user', JSON.stringify(response.data.user))

  return response.data
}

// ==========================================
// PRODUITS
// ==========================================

export async function fetchProducts(params = {}) {
  return cachedGet('/products', { params }, CACHE_TTL.products)
}

const isActiveCategory = (category) =>
  category?.is_active === undefined ||
  category?.is_active === true ||
  category?.is_active === 1 ||
  category?.is_active === '1' ||
  category?.is_active === 'true'

const normalizeCategories = (payload) => {
  const categories = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.data?.data)
        ? payload.data.data
        : []

  return categories.filter(isActiveCategory)
}

export async function fetchCategories() {
  const data = await cachedGet('/categories', undefined, CACHE_TTL.categories)
  return normalizeCategories(data)
}

export async function fetchProduct(id) {
  return cachedGet(`/products/${id}`, undefined, CACHE_TTL.product)
}

export async function fetchPromotions() {
  return cachedGet('/promotions', undefined, CACHE_TTL.promotions)
}

export async function fetchBrands() {
  return cachedGet('/brands', undefined, CACHE_TTL.brands)
}

export async function fetchPublicSettings() {
  return cachedGet('/settings/public', undefined, CACHE_TTL.settings)
}

export async function fetchFavorites() {
  return cachedGet('/favorites', undefined, CACHE_TTL.favorites)
}

export async function fetchCart() {
  return cachedGet('/cart', undefined, CACHE_TTL.cart)
}

// ==========================================
// ÉQUIPEMENTS AGRICOLES
// ==========================================

// Récupérer les équipements du client connecté
export async function fetchEquipments() {
  const response = await api.get('/equipments')
  return response.data
}

// Ajouter un équipement
export async function createEquipment(equipmentData) {
  const response = await api.post('/equipments', equipmentData)
  return response.data
}

// Modifier un équipement
export async function updateEquipment(id, equipmentData) {
  const response = await api.put(`/equipments/${id}`, equipmentData)
  return response.data
}

// Supprimer un équipement
export async function deleteEquipment(id) {
  const response = await api.delete(`/equipments/${id}`)
  return response.data
}

export default api
