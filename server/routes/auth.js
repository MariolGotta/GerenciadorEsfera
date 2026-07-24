const express   = require('express')
const bcrypt    = require('bcryptjs')
const jwt       = require('jsonwebtoken')
const crypto    = require('crypto')
const speakeasy = require('speakeasy')
const QRCode    = require('qrcode')
const db        = require('../database')
const authMiddleware = require('../middleware/auth')

const router = express.Router()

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
  if (!username || !password) return res.status(400).json({ error: 'Informe usuário e senha.' })

  const user = db.getAppUserByUsername(username)
  if (!user || !user.active) return res.status(401).json({ error: 'Usuário não encontrado ou inativo.' })
  if (!bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Senha incorreta.' })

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

router.post('/setup-totp', authMiddleware, async (req, res) => {
  try {
    const secret = speakeasy.generateSecret({ name: 'Esfera Arquitetura', issuer: 'Esfera', length: 20 })
    db.setSetting('totp_secret_pending', secret.base32)
    const qrDataUrl = await QRCode.toDataURL(secret.otpauth_url)
    res.json({ qrDataUrl, secret: secret.base32 })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

router.post('/confirm-totp', authMiddleware, (req, res) => {
  const { code } = req.body
  const pending  = db.getSetting('totp_secret_pending')
  if (!pending) return res.status(400).json({ error: 'Nenhum TOTP pendente.' })
  const valid = speakeasy.totp.verify({ secret: pending, encoding: 'base32', token: String(code).replace(/\s/g, ''), window: 1 })
  if (!valid) return res.status(401).json({ error: 'Código inválido.' })
  db.setSetting('totp_secret', pending)
  db.setSetting('totp_secret_pending', '')
  res.json({ ok: true })
})

router.delete('/remove-totp', authMiddleware, (req, res) => {
  db.setSetting('totp_secret', '')
  res.json({ ok: true })
})

// POST /api/auth/recover — recupera senha do admin via TOTP
router.post('/recover', (req, res) => {
  const { username, totpCode, newPassword } = req.body
  const totpSecret = db.getSetting('totp_secret')
  if (!totpSecret) return res.status(400).json({ error: 'Recuperação via Google Authenticator não configurada.' })

  const valid = speakeasy.totp.verify({ secret: totpSecret, encoding: 'base32', token: String(totpCode).replace(/\s/g, ''), window: 1 })
  if (!valid) return res.status(401).json({ error: 'Código do Google Authenticator inválido.' })

  const user = username ? db.getAppUserByUsername(username) : null
  if (!user || user.role !== 'admin') return res.status(400).json({ error: 'Recuperação só disponível para administradores.' })
  if (!newPassword || newPassword.length < 4) return res.status(400).json({ error: 'Senha deve ter pelo menos 4 caracteres.' })

  db.updateAppUser(user.id, { password_hash: bcrypt.hashSync(newPassword, 10) })
  const newJwtSecret = crypto.randomBytes(64).toString('hex')
  db.setSetting('jwt_secret', newJwtSecret)

  const token = makeToken(user)
  res.json({ token, user: { id: user.id, name: user.name, username: user.username, role: user.role } })
})

module.exports = router
