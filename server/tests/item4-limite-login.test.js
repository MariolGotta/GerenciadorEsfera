// Item 4: limite de tentativas em /api/auth/login e /api/auth/recover.
// O relógio do limitador é injetado (sem esperar 15 minutos de verdade).
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert')
const speakeasy = require('speakeasy')
const h = require('./helper')
const authRouter = require('../routes/auth')

const MIN = 60 * 1000
let agora = Date.parse('2026-01-01T12:00:00Z')

before(async () => {
  authRouter.definirRelogio(() => agora)
  await h.start()
  for (const u of ['alvo', 'outro', 'reset_ok', 'bloq_fixo']) h.createUser(u, 'employee')
  h.createUser('admin_rec', 'admin')
  h.createUser('admin_rec2', 'admin')
})
after(() => h.stop())
// Cada teste começa "1 hora depois", sem resto de bloqueios do teste anterior
beforeEach(() => { agora += 60 * MIN })

const login = (username, password) =>
  h.request('POST', '/api/auth/login', { body: { username, password } })

test('5 falhas bloqueiam a 6ª mesmo com senha certa (429, mensagem em português)', async () => {
  for (let i = 0; i < 5; i++) {
    const r = await login('alvo', 'senha-errada')
    assert.strictEqual(r.status, 401, `tentativa ${i + 1}`)
  }
  const r = await login('alvo', h.SENHA_TESTE)
  assert.strictEqual(r.status, 429)
  assert.match(r.json.error, /tentativas/i)
  assert.ok(!r.json.token)
})

test('outro usuário (mesmo IP) não é afetado', async () => {
  for (let i = 0; i < 5; i++) await login('alvo', 'senha-errada')
  assert.strictEqual((await login('alvo', h.SENHA_TESTE)).status, 429)
  const r = await login('outro', h.SENHA_TESTE)
  assert.strictEqual(r.status, 200)
  assert.ok(r.json.token)
})

test('após a janela de 15 minutos o login volta a funcionar', async () => {
  for (let i = 0; i < 5; i++) await login('alvo', 'senha-errada')
  agora += 14 * MIN
  assert.strictEqual((await login('alvo', h.SENHA_TESTE)).status, 429)
  agora += 1 * MIN + 1000
  const r = await login('alvo', h.SENHA_TESTE)
  assert.strictEqual(r.status, 200)
})

test('tentativas durante o bloqueio não prolongam o bloqueio (não trava para sempre)', async () => {
  for (let i = 0; i < 5; i++) await login('bloq_fixo', 'senha-errada')
  for (let m = 0; m < 14; m++) {
    agora += MIN
    assert.strictEqual((await login('bloq_fixo', 'senha-errada')).status, 429)
  }
  agora += MIN + 1000
  assert.strictEqual((await login('bloq_fixo', h.SENHA_TESTE)).status, 200)
})

test('sucesso zera o contador do usuário', async () => {
  for (let i = 0; i < 4; i++) await login('reset_ok', 'senha-errada')
  assert.strictEqual((await login('reset_ok', h.SENHA_TESTE)).status, 200)
  for (let i = 0; i < 4; i++) assert.strictEqual((await login('reset_ok', 'senha-errada')).status, 401)
  assert.strictEqual((await login('reset_ok', h.SENHA_TESTE)).status, 200)
})

test('falhas antigas (fora da janela) não contam', async () => {
  for (let i = 0; i < 4; i++) await login('alvo', 'senha-errada')
  agora += 16 * MIN
  for (let i = 0; i < 4; i++) assert.strictEqual((await login('alvo', 'senha-errada')).status, 401)
  assert.strictEqual((await login('alvo', h.SENHA_TESTE)).status, 200)
})

test('limite por IP: muitas falhas com usuários diferentes bloqueiam o IP', async () => {
  // 20 falhas espalhadas por usuários inexistentes (nenhum chega a 5)
  for (let i = 0; i < 20; i++) await login(`nao_existe_${i % 5}_${Math.floor(i / 5)}`, 'x')
  const r = await login('outro', h.SENHA_TESTE)
  assert.strictEqual(r.status, 429)
  agora += 15 * MIN + 1000
  assert.strictEqual((await login('outro', h.SENHA_TESTE)).status, 200)
})

test('/recover: 5 códigos errados bloqueiam a 6ª tentativa mesmo com código certo; depois volta', async () => {
  const secret = speakeasy.generateSecret({ length: 20 }).base32
  h.db.setSetting('totp_secret', secret)
  const recover = (totpCode) => h.request('POST', '/api/auth/recover', {
    body: { username: 'admin_rec', totpCode, newPassword: 'nova-senha-teste' }
  })
  for (let i = 0; i < 5; i++) assert.strictEqual((await recover('000000')).status, 401)
  const codigo = () => speakeasy.totp({ secret, encoding: 'base32' })
  assert.strictEqual((await recover(codigo())).status, 429)

  // outro admin não é afetado
  const r2 = await h.request('POST', '/api/auth/recover', {
    body: { username: 'admin_rec2', totpCode: codigo(), newPassword: 'nova-senha-teste' }
  })
  assert.strictEqual(r2.status, 200)

  agora += 15 * MIN + 1000
  assert.strictEqual((await recover(codigo())).status, 200)
})
