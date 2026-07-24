import { useState, useEffect } from 'react'
import axios from 'axios'

const authApi = axios.create({ baseURL: '/api', timeout: 10000 })

export default function LoginPage({ onLogin }) {
  const [mode, setMode]         = useState('loading') // 'loading' | 'setup' | 'login'
  const [username, setUsername] = useState('')
  const [name, setName]         = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm]   = useState('')
  const [remember, setRemember] = useState(false)
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)
  const [hasTOTP, setHasTOTP]   = useState(false)

  // Recuperação de senha
  const [recovering, setRecovering]     = useState(false)
  const [totpCode, setTotpCode]         = useState('')
  const [recUser, setRecUser]           = useState('')
  const [newPassword, setNewPassword]   = useState('')
  const [newPasswordC, setNewPasswordC] = useState('')
  const [recoverError, setRecoverError] = useState('')
  const [recoverLoading, setRecoverLoading] = useState(false)

  useEffect(() => {
    authApi.get('/auth/status').then(r => setMode(r.data.configured ? 'login' : 'setup')).catch(() => setMode('login'))
    authApi.get('/auth/totp-status').then(r => setHasTOTP(r.data.configured)).catch(() => {})
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (mode === 'setup') {
        if (username.length < 3) { setError('Usuário deve ter pelo menos 3 caracteres.'); setLoading(false); return }
        if (password.length < 4) { setError('Senha deve ter pelo menos 4 caracteres.'); setLoading(false); return }
        if (password !== confirm) { setError('As senhas não coincidem.'); setLoading(false); return }
        const res = await authApi.post('/auth/setup', { name, username, password })
        localStorage.setItem('esfera_token', res.data.token)
        onLogin(res.data.user)
      } else {
        const res = await authApi.post('/auth/login', { username, password, remember })
        localStorage.setItem('esfera_token', res.data.token)
        onLogin(res.data.user)
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Erro ao autenticar.')
    } finally {
      setLoading(false)
    }
  }

  async function handleRecover(e) {
    e.preventDefault()
    setRecoverError('')
    if (!recUser) { setRecoverError('Informe o nome de usuário administrador.'); return }
    if (!totpCode) { setRecoverError('Informe o código do Google Authenticator.'); return }
    if (newPassword.length < 4) { setRecoverError('Senha deve ter pelo menos 4 caracteres.'); return }
    if (newPassword !== newPasswordC) { setRecoverError('As senhas não coincidem.'); return }
    setRecoverLoading(true)
    try {
      const res = await authApi.post('/auth/recover', { username: recUser, totpCode, newPassword })
      localStorage.setItem('esfera_token', res.data.token)
      onLogin(res.data.user)
    } catch (err) {
      setRecoverError(err.response?.data?.error || 'Código inválido.')
    } finally {
      setRecoverLoading(false)
    }
  }

  if (mode === 'loading') {
    return <div className="min-h-screen flex items-center justify-center bg-gray-100"><div className="text-gray-400 text-sm">Carregando…</div></div>
  }

  // ── Tela de recuperação ───────────────────────────────────────────────────
  if (recovering) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="bg-white rounded-2xl shadow-lg w-full max-w-sm p-8">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-blue-100 mb-3">
              <svg className="w-7 h-7 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                  d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-gray-800">Recuperar Acesso</h1>
            <p className="text-sm text-gray-500 mt-1">Google Authenticator</p>
          </div>
          <form onSubmit={handleRecover} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Usuário administrador</label>
              <input type="text" value={recUser} onChange={e => setRecUser(e.target.value)} placeholder="admin"
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Código do Authenticator</label>
              <input type="text" inputMode="numeric" maxLength={6} value={totpCode}
                onChange={e => setTotpCode(e.target.value.replace(/\D/g, ''))} placeholder="000000"
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm text-center tracking-widest font-mono text-lg focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nova senha</label>
              <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="••••••••"
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Confirmar nova senha</label>
              <input type="password" value={newPasswordC} onChange={e => setNewPasswordC(e.target.value)} placeholder="••••••••"
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            </div>
            {recoverError && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{recoverError}</p>}
            <button type="submit" disabled={recoverLoading}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 rounded-lg text-sm transition-colors disabled:opacity-50">
              {recoverLoading ? 'Verificando…' : 'Redefinir senha'}
            </button>
            <button type="button" onClick={() => setRecovering(false)} className="w-full text-sm text-gray-500 hover:text-gray-700 py-1">
              ← Voltar ao login
            </button>
          </form>
        </div>
      </div>
    )
  }

  // ── Login / Setup ─────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white rounded-2xl shadow-lg w-full max-w-sm p-8">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-100 mb-4">
            <svg className="w-8 h-8 text-amber-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                d="M12 3L2 9l10 6 10-6-10-6zM2 17l10 6 10-6M2 13l10 6 10-6" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-gray-800">Esfera Arquitetura</h1>
          <p className="text-sm text-gray-500 mt-1">{mode === 'setup' ? 'Criar conta de administrador' : 'Acesso ao sistema'}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'setup' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nome completo</label>
              <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Ex: Mario Silva" autoFocus
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Usuário</label>
            <input type="text" value={username} onChange={e => setUsername(e.target.value)}
              placeholder="Ex: admin" autoFocus={mode === 'login'}
              autoCapitalize="none" autoCorrect="off"
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Senha</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••"
              className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
          </div>

          {mode === 'setup' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Confirmar senha</label>
              <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="••••••••"
                className="w-full border border-gray-300 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400" />
            </div>
          )}

          {mode === 'login' && (
            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="rounded text-amber-600" />
              Manter conectado por 30 dias
            </label>
          )}

          {error && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

          <button type="submit" disabled={loading}
            className="w-full bg-amber-600 hover:bg-amber-700 text-white font-medium py-2.5 rounded-lg text-sm transition-colors disabled:opacity-50">
            {loading ? 'Aguarde…' : mode === 'setup' ? 'Criar conta e entrar' : 'Entrar'}
          </button>
        </form>

        {mode === 'login' && hasTOTP && (
          <div className="text-center mt-5">
            <button onClick={() => { setRecovering(true); setRecoverError('') }}
              className="text-sm text-gray-400 hover:text-amber-600 transition-colors">
              Esqueceu a senha? Usar Google Authenticator
            </button>
          </div>
        )}

        {mode === 'login' && !hasTOTP && (
          <p className="text-xs text-gray-400 text-center mt-5">
            Esqueceu a senha?<br />
            <code className="bg-gray-100 px-1 rounded text-gray-600">node server/reset-password.js novaSenha</code>
          </p>
        )}
      </div>
    </div>
  )
}
