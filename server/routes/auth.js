const express   = require('express')
const bcrypt    = require('bcryptjs')
const jwt       = require('jsonwebtoken')
const crypto    = require('crypto')
const speakeasy = require('speakeasy')
const QRCode    = require('qrcode')
const db        = require('../database')
const authMiddleware = require('../middleware/auth')

const router = express.Router()

// ── Limite de tentativas (em memória) ─────────────────────────────────────────
// Por usuário+IP: 5 falhas em 15 min bloqueiam aquele usuário vindo daquele IP
// por 15 min (outra máquina não consegue travar o usuário com só 5 falhas).
// Por usuário (de qualquer IP): 30 falhas em 15 min bloqueiam o usuário por
// 15 min (contra ataque distribuído).
// Por IP: 20 falhas em 15 min bloqueiam o IP por 15 min.
// O nome de usuário é usado exatamente como enviado (a busca no banco é exata).
// O bloqueio tem prazo fixo: tentativas durante o bloqueio não o prolongam.
// Login e recuperação (/recover) têm contadores separados.
// /recover tem ainda um contador GLOBAL (o segredo TOTP é um só para o sistema,
// então trocar o username não pode dar novas tentativas): 10 falhas em 15 min
// bloqueiam o /recover para todos por 15 min.
const JANELA_MS       = 15 * 60 * 1000
const BLOQUEIO_MS     = 15 * 60 * 1000
const MAX_FALHAS_USER = 5
const MAX_FALHAS_IP   = 20
const MAX_FALHAS_USER_GLOBAL = 30
const MAX_FALHAS_RECOVER_GLOBAL = 10
const LIMITES = { user: MAX_FALHAS_USER, userG: MAX_FALHAS_USER_GLOBAL, ip: MAX_FALHAS_IP, global: MAX_FALHAS_RECOVER_GLOBAL }
const tentativas = new Map() // chave -> { falhas: [timestamps], bloqueadoAte }
let relogio = () => Date.now()

function bloqueioRestante(chave) {
  const t = tentativas.get(chave)
  if (!t || !t.bloqueadoAte) return 0
  const resta = t.bloqueadoAte - relogio()
  if (resta > 0) return resta
  tentativas.delete(chave) // bloqueio vencido
  return 0
}

function registrarFalha(chave, max) {
  const agora = relogio()
  // Limpeza ocasional de entradas velhas para o mapa não crescer sem limite
  if (tentativas.size > 10000) {
    for (const [k, t] of tentativas) {
      if ((t.bloqueadoAte || 0) <= agora && !t.falhas.some(f => agora - f < JANELA_MS)) tentativas.delete(k)
    }
  }
  const t = tentativas.get(chave) || { falhas: [], bloqueadoAte: 0 }
  t.falhas = t.falhas.filter(f => agora - f < JANELA_MS)
  t.falhas.push(agora)
  if (t.falhas.length >= max) {
    t.bloqueadoAte = agora + BLOQUEIO_MS
    t.falhas = []
  }
  tentativas.set(chave, t)
}

function chaves(tipo, req, username) {
  const nome = String(username || '')
  return {
    user:  `${tipo}:u:${nome}|${req.ip}`, // usuário + IP (principal)
    userG: `${tipo}:ug:${nome}`,          // usuário de qualquer IP
    ip:    `${tipo}:ip:${req.ip}`
  }
}

// Devolve true (e responde 429) se alguma das chaves (usuário, IP...) estiver bloqueada
function estaBloqueado(res, k) {
  const resta = Math.max(...Object.values(k).map(bloqueioRestante))
  if (!resta) return false
  const minutos = Math.ceil(resta / 60000)
  res.set('Retry-After', String(Math.ceil(resta / 1000)))
  res.status(429).json({ error: `Muitas tentativas sem sucesso. Tente novamente em ${minutos} minuto(s).` })
  return true
}

function falhou(k) {
  for (const [nome, chave] of Object.entries(k)) registrarFalha(chave, LIMITES[nome])
}

function getOrCreateSecret() {
  let secret = db.getSetting('jwt_secret')
  if (!secret) {
    secret = crypto.randomBytes(64).toString('hex')
    db.setSetting('jwt_secret', secret)
  }
  return secret
}

function makeToken(user, remember = false) {
  const secret  = getOrCreateSecret()
  const expires = remember ? '30d' : '8h'
  return jwt.sign({ userId: user.id, username: user.username, role: user.role }, secret, { expiresIn: expires })
}

// GET /api/auth/status — sem autenticação
router.get('/status', (req, res) => {
  const configured = db.countAllUsers() > 0
  res.json({ configured })
})

// POST /api/auth/setup — cria o primeiro admin (só funciona se não há usuários)
router.post('/setup', (req, res) => {
  if (db.countAllUsers() > 0) return res.status(400).json({ error: 'Usuários já cadastrados.' })

  const { name, username, password } = req.body
  if (!username || username.length < 3) return res.status(400).json({ error: 'Usuário deve ter pelo menos 3 caracteres.' })
  if (!password || password.length < 4) return res.status(400).json({ error: 'Senha deve ter pelo menos 4 caracteres.' })

  const hash = bcrypt.hashSync(password, 10)
  const id   = db.createAppUser({ name: name || 'Administrador', username, password_hash: hash, role: 'admin' })
  const user = db.getAppUser(id)
  const token = makeToken(user)
  res.json({ token, user: { id: user.id, name: user.name, username: user.username, role: user.role } })
})

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { username, password, remember } = req.body
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ error: 'Informe usuário e senha.' })
  }

  const k = chaves('login', req, username)
  if (estaBloqueado(res, k)) return

  const user = db.getAppUserByUsername(username)
  if (!user || !user.active) { falhou(k); return res.status(401).json({ error: 'Usuário não encontrado ou inativo.' }) }
  if (!bcrypt.compareSync(password, user.password_hash)) { falhou(k); return res.status(401).json({ error: 'Senha incorreta.' }) }

  tentativas.delete(k.user) // sucesso zera o contador usuário+IP (o global por usuário não)
  const token = makeToken(user, remember)
  res.json({ token, user: { id: user.id, name: user.name, username: user.username, role: user.role } })
})

