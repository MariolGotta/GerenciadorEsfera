// Item 5: papel e status (ativo) lidos do banco a cada requisição, não do JWT.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

before(() => h.start())
after(() => h.stop())

async function sse(token) {
  const ctrl = new AbortController()
  const res = await fetch(`${await h.start()}/api/events?token=${encodeURIComponent(token)}`, { signal: ctrl.signal })
  const status = res.status
  ctrl.abort()
  try { await res.body?.cancel() } catch (_) {}
  return status
}

test('rebaixar admin para employee vale no pedido seguinte com o mesmo token', async () => {
  const id = h.createUser('admin_rebaixado', 'admin')
  const token = await h.login('admin_rebaixado')
  assert.strictEqual((await h.request('GET', '/api/users', { token })).status, 200)
  h.db.updateAppUser(id, { role: 'employee' })
  assert.strictEqual((await h.request('GET', '/api/users', { token })).status, 403)
})

test('rebaixado via API (PUT /api/users/:id) também vale na hora', async () => {
  h.createUser('admin_chefe', 'admin')
  const tokenChefe = await h.login('admin_chefe')
  const id = h.createUser('admin_api', 'admin')
  const token = await h.login('admin_api')
  const r = await h.request('PUT', `/api/users/${id}`, { token: tokenChefe, body: { role: 'employee' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual((await h.request('GET', '/api/users', { token })).status, 403)
})

test('o papel promovido também vale na hora', async () => {
  const id = h.createUser('func_promovido', 'employee')
  const token = await h.login('func_promovido')
  assert.strictEqual((await h.request('GET', '/api/users', { token })).status, 403)
  h.db.updateAppUser(id, { role: 'admin' })
  assert.strictEqual((await h.request('GET', '/api/users', { token })).status, 200)
})

test('usuário desativado recebe 401 com token antigo (rotas e SSE)', async () => {
  const id = h.createUser('func_desativado', 'employee')
  const token = await h.login('func_desativado')
  assert.strictEqual((await h.request('GET', '/api/clients', { token })).status, 200)
  assert.strictEqual(await sse(token), 200)
  h.db.updateAppUser(id, { active: 0 })
  assert.strictEqual((await h.request('GET', '/api/clients', { token })).status, 401)
  assert.strictEqual((await h.request('GET', '/api/users', { token })).status, 401)
  assert.strictEqual((await h.request('GET', '/api/docs/download/x.docx', { token })).status, 401)
  assert.strictEqual(await sse(token), 401)
})

test('usuário apagado recebe 401 com token antigo (rotas e SSE)', async () => {
  const id = h.createUser('func_apagado', 'employee')
  const token = await h.login('func_apagado')
  assert.strictEqual((await h.request('GET', '/api/time', { token })).status, 200)
  h.db.deleteAppUser(id)
  assert.strictEqual((await h.request('GET', '/api/time', { token })).status, 401)
  assert.strictEqual((await h.request('GET', '/api/settings', { token })).status, 401)
  assert.strictEqual(await sse(token), 401)
})

test('employee rebaixado não apaga cliente com token antigo de admin', async () => {
  const id = h.createUser('admin_cli_rebaixado', 'admin')
  const token = await h.login('admin_cli_rebaixado')
  const cliente = h.db.createClient({ name: 'Cliente Item 5' })
  h.db.updateAppUser(id, { role: 'employee' })
  const r = await h.request('DELETE', `/api/clients/${cliente}`, { token })
  assert.strictEqual(r.status, 403)
  assert.ok(h.db.getClient(cliente))
})
