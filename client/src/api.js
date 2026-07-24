import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000
})

// Anexa o token JWT em todas as requisições
api.interceptors.request.use(config => {
  const token = localStorage.getItem('esfera_token')
  if (token) config.headers['Authorization'] = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  res => res,
  err => {
    // Se token expirou/inválido, força logout
    if (err.response?.status === 401) {
      localStorage.removeItem('esfera_token')
      window.location.href = '/login'
    }
    const msg = err.response?.data?.error || err.message || 'Erro desconhecido'
    return Promise.reject(new Error(msg))
  }
)

export default api
