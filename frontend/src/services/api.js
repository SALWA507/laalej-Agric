
import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api',
  headers: {
    Accept: 'application/json',
  },
})

// Ajouter automatiquement le token si le client est connecté
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token')

  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }

  return config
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
  const response = await api.get('/products', { params })
  return response.data
}

export async function fetchCategories() {
  const response = await api.get('/categories')
  return response.data
}

export async function fetchProduct(id) {
  const response = await api.get(`/products/${id}`)
  return response.data
}

export async function fetchPromotions() {
  const response = await api.get('/promotions')
  return response.data
}

export async function fetchBrands() {
  const response = await api.get('/brands')
  return response.data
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
