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

// GET /api/users
router.get('/', authMiddleware, adminOnly, (req, res) => {
  res.json(db.listAppUsers())
})

// POST /api/users — cria funcionário
router.post('/', authMiddleware, adminOnly, (req, res) => {
  const { name, username, role } = req.body
  if (!name || !username) return res.status(400).json({ error: 'Nome e usuário são obrigatórios.' })
  if (username.length < 3) return res.status(400).json({ error: 'Usuário deve ter pelo menos 3 caracteres.' })

  if (db.getAppUserByUsername(username)) {
    return res.status(400).json({ error: 'Esse nome de usuário já existe.' })
  }

  // Gera senha temporária
  const tempPassword = crypto.randomBytes(4).toString('hex')
  const hash = bcrypt.hashSync(tempPassword, 10)
  const id   = db.createAppUser({ name, username, password_hash: hash, role: role || 'employee', active: 1 })
  const user = db.getAppUser(id)

  res.status(201).json({
    id:           user.id,
    name:         user.name,
    username:     user.username,
    role:         user.role,
    active:       user.active,
    tempPassword
  })
})

// PUT /api/users/:id
router.put('/:id', authMiddleware, adminOnly, (req, res) => {
  const id = Number(req.params.id)
  const { name, role, active, password } = req.body
  const update = { name, role, active }
  if (password) update.password_hash = bcrypt.hashSync(password, 10)
  db.updateAppUser(id, update)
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
