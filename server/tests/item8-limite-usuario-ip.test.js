// Item 8 (SEC-3): limite principal por usuário+IP (5), global por usuário (30)
// e por IP (20). Nome de usuário exatamente como enviado (sem minúsculas).
// Os pedidos saem de IPs diferentes do loopback (127.0.0.x) via localAddress.
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert')
const http = require('http')
const h = require('./helper')
const authRouter = require('../routes/auth')

const MIN = 60 * 1000
let agora = Date.parse('2026-03-01T12:00:00Z')
let base

before(async () => {
  authRouter.definirRelogio(() => agora)
  base = new URL(await h.start())
  h.createUser('func2', 'employee')
  h.createUser('func3', 'employee')
})
after(() => h.stop())
beforeEach(() => { agora += 60 * MIN })

// Login vindo de um IP específico
function loginDe(ip, username, password) {
  const body = JSON.stringify({ username, password })
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: base.hostname, port: base.port, path: '/api/auth/login', method: 'POST',
      localAddress: ip, agent: false,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
    }, res => {
      let d = ''
      res.on('data', c => { d += c })
      res.on('end', () => { let json = null; try { json = JSON.parse(d) } catch (_) {} ; resolve({ status: res.statusCode, json }) })
    })
    req.on('error', reject)
    req.end(body)
  })
}

test('5 falhas de um IP contra func2 NÃO travam func2 vindo de outro IP', async () => {
  for (let i = 0; i < 5; i++) assert.strictEqual((await loginDe('127.0.0.11', 'func2', 'errada')).status, 401)
  const r = await loginDe('127.0.0.12', 'func2', h.SENHA_TESTE)
  assert.strictEqual(r.status, 200)
  assert.ok(r.json.token)
})

test('5 falhas do mesmo IP travam a combinação usuário+IP (mesmo com senha certa)', async () => {
  for (let i = 0; i < 5; i++) await loginDe('127.0.0.13', 'func2', 'errada')
  assert.strictEqual((await loginDe('127.0.0.13', 'func2', h.SENHA_TESTE)).status, 429)
  // o mesmo IP ainda entra com outro usuário
  assert.strictEqual((await loginDe('127.0.0.13', 'func3', h.SENHA_TESTE)).status, 200)
  agora += 15 * MIN + 1000
  assert.strictEqual((await loginDe('127.0.0.13', 'func2', h.SENHA_TESTE)).status, 200)
})

test('limite global de 30 falhas por usuário trava de qualquer IP', async () => {
  // 10 IPs x 3 falhas = 30 (nenhum IP chega a 5 na combinação nem a 20 no IP)
  for (let n = 0; n < 10; n++) {
    for (let i = 0; i < 3; i++) {
      assert.strictEqual((await loginDe(`127.0.1.${n + 1}`, 'func2', 'errada')).status, 401)
    }
  }
  assert.strictEqual((await loginDe('127.0.2.1', 'func2', h.SENHA_TESTE)).status, 429)
  // outros usuários não são afetados
  assert.strictEqual((await loginDe('127.0.2.1', 'func3', h.SENHA_TESTE)).status, 200)
  agora += 15 * MIN + 1000
  assert.strictEqual((await loginDe('127.0.2.1', 'func2', h.SENHA_TESTE)).status, 200)
})

test('29 falhas distribuídas não travam o usuário', async () => {
  for (let n = 0; n < 29; n++) await loginDe(`127.0.3.${n + 1}`, 'func2', 'errada')
  assert.strictEqual((await loginDe('127.0.4.1', 'func2', h.SENHA_TESTE)).status, 200)
})

test('FUNC2 e func2 são contadores distintos', async () => {
  for (let i = 0; i < 5; i++) assert.strictEqual((await loginDe('127.0.0.14', 'FUNC2', 'errada')).status, 401)
  assert.strictEqual((await loginDe('127.0.0.14', 'FUNC2', 'errada')).status, 429)
  const r = await loginDe('127.0.0.14', 'func2', h.SENHA_TESTE)
  assert.strictEqual(r.status, 200)
})

test('limite por IP (20) continua valendo', async () => {
  for (let i = 0; i < 20; i++) await loginDe('127.0.0.15', `inexistente_${i % 5}_${Math.floor(i / 5)}`, 'x')
  assert.strictEqual((await loginDe('127.0.0.15', 'func3', h.SENHA_TESTE)).status, 429)
  assert.strictEqual((await loginDe('127.0.0.16', 'func3', h.SENHA_TESTE)).status, 200)
})
