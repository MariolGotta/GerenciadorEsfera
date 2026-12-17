// Login único (item 6): conferências extras.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const fs   = require('fs')
const path = require('path')
const jwt  = require('jsonwebtoken')
const h = require('./helper')

const SEGREDO_SSO = 'segredo-sso-de-teste-0123456789-abcdefghij' // inventado

before(() => h.start())
after(() => h.stop())

test('nome e login com acentos e espaço chegam intactos no ticket', async () => {
  h.db.setSetting('obras_url', 'https://obras.teste.invalid')
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
  const id = h.db.createAppUser({ name: 'José Conceição', username: 'jose_acento', password_hash: require('bcryptjs').hashSync(h.SENHA_TESTE, 4), role: 'employee', obras_login: 'José C' })
  const token = await h.login('jose_acento')
  const r = await h.request('POST', '/api/obras/ticket', { token })
  assert.strictEqual(r.status, 200)
  const c = jwt.verify(r.json.ticket, SEGREDO_SSO, { algorithms: ['HS256'] })
  assert.strictEqual(c.nome, 'José Conceição')
  assert.strictEqual(c.login, 'José C')
  assert.strictEqual(c.sub, String(id))
  assert.strictEqual(r.json.url, 'https://obras.teste.invalid/sso')
})

test('frontend: o botão Obras envia o ticket por formulário POST (campo "ticket"), nunca na URL', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../client/src/components/Sidebar.jsx'), 'utf8')
  assert.match(src, /window\.open\(''\s*,/)               // aba em branco aberta no clique
  assert.match(src, /api\.post\('\/obras\/ticket'\)/)
  assert.match(src, /method\s*=\s*'POST'/)
  assert.match(src, /\.name\s*=\s*'ticket'/)
  assert.match(src, /\.close\(\)/)                       // fecha a aba se der erro
  assert.doesNotMatch(src, /[?&]ticket=/)
  assert.doesNotMatch(src, /location(\.href)?\s*=.*ticket/)
  assert.doesNotMatch(src, /window\.open\([^)]*ticket/)
})
