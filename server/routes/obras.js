// Login único com o Esfera Obras (botão "Obras" do menu).
// Contrato: docs/login-unico.md. Montado em /api/obras atrás do authMiddleware
// (que já confere no banco que o usuário existe e está ativo).
const express = require('express')
const crypto  = require('crypto')
const jwt     = require('jsonwebtoken')
const db      = require('../database')
const { segredoDoAmbiente, segredoValido, canonicalizarObrasUrl } = require('../obrasConfig')

const router = express.Router()

const VALIDADE_S     = 60

// Limite de tickets por usuário (em memória; reiniciar o serviço zera)
const LIMITE_TICKETS = 10
const JANELA_MS      = 60 * 1000
const MAX_MAPA       = 10000
let relogio = () => Date.now()
const pedidos = new Map() // userId -> [instantes dos tickets emitidos na janela]

// Registra um pedido. Devolve false se pode emitir, ou os segundos de espera.
function excedeu(userId) {
  const agora = relogio()
  const lista = (pedidos.get(userId) || []).filter(t => agora - t < JANELA_MS)
  if (lista.length >= LIMITE_TICKETS) {
    pedidos.set(userId, lista)
    return Math.max(1, Math.ceil((lista[0] + JANELA_MS - agora) / 1000))
  }
  lista.push(agora)
  pedidos.delete(userId) // reinsere no fim (o mais recente)
  pedidos.set(userId, lista)
  if (pedidos.size > MAX_MAPA) {
    for (const [k, l] of pedidos) if (!l.some(t => agora - t < JANELA_MS)) pedidos.delete(k)
    // ainda cheio: descarta os mais antigos
    for (const k of pedidos.keys()) { if (pedidos.size <= MAX_MAPA) break; pedidos.delete(k) }
  }
  return false
}

// Endereço do Esfera Obras na forma canônica; null se vazio ou fora da regra.
function obrasUrl() {
  return canonicalizarObrasUrl(db.getSetting('obras_url'))
}

// Primeiro a variável de ambiente OBRAS_SSO_SECRET; só se estiver vazia, o banco.
// Variável preenchida mas inválida desliga o login único (não cai para o banco).
function segredoSso() {
  const env = segredoDoAmbiente()
  const s = env || db.getSetting('obras_sso_secret')
  return segredoValido(s) ? s : null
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

// Nome de exibição para o ticket: controle e separadores de linha viram espaço;
// no máximo 100 caracteres (contados por caractere, sem partir emoji).
function limparNome(nome) {
  return Array.from(String(nome || '').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')).slice(0, 100).join('')
}

// GET /api/obras/status → { habilitado }
router.get('/status', (req, res) => {
  res.json({ habilitado: !verificar(req).erro })
})

// POST /api/obras/ticket → { url, ticket }
router.post('/ticket', (req, res) => {
  const v = verificar(req)
  if (v.erro) return res.status(403).json({ error: v.erro })
  const espera = excedeu(v.user.id)
  if (espera) {
    res.set('Retry-After', String(espera))
    return res.status(429).json({ error: 'Muitos pedidos de acesso ao Esfera Obras. Aguarde um minuto e tente de novo.' })
  }

  const iat = Math.floor(Date.now() / 1000)
  const ticket = jwt.sign({
    iss:   'gerenciador-esfera',
    aud:   'esfera-obras',
    sub:   String(v.user.id),
    login: v.user.obras_login,
    nome:  limparNome(v.user.name),
    iat,
    exp:   iat + VALIDADE_S,
    jti:   crypto.randomBytes(16).toString('hex')
  }, v.segredo, { algorithm: 'HS256' })

  db.insertObrasSsoLog({ user_id: v.user.id, obras_login: v.user.obras_login, ip: req.ip })

  res.set('Cache-Control', 'no-store')
  res.json({ url: `${v.url}/sso`, ticket })
})

// Para os testes
router.definirRelogio = (fn) => { relogio = fn }
router.limiteTicket = { excedeu, tamanho: () => pedidos.size, MAX_MAPA }

module.exports = router
