// Login único (item 2): GET /api/obras/status e POST /api/obras/ticket,
// conforme o contrato combinado com o Esfera Obras.
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert')
const crypto = require('crypto')
const jwt    = require('jsonwebtoken')
const h = require('./helper')

// Valores INVENTADOS, só para os testes
const SEGREDO_SSO = 'segredo-sso-de-teste-0123456789-abcdefghij'
const OBRAS_URL   = 'http://obras.teste.invalid:8765'

before(() => h.start())
after(() => h.stop())

beforeEach(() => {
  h.db.setSetting('obras_url', OBRAS_URL)
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
})

let seq = 0
async function usuarioComObras(role = 'employee', obrasLogin = 'eng.obras') {
  const username = `obras_${role}_${++seq}`
  const id = h.createUser(username, role)
  if (obrasLogin !== null) h.db.updateAppUser(id, { obras_login: obrasLogin })
  return { id, username, token: await h.login(username) }
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function logs() {
  return h.db.getDb().prepare('SELECT * FROM obras_sso_log ORDER BY id').all()
}

test('ticket válido: url, cabeçalho, claims exatos e assinatura HS256 com o segredo do login único', async () => {
  const u = await usuarioComObras('employee', 'joao.obras')
  const antes = Math.floor(Date.now() / 1000)
  const r = await h.request('POST', '/api/obras/ticket', { token: u.token })
  const depois = Math.floor(Date.now() / 1000)
  assert.strictEqual(r.status, 200, r.text)
  assert.deepStrictEqual(Object.keys(r.json).sort(), ['ticket', 'url'])
  assert.strictEqual(r.json.url, `${OBRAS_URL}/sso`)
  assert.match(r.headers.get('cache-control') || '', /no-store/)

  const ticket = r.json.ticket
  const [h64, p64, s64] = ticket.split('.')
  assert.deepStrictEqual(JSON.parse(Buffer.from(h64, 'base64url').toString()), { alg: 'HS256', typ: 'JWT' })

  // Assinatura recalculada à mão (HMAC-SHA256 de "cabeçalho.payload")
  const esperado = b64url(crypto.createHmac('sha256', SEGREDO_SSO).update(`${h64}.${p64}`).digest())
  assert.strictEqual(s64, esperado)

  // E validada com jsonwebtoken, exigindo HS256, iss e aud
  const claims = jwt.verify(ticket, SEGREDO_SSO, {
    algorithms: ['HS256'], issuer: 'gerenciador-esfera', audience: 'esfera-obras'
  })
  assert.deepStrictEqual(Object.keys(claims).sort(), ['aud', 'exp', 'iat', 'iss', 'jti', 'login', 'nome', 'sub'])
  assert.strictEqual(claims.iss, 'gerenciador-esfera')
  assert.strictEqual(claims.aud, 'esfera-obras')
  assert.strictEqual(claims.sub, String(u.id))
  assert.strictEqual(typeof claims.sub, 'string')
  assert.strictEqual(claims.login, 'joao.obras')
  assert.strictEqual(claims.nome, `Usuário ${u.username}`)
  assert.ok(Number.isInteger(claims.iat) && claims.iat >= antes && claims.iat <= depois)
  assert.strictEqual(claims.exp - claims.iat, 60)
  assert.match(claims.jti, /^[0-9a-f]{32}$/)
})

test('ticket NÃO é assinado com o jwt_secret do Gerenciador', async () => {
  const u = await usuarioComObras()
  const r = await h.request('POST', '/api/obras/ticket', { token: u.token })
  assert.strictEqual(r.status, 200)
  assert.throws(() => jwt.verify(r.json.ticket, h.db.getSetting('jwt_secret')))
  // e o ticket não serve como token do próprio Gerenciador
  assert.strictEqual((await h.request('GET', '/api/obras/status', { token: r.json.ticket })).status, 401)
})

test('jti é diferente a cada ticket', async () => {
  const u = await usuarioComObras()
  const jtis = new Set()
  for (let i = 0; i < 5; i++) {
    const r = await h.request('POST', '/api/obras/ticket', { token: u.token })
    assert.strictEqual(r.status, 200)
    jtis.add(jwt.decode(r.json.ticket).jti)
  }
  assert.strictEqual(jtis.size, 5)
})

test('obras_url com barra no fim (gravada direto no banco) não gera "//sso"', async () => {
  h.db.setSetting('obras_url', OBRAS_URL + '/')
  const u = await usuarioComObras()
  const r = await h.request('POST', '/api/obras/ticket', { token: u.token })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.json.url, `${OBRAS_URL}/sso`)
})

