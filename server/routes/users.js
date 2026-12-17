const express = require('express')
const bcrypt  = require('bcryptjs')
const crypto  = require('crypto')
const db      = require('../database')
const authMiddleware = require('../middleware/auth')

const router = express.Router()

function adminOnly(req, res, next) {
  if (!['admin', 'owner'].includes(req.user?.role)) return res.status(403).json({ error: 'Acesso restrito ao administrador.' })
  next()
}

// Login no Esfera Obras (login único). undefined = não mexer; vazio/null = sem acesso (NULL).
// Devolve { valor } ou { erro }.
function validarObrasLogin(v) {
  if (v === undefined) return { valor: undefined }
  if (v === null || v === '') return { valor: null }
  if (typeof v !== 'string') return { erro: 'Login no Esfera Obras deve ser um texto.' }
  // Recusa em vez de aparar: o valor vai no ticket exatamente como cadastrado
  if (/^[\s\p{Z}\uFEFF]|[\s\p{Z}\uFEFF]$/u.test(v)) return { erro: 'Login no Esfera Obras não pode ter espaços no início ou no fim.' }
  if (v.length > 64) return { erro: 'Login no Esfera Obras deve ter no máximo 64 caracteres.' }
  // Controle (C0/C1), formatação invisível/bidi (Cf) e separadores de linha/parágrafo
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(v)) return { erro: 'Login no Esfera Obras tem caracteres inválidos (invisíveis ou de controle).' }
  if (v.normalize('NFC') !== v) {
    return { erro: 'Login no Esfera Obras tem acentos em formato não padronizado (NFC). Apague e digite o login de novo.' }
  }
  return { valor: v }
}

// GET /api/users
router.get('/', authMiddleware, adminOnly, (req, res) => {
  res.json(db.listAppUsers())
})

// POST /api/users — cria funcionário
router.post('/', authMiddleware, adminOnly, (req, res) => {
  const { name, username, role } = req.body
  if (!name || !username) return res.status(400).json({ error: 'Nome e usuário são obrigatórios.' })
  const obras = validarObrasLogin(req.body.obras_login)
  if (obras.erro) return res.status(400).json({ error: obras.erro })
  if (username.length < 3) return res.status(400).json({ error: 'Usuário deve ter pelo menos 3 caracteres.' })

  if (db.getAppUserByUsername(username)) {
    return res.status(400).json({ error: 'Esse nome de usuário já existe.' })
  }

  // Gera senha temporária
  const tempPassword = crypto.randomBytes(4).toString('hex')
  const hash = bcrypt.hashSync(tempPassword, 10)
  const id = db.getDb().transaction(() => {
    const novoId = db.createAppUser({ name, username, password_hash: hash, role: role || 'employee', active: 1, obras_login: obras.valor })
    if (obras.valor) db.insertObrasLoginLog({ alvo_id: novoId, por_id: req.user.userId, antes: null, depois: obras.valor })
    return novoId
  })()
  const user = db.getAppUser(id)

  res.status(201).json({
    id:           user.id,
    name:         user.name,
    username:     user.username,
    role:         user.role,
    active:       user.active,
    obras_login:  user.obras_login,
    tempPassword
  })
})

// PUT /api/users/:id
router.put('/:id', authMiddleware, adminOnly, (req, res) => {
  const id = Number(req.params.id)
  const { name, role, active, password } = req.body
  const obras = validarObrasLogin(req.body.obras_login)
  if (obras.erro) return res.status(400).json({ error: obras.erro })
  const antes = db.getAppUser(id)
  const obrasAntes = antes ? (antes.obras_login ?? null) : null
  const mudaObras = !!antes && obras.valor !== undefined && obras.valor !== obrasAntes
  // Admin que não é owner não altera o próprio login no Esfera Obras
  if (mudaObras && id === req.user.userId && req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Peça a outro administrador para alterar seu login no Esfera Obras.' })
  }
  const update = { name, role, active, obras_login: obras.valor }
  if (password) update.password_hash = bcrypt.hashSync(password, 10)
  db.getDb().transaction(() => {
    db.updateAppUser(id, update)
    if (mudaObras) db.insertObrasLoginLog({ alvo_id: id, por_id: req.user.userId, antes: obrasAntes, depois: obras.valor })
  })()
  const { password_hash, ...user } = db.getAppUser(id) || {}
  res.json(user)
})

// POST /api/users/:id/reset-password
router.post('/:id/reset-password', authMiddleware, adminOnly, (req, res) => {
  const id = Number(req.params.id)
  const tempPassword = crypto.randomBytes(4).toString('hex')
  db.updateAppUser(id, { password_hash: bcrypt.hashSync(tempPassword, 10) })
  res.json({ tempPassword })
})

// DELETE /api/users/:id
router.delete('/:id', authMiddleware, adminOnly, (req, res) => {
  const id = Number(req.params.id)
  if (id === req.user.userId) return res.status(400).json({ error: 'Não é possível excluir o próprio usuário.' })

  // Impede excluir o último admin
  const user = db.getAppUser(id)
  if (user?.role === 'admin' && db.countAdminUsers() <= 1) {
    return res.status(400).json({ error: 'Não é possível excluir o único administrador.' })
  }

  db.deleteAppUser(id)
  res.json({ success: true })
})

module.exports = router
