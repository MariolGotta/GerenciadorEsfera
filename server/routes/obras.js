// Login único com o Esfera Obras (botão "Obras" do menu).
// Contrato: docs/login-unico.md. Montado em /api/obras atrás do authMiddleware
// (que já confere no banco que o usuário existe e está ativo).
const express = require('express')
const crypto  = require('crypto')
const jwt     = require('jsonwebtoken')
const db      = require('../database')

const router = express.Router()

const SEGREDO_MINIMO = 32
const VALIDADE_S     = 60

// Endereço do Esfera Obras (http/https), sem barra no fim; null se inválido.
function obrasUrl() {
  const bruto = String(db.getSetting('obras_url') || '').trim().replace(/\/+$/, '')
  if (!bruto) return null
  try {
    const u = new URL(bruto)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  } catch {
    return null
  }
  return bruto
}

function segredoSso() {
  const s = db.getSetting('obras_sso_secret')
  return typeof s === 'string' && s.length >= SEGREDO_MINIMO ? s : null
}

// Lê tudo do banco a cada chamada. Devolve { url, segredo, user } ou { erro }.
function verificar(req) {
  const url     = obrasUrl()
  const segredo = segredoSso()
  if (!url || !segredo) return { erro: 'O acesso ao Esfera Obras não está configurado. Fale com o administrador.' }
  const user = db.getAppUser(req.user.userId)
  if (!user || !user.active) return { erro: 'Usuário inativo ou inexistente.' }
  if (!user.obras_login) return { erro: 'Seu usuário não tem acesso ao Esfera Obras. Fale com o administrador.' }
  return { url, segredo, user }
}

// GET /api/obras/status → { habilitado }
router.get('/status', (req, res) => {
  res.json({ habilitado: !verificar(req).erro })
})

// POST /api/obras/ticket → { url, ticket }
router.post('/ticket', (req, res) => {
  const v = verificar(req)
  if (v.erro) return res.status(403).json({ error: v.erro })

  const iat = Math.floor(Date.now() / 1000)
  const ticket = jwt.sign({
    iss:   'gerenciador-esfera',
    aud:   'esfera-obras',
    sub:   String(v.user.id),
    login: v.user.obras_login,
    nome:  v.user.name,
    iat,
    exp:   iat + VALIDADE_S,
    jti:   crypto.randomBytes(16).toString('hex')
  }, v.segredo, { algorithm: 'HS256' })

  db.insertObrasSsoLog({ user_id: v.user.id, obras_login: v.user.obras_login, ip: req.ip })

  res.set('Cache-Control', 'no-store')
  res.json({ url: `${v.url}/sso`, ticket })
})

module.exports = router
