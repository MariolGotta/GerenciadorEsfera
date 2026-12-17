// Item 6 (SEC-1): rotas de TOTP só para admin e owner (papel lido do banco).
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const speakeasy = require('speakeasy')
const h = require('./helper')

const tokens = {}
const SEGREDO_ATIVO = speakeasy.generateSecret({ length: 20 }).base32 // inventado

before(async () => {
  await h.start()
  h.createUser('func_totp', 'employee')
  h.createUser('admin_totp', 'admin')
  h.createUser('dono_totp', 'owner')
  h.createUser('admin_rebaixado_totp', 'admin')
  tokens.employee = await h.login('func_totp')
  tokens.admin    = await h.login('admin_totp')
  tokens.owner    = await h.login('dono_totp')
  tokens.rebaixado = await h.login('admin_rebaixado_totp')
})
after(() => h.stop())

function estado() {
  return { ativo: h.db.getSetting('totp_secret'), pendente: h.db.getSetting('totp_secret_pending') }
}

test('employee recebe 403 nas três rotas e o TOTP do sistema não muda', async () => {
  h.db.setSetting('totp_secret', SEGREDO_ATIVO)
  h.db.setSetting('totp_secret_pending', '')
  const antes = estado()

  const s = await h.request('POST', '/api/auth/setup-totp', { token: tokens.employee })
  assert.strictEqual(s.status, 403)
  assert.ok(!s.json.secret)
  assert.match(s.json.error, /restrit/i)

  // mesmo que exista um pendente (gerado por um admin), o employee não confirma
  h.db.setSetting('totp_secret_pending', speakeasy.generateSecret({ length: 20 }).base32)
  const pend = h.db.getSetting('totp_secret_pending')
  const c = await h.request('POST', '/api/auth/confirm-totp', {
    token: tokens.employee, body: { code: speakeasy.totp({ secret: pend, encoding: 'base32' }) }
  })
  assert.strictEqual(c.status, 403)

  const r = await h.request('DELETE', '/api/auth/remove-totp', { token: tokens.employee })
  assert.strictEqual(r.status, 403)

  assert.strictEqual(h.db.getSetting('totp_secret'), antes.ativo)
  assert.strictEqual(h.db.getSetting('totp_secret_pending'), pend)
  h.db.setSetting('totp_secret_pending', '')
})

test('admin rebaixado para employee (mesmo token) também recebe 403', async () => {
  h.db.setSetting('totp_secret', SEGREDO_ATIVO)
  const id = h.db.getAppUserByUsername('admin_rebaixado_totp').id
  h.db.updateAppUser(id, { role: 'employee' })
  assert.strictEqual((await h.request('POST', '/api/auth/setup-totp', { token: tokens.rebaixado })).status, 403)
  assert.strictEqual((await h.request('DELETE', '/api/auth/remove-totp', { token: tokens.rebaixado })).status, 403)
  assert.strictEqual(h.db.getSetting('totp_secret'), SEGREDO_ATIVO)
})

for (const papel of ['admin', 'owner']) {
  test(`${papel} configura, confirma e remove o TOTP`, async () => {
    h.db.setSetting('totp_secret', '')
    const s = await h.request('POST', '/api/auth/setup-totp', { token: tokens[papel] })
    assert.strictEqual(s.status, 200)
    assert.ok(s.json.secret)
    const code = speakeasy.totp({ secret: s.json.secret, encoding: 'base32' })
    const c = await h.request('POST', '/api/auth/confirm-totp', { token: tokens[papel], body: { code } })
    assert.strictEqual(c.status, 200)
    assert.strictEqual(h.db.getSetting('totp_secret'), s.json.secret)
    const r = await h.request('DELETE', '/api/auth/remove-totp', { token: tokens[papel] })
    assert.strictEqual(r.status, 200)
    assert.strictEqual(h.db.getSetting('totp_secret'), '')
  })
}

test('sem login: 401 nas três rotas', async () => {
  assert.strictEqual((await h.request('POST', '/api/auth/setup-totp')).status, 401)
  assert.strictEqual((await h.request('POST', '/api/auth/confirm-totp', { body: { code: '000000' } })).status, 401)
  assert.strictEqual((await h.request('DELETE', '/api/auth/remove-totp')).status, 401)
})
