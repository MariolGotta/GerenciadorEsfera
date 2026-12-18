import { useState, useEffect, useCallback } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import axios from 'axios'
import Sidebar from './components/Sidebar'
import ClientsPage from './pages/Clients/ClientsPage'
import ProjectsPage from './pages/Projects/ProjectsPage'
import DocumentsPage from './pages/Documents/DocumentsPage'
import SettingsPage from './pages/Settings/SettingsPage'
import UsersPage from './pages/Users/UsersPage'
import HoursPage from './pages/Hours/HoursPage'
import BirthdaysPage from './pages/Birthdays/BirthdaysPage'
import LoginPage from './pages/Login/LoginPage'
import Toast from './components/Toast'
import AprovacoesPage from './pages/Aprovacoes/AprovacoesPage'
import ReunioesPage from './pages/Reunioes/ReunioesPage'

const authApi = axios.create({ baseURL: '/api', timeout: 10000 })

export default function App() {
  const [toasts, setToasts]             = useState([])
  const [trelloEvents, setTrelloEvents] = useState([])
  const [unreadEvents, setUnreadEvents] = useState(0)
  const [authState, setAuthState]       = useState('checking') // 'checking' | 'logged-in' | 'logged-out'
  const [currentUser, setCurrentUser]   = useState(null)

  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now()
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000)
  }, [])

  // Verifica token ao iniciar
  useEffect(() => {
    const token = localStorage.getItem('esfera_token')
    if (!token) { setAuthState('logged-out'); return }

    authApi.get('/auth/verify', {
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => {
      setCurrentUser(r.data.user)
      setAuthState('logged-in')
    }).catch(() => {
      localStorage.removeItem('esfera_token')
      setAuthState('logged-out')
    })
  }, [])

  function handleLogin(user) {
    setCurrentUser(user)
    setAuthState('logged-in')
  }

  function handleLogout() {
    localStorage.removeItem('esfera_token')
    setCurrentUser(null)
    setAuthState('logged-out')
    setTrelloEvents([])
    setUnreadEvents(0)
  }

  // SSE — Trello (só conecta quando autenticado)
  useEffect(() => {
    if (authState !== 'logged-in') return
    const token = localStorage.getItem('esfera_token')
    const source = new EventSource(`/api/events?token=${encodeURIComponent(token)}`)

    source.addEventListener('cardMoved', (e) => {
      const data = JSON.parse(e.data)
      setTrelloEvents(prev => [data, ...prev.slice(0, 49)])
      setUnreadEvents(n => n + 1)
      addToast(`Trello: "${data.cardName}" → ${data.toList}`, 'trello')
    })

    source.onerror = () => {}
    return () => source.close()
  }, [authState, addToast])

  const clearUnread = () => setUnreadEvents(0)

  if (authState === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="text-gray-400 text-sm">Carregando…</div>
      </div>
    )
  }

  if (authState === 'logged-out') {
    return (
      <>
        <LoginPage onLogin={handleLogin} />
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map(t => (
            <Toast key={t.id} message={t.message} type={t.type}
              onClose={() => setToasts(prev => prev.filter(x => x.id !== t.id))} />
          ))}
        </div>
      </>
    )
  }

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar unreadEvents={unreadEvents} onLogout={handleLogout} currentUser={currentUser} addToast={addToast} />

      <main className="flex-1 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/clientes" replace />} />
          <Route path="/clientes/*" element={<ClientsPage addToast={addToast} currentUser={currentUser} />} />
          <Route path="/projetos" element={
            <ProjectsPage addToast={addToast} liveEvents={trelloEvents} onViewEvents={clearUnread} />
          } />
          <Route path="/reunioes" element={<ReunioesPage addToast={addToast} currentUser={currentUser} />} />
          <Route path="/aprovacoes" element={<AprovacoesPage addToast={addToast} />} />
          <Route path="/documentos" element={<DocumentsPage addToast={addToast} />} />
          <Route path="/usuarios" element={
            currentUser?.role === 'admin'
              ? <UsersPage addToast={addToast} currentUser={currentUser} />
              : <Navigate to="/clientes" replace />
          } />
          <Route path="/horas" element={<HoursPage addToast={addToast} currentUser={currentUser} />} />
          <Route path="/aniversarios" element={<BirthdaysPage />} />
          <Route path="/configuracoes" element={<SettingsPage addToast={addToast} currentUser={currentUser} />} />
          <Route path="*" element={<Navigate to="/clientes" replace />} />
        </Routes>
      </main>

      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map(t => (
          <Toast key={t.id} message={t.message} type={t.type}
            onClose={() => setToasts(prev => prev.filter(x => x.id !== t.id))} />
        ))}
      </div>
    </div>
  )
}
