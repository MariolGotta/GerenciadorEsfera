// Teste básico: o app sobe com banco temporário e o login funciona.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

before(async () => {
  await h.start()
  h.createUser('admin_basico', 'admin')
})
after(() => h.stop())

test('login com senha certa devolve token', async () => {
  const token = await h.login('admin_basico')
  assert.ok(token)
  const r = await h.request('GET', '/api/auth/verify', { token })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.json.user.username, 'admin_basico')
})

test('rota protegida sem token devolve 401', async () => {
  const r = await h.request('GET', '/api/clients')
  assert.strictEqual(r.status, 401)
})
