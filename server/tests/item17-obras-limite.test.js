// Login único, rodada 2 (SEC-2): POST /api/obras/ticket limitado a 10 por minuto
// por usuário (em memória, com teto do mapa). Relógio injetável, sem esperar.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')
const obrasRouter = require('../routes/obras')

const SEGREDO_SSO = 'segredo-sso-de-teste-0123456789-abcdefghij' // inventado
let agora = Date.now()

before(async () => {
  await h.start()
  obrasRouter.definirRelogio(() => agora)
  h.db.setSetting('obras_url', 'http://obras.teste.invalid:8765')
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
})
after(() => { obrasRouter.definirRelogio(() => Date.now()); return h.stop() })

let seq = 0
async function usuario() {
  const username = `lim_obras_${++seq}`
  const id = h.createUser(username, 'employee')
  h.db.updateAppUser(id, { obras_login: `${username}.obras` })
  return { id, token: await h.login(username) }
}
const ticket = token => h.request('POST', '/api/obras/ticket', { token })
const logsDe = id => h.db.getDb().prepare('SELECT COUNT(*) c FROM obras_sso_log WHERE user_id = ?').get(id).c

test('10 tickets por minuto passam; o 11º dá 429 em português, sem ticket e sem log', async () => {
  const u = await usuario()
  for (let i = 0; i < 10; i++) assert.strictEqual((await ticket(u.token)).status, 200, `pedido ${i + 1}`)
  const r = await ticket(u.token)
  assert.strictEqual(r.status, 429)
  assert.match(r.json.error, /Muitos pedidos.*Esfera Obras/)
  assert.ok(!('ticket' in r.json))
  assert.ok(Number(r.headers.get('retry-after')) >= 1)
  assert.strictEqual(logsDe(u.id), 10)
})

test('o limite é por usuário: outro usuário continua conseguindo', async () => {
  const a = await usuario()
  const b = await usuario()
  for (let i = 0; i < 10; i++) await ticket(a.token)
  assert.strictEqual((await ticket(a.token)).status, 429)
  assert.strictEqual((await ticket(b.token)).status, 200)
})

test('depois de 1 minuto volta a liberar; pedidos recusados não prolongam o bloqueio', async () => {
  const u = await usuario()
  for (let i = 0; i < 10; i++) await ticket(u.token)
  agora += 30_000
  assert.strictEqual((await ticket(u.token)).status, 429)
  agora += 30_001
  assert.strictEqual((await ticket(u.token)).status, 200)
})

test('janela deslizante: 9 antigos + 1 novo; quando os antigos vencem, libera de novo', async () => {
  const u = await usuario()
  for (let i = 0; i < 9; i++) await ticket(u.token)
  agora += 50_000
  assert.strictEqual((await ticket(u.token)).status, 200) // 10º
  assert.strictEqual((await ticket(u.token)).status, 429)
  agora += 10_001 // os 9 primeiros vencem
  assert.strictEqual((await ticket(u.token)).status, 200)
})

test('pedido recusado por falta de acesso (403) não gasta o limite', async () => {
  const u = await usuario()
  h.db.updateAppUser(u.id, { obras_login: null })
  for (let i = 0; i < 15; i++) assert.strictEqual((await ticket(u.token)).status, 403)
  h.db.updateAppUser(u.id, { obras_login: 'voltou' })
  assert.strictEqual((await ticket(u.token)).status, 200)
})

test('o mapa de contagem tem teto (não cresce sem limite)', () => {
  const lim = obrasRouter.limiteTicket
  const max = lim.MAX_MAPA
  for (let i = 0; i < max + 500; i++) lim.excedeu(`falso-${i}`)
  assert.ok(lim.tamanho() <= max, `mapa com ${lim.tamanho()} entradas`)
  // o usuário mais recente continua contado
  for (let i = 0; i < 9; i++) assert.strictEqual(lim.excedeu(`falso-${max + 499}`), false)
  assert.notStrictEqual(lim.excedeu(`falso-${max + 499}`), false)
})