test('cada ticket emitido grava uma linha em obras_sso_log (usuário, obras_login, data/hora, IP), sem o ticket', async () => {
  const u = await usuarioComObras('admin', 'maria.obras')
  const n = logs().length
  const r = await h.request('POST', '/api/obras/ticket', { token: u.token })
  assert.strictEqual(r.status, 200)
  const novos = logs().slice(n)
  assert.strictEqual(novos.length, 1)
  assert.strictEqual(novos[0].user_id, u.id)
  assert.strictEqual(novos[0].obras_login, 'maria.obras')
  assert.match(novos[0].ip, /127\.0\.0\.1/)
  assert.match(novos[0].criado_em, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  assert.ok(!JSON.stringify(novos[0]).includes(r.json.ticket))
})

test('status: habilitado só com obras_url, segredo e obras_login do usuário', async () => {
  const com = await usuarioComObras()
  const sem = await usuarioComObras('admin', null)
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: com.token })).json, { habilitado: true })
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: sem.token })).json, { habilitado: false })

  h.db.setSetting('obras_url', '')
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: com.token })).json, { habilitado: false })
  h.db.setSetting('obras_url', OBRAS_URL)

  h.db.setSetting('obras_sso_secret', '')
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: com.token })).json, { habilitado: false })
})

test('status lê o obras_login do banco a cada chamada (sem novo login)', async () => {
  const u = await usuarioComObras()
  assert.strictEqual((await h.request('GET', '/api/obras/status', { token: u.token })).json.habilitado, true)
  h.db.updateAppUser(u.id, { obras_login: null })
  assert.strictEqual((await h.request('GET', '/api/obras/status', { token: u.token })).json.habilitado, false)
  assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token: u.token })).status, 403)
  h.db.updateAppUser(u.id, { obras_login: 'voltou' })
  assert.strictEqual((await h.request('GET', '/api/obras/status', { token: u.token })).json.habilitado, true)
})

test('403 sem obras_login no usuário (e nada gravado no log)', async () => {
  const u = await usuarioComObras('owner', null)
  const n = logs().length
  const r = await h.request('POST', '/api/obras/ticket', { token: u.token })
  assert.strictEqual(r.status, 403)
  assert.match(r.json.error, /Esfera Obras/)
  assert.ok(!('ticket' in r.json))
  assert.strictEqual(logs().length, n)
})

test('403 sem obras_url configurada', async () => {
  const u = await usuarioComObras()
  h.db.setSetting('obras_url', '')
  const r = await h.request('POST', '/api/obras/ticket', { token: u.token })
  assert.strictEqual(r.status, 403)
  assert.match(r.json.error, /Esfera Obras/)
})

test('403 sem segredo configurado (ou com segredo curto demais)', async () => {
  const u = await usuarioComObras()
  h.db.setSetting('obras_sso_secret', '')
  assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token: u.token })).status, 403)
  h.db.setSetting('obras_sso_secret', 'curto-demais')
  assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token: u.token })).status, 403)
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: u.token })).json, { habilitado: false })
})

test('usuário inativo recebe 401 (status e ticket) e nada é gravado', async () => {
  const u = await usuarioComObras()
  h.db.updateAppUser(u.id, { active: 0 })
  const n = logs().length
  assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token: u.token })).status, 401)
  assert.strictEqual((await h.request('GET', '/api/obras/status', { token: u.token })).status, 401)
  assert.strictEqual(logs().length, n)
})

test('sem login: 401 (status e ticket)', async () => {
  assert.strictEqual((await h.request('POST', '/api/obras/ticket')).status, 401)
  assert.strictEqual((await h.request('GET', '/api/obras/status')).status, 401)
  assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token: 'token-invalido' })).status, 401)
})

test('GET não emite ticket (só POST)', async () => {
  const u = await usuarioComObras()
  const n = logs().length
  const r = await h.request('GET', '/api/obras/ticket', { token: u.token })
  assert.ok(!(r.json && r.json.ticket))
  assert.ok(!/eyJ/.test(r.text))
  assert.strictEqual(logs().length, n)
})
