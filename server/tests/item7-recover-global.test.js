// Item 7 (SEC-2): contador GLOBAL de falhas do /recover (o segredo TOTP é um só).
// 10 falhas em 15 min, de quaisquer usernames, bloqueiam o /recover para todos por 15 min.
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert')
const speakeasy = require('speakeasy')
const h = require('./helper')
const authRouter = require('../routes/auth')

const MIN = 60 * 1000
let agora = Date.parse('2026-02-01T12:00:00Z')
const SEGREDO = speakeasy.generateSecret({ length: 20 }).base32 // inventado
const codigo = () => speakeasy.totp({ secret: SEGREDO, encoding: 'base32' })

before(async () => {
  authRouter.definirRelogio(() => agora)
  await h.start()
  h.createUser('admin_g1', 'admin')
  h.createUser('admin_g2', 'admin')
  h.db.setSetting('totp_secret', SEGREDO)
})
after(() => h.stop())
beforeEach(() => { agora += 60 * MIN })

const recover = (username, totpCode) => h.request('POST', '/api/auth/recover', {
  body: { username, totpCode, newPassword: 'nova-senha-teste' }
})

test('10 falhas com usernames diferentes bloqueiam o /recover para todos', async () => {
  for (let i = 0; i < 10; i++) {
    assert.strictEqual((await recover(`x${i}`, '000000')).status, 401, `falha ${i + 1}`)
  }
  const r = await recover('admin_g1', codigo())
  assert.strictEqual(r.status, 429)
  assert.match(r.json.error, /tentativas/i)
  // e o login normal não é afetado
  assert.strictEqual((await h.request('POST', '/api/auth/login', { body: { username: 'admin_g2', password: h.SENHA_TESTE } })).status, 200)
})

test('após a janela de 15 minutos o /recover volta', async () => {
  for (let i = 0; i < 10; i++) await recover(`y${i}`, '000000')
  agora += 14 * MIN
  assert.strictEqual((await recover('admin_g1', codigo())).status, 429)
  agora += MIN + 1000
  assert.strictEqual((await recover('admin_g1', codigo())).status, 200)
})

test('9 falhas não bloqueiam; falhas fora da janela não contam', async () => {
  for (let i = 0; i < 9; i++) await recover(`z${i}`, '000000')
  agora += 16 * MIN
  for (let i = 0; i < 9; i++) assert.strictEqual((await recover(`w${i}`, '000000')).status, 401)
  assert.strictEqual((await recover('admin_g1', codigo())).status, 200)
})

test('sucesso de um admin não zera o contador global nem o de outros usuários', async () => {
  for (let i = 0; i < 4; i++) await recover('admin_g2', '000000') // 4 falhas de admin_g2
  for (let i = 0; i < 5; i++) await recover(`v${i}`, '000000')    // +5 = 9 globais
  assert.strictEqual((await recover('admin_g1', codigo())).status, 200) // sucesso de outro
  // contador do admin_g2 continua em 4: a 5ª falha dele o bloqueia
  assert.strictEqual((await recover('admin_g2', '000000')).status, 401) // 10ª global -> bloqueia todos
  assert.strictEqual((await recover('admin_g1', codigo())).status, 429)
})