// GET /api/auth/verify — valida token e retorna dados do usuário
router.get('/verify', authMiddleware, (req, res) => {
  const user = db.getAppUser(req.user.userId)
  if (!user || !user.active) return res.status(401).json({ error: 'Usuário inativo.' })
  res.json({ ok: true, user: { id: user.id, name: user.name, username: user.username, role: user.role } })
})

// POST /api/auth/change-password — troca senha do usuário logado
router.post('/change-password', authMiddleware, (req, res) => {
  const { currentPassword, newPassword } = req.body
  const user = db.getAppUser(req.user.userId)
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' })
  if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'Senha atual incorreta.' })
  }
  if (!newPassword || newPassword.length < 4) {
    return res.status(400).json({ error: 'Nova senha deve ter pelo menos 4 caracteres.' })
  }
  db.updateAppUser(user.id, { password_hash: bcrypt.hashSync(newPassword, 10) })

  // Rotaciona JWT secret apenas para o admin
  if (user.role === 'admin') {
    const newSecret = crypto.randomBytes(64).toString('hex')
    db.setSetting('jwt_secret', newSecret)
  }

  const token = makeToken(user)
  res.json({ token, message: 'Senha alterada com sucesso.' })
})

// ── TOTP (Google Authenticator) ───────────────────────────────────────────────

router.get('/totp-status', (req, res) => {
  res.json({ configured: !!db.getSetting('totp_secret') })
})

// Configurar/confirmar/remover o TOTP do sistema: só admin e owner (papel do
// banco, via authMiddleware). Sem isso um funcionário assumia o TOTP e usava
// /recover para trocar a senha de um admin.
function adminOuOwner(req, res, next) {
  if (!['admin', 'owner'].includes(req.user?.role)) {
    return res.status(403).json({ error: 'Acesso restrito ao administrador.' })
  }
  next()
}

router.post('/setup-totp', authMiddleware, adminOuOwner, async (req, res) => {
  try {
    const secret = speakeasy.generateSecret({ name: 'Esfera Arquitetura', issuer: 'Esfera', length: 20 })
    db.setSetting('totp_secret_pending', secret.base32)
    const qrDataUrl = await QRCode.toDataURL(secret.otpauth_url)
    res.json({ qrDataUrl, secret: secret.base32 })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

router.post('/confirm-totp', authMiddleware, adminOuOwner, (req, res) => {
  const { code } = req.body
  const pending  = db.getSetting('totp_secret_pending')
  if (!pending) return res.status(400).json({ error: 'Nenhum TOTP pendente.' })
  const valid = speakeasy.totp.verify({ secret: pending, encoding: 'base32', token: String(code).replace(/\s/g, ''), window: 1 })
  if (!valid) return res.status(401).json({ error: 'Código inválido.' })
  db.setSetting('totp_secret', pending)
  db.setSetting('totp_secret_pending', '')
  res.json({ ok: true })
})

router.delete('/remove-totp', authMiddleware, adminOuOwner, (req, res) => {
  db.setSetting('totp_secret', '')
  res.json({ ok: true })
})

// POST /api/auth/recover — recupera senha do admin via TOTP
router.post('/recover', (req, res) => {
  const { username, totpCode, newPassword } = req.body
  if (typeof username !== 'string' || !username ||
      typeof totpCode !== 'string' || !totpCode.trim() ||
      typeof newPassword !== 'string' || !newPassword) {
    return res.status(400).json({ error: 'Informe usuário, código do Google Authenticator e nova senha.' })
  }
  const totpSecret = db.getSetting('totp_secret')
  if (!totpSecret) return res.status(400).json({ error: 'Recuperação via Google Authenticator não configurada.' })

  const k = { ...chaves('recover', req, username), global: 'recover:global' }
  if (estaBloqueado(res, k)) return

  const valid = speakeasy.totp.verify({ secret: totpSecret, encoding: 'base32', token: String(totpCode).replace(/\s/g, ''), window: 1 })
  if (!valid) { falhou(k); return res.status(401).json({ error: 'Código do Google Authenticator inválido.' }) }

  const user = username ? db.getAppUserByUsername(username) : null
  if (!user || user.role !== 'admin') return res.status(400).json({ error: 'Recuperação só disponível para administradores.' })
  if (!newPassword || newPassword.length < 4) return res.status(400).json({ error: 'Senha deve ter pelo menos 4 caracteres.' })

  db.updateAppUser(user.id, { password_hash: bcrypt.hashSync(newPassword, 10) })
  tentativas.delete(k.user)                               // sucesso zera o contador do usuário
  tentativas.delete(chaves('login', req, username).user)  // e libera o login dele
  const newJwtSecret = crypto.randomBytes(64).toString('hex')
  db.setSetting('jwt_secret', newJwtSecret)

  const token = makeToken(user)
  res.json({ token, user: { id: user.id, name: user.name, username: user.username, role: user.role } })
})

// Para testes: permite injetar o relógio do limitador de tentativas
router.definirRelogio = (fn) => { relogio = fn }

module.exports = router
