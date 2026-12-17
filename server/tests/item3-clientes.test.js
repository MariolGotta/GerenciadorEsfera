// Item 3: employee não apaga cliente; admin e owner apagam; todos criam e editam.
// Integrações desligadas: sem wp_url no banco de teste, o ArqDrive falha localmente (sem rede).
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

const tokens = {}

before(async () => {
  await h.start()
  h.createUser('func_cli', 'employee')
  h.createUser('admin_cli', 'admin')
  h.createUser('dono_cli', 'owner')
  tokens.employee = await h.login('func_cli')
  tokens.admin    = await h.login('admin_cli')
  tokens.owner    = await h.login('dono_cli')
})
after(() => h.stop())

const origWarn = console.warn
async function criarCliente(token, nome) {
  console.warn = () => {} // aviso esperado: "ArqDrive: pasta não criada"
  try {
    return await h.request('POST', '/api/clients', { token, body: { name: nome } })
  } finally { console.warn = origWarn }
}

test('employee cria e edita cliente', async () => {
  const c = await criarCliente(tokens.employee, 'Cliente do Funcionario')
  assert.strictEqual(c.status, 201)
  const e = await h.request('PUT', `/api/clients/${c.json.id}`, { token: tokens.employee, body: { phone: '0000-0000' } })
  assert.strictEqual(e.status, 200)
  assert.strictEqual(e.json.phone, '0000-0000')
})

test('employee recebe 403 ao apagar cliente e o cliente continua lá', async () => {
  const c = await criarCliente(tokens.admin, 'Cliente Protegido')
  const r = await h.request('DELETE', `/api/clients/${c.json.id}`, { token: tokens.employee })
  assert.strictEqual(r.status, 403)
  assert.ok(h.db.getClient(c.json.id), 'cliente foi apagado')
})

for (const papel of ['admin', 'owner']) {
  test(`${papel} apaga cliente`, async () => {
    const c = await criarCliente(tokens[papel], `Cliente para apagar ${papel}`)
    const r = await h.request('DELETE', `/api/clients/${c.json.id}`, { token: tokens[papel] })
    assert.strictEqual(r.status, 200)
    assert.strictEqual(h.db.getClient(c.json.id), undefined)
  })
}

test('sem login não apaga', async () => {
  const c = await criarCliente(tokens.admin, 'Cliente Sem Login')
  const r = await h.request('DELETE', `/api/clients/${c.json.id}`)
  assert.strictEqual(r.status, 401)
  assert.ok(h.db.getClient(c.json.id))
})
