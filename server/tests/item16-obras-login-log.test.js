// Login único, rodada 2 (SEC-1): toda troca de obras_login fica registrada em
// obras_login_log, e um admin que não é owner não altera o PRÓPRIO obras_login.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

let admin, admin2, owner, adminId, admin2Id, ownerId, alvoId

before(async () => {
  await h.start()
  adminId  = h.createUser('adm_log', 'admin')
  admin2Id = h.createUser('adm2_log', 'admin')
  ownerId  = h.createUser('own_log', 'owner')
  alvoId   = h.createUser('alvo_log', 'employee')
  admin  = await h.login('adm_log')
  admin2 = await h.login('adm2_log')
  owner  = await h.login('own_log')
})
after(() => h.stop())

const trocas = () => h.db.getDb().prepare('SELECT * FROM obras_login_log ORDER BY id').all()
const put = (id, body, token) => h.request('PUT', `/api/users/${id}`, { token, body })

test('tabela obras_login_log existe com as colunas pedidas', () => {
  const cols = h.db.getDb().prepare('PRAGMA table_info(obras_login_log)').all().map(c => c.name)
  assert.deepStrictEqual(cols, ['id', 'alvo_id', 'por_id', 'antes', 'depois', 'criado_em'])
})

test('PUT que muda obras_login grava antes/depois, quem mudou e quando', async () => {
  const n = trocas().length
  assert.strictEqual((await put(alvoId, { obras_login: 'primeiro' }, admin)).status, 200)
  assert.strictEqual((await put(alvoId, { obras_login: 'segundo' }, owner)).status, 200)
  assert.strictEqual((await put(alvoId, { obras_login: '' }, admin)).status, 200)
  const novas = trocas().slice(n)
  assert.deepStrictEqual(novas.map(t => [t.alvo_id, t.por_id, t.antes, t.depois]), [
    [alvoId, adminId, null, 'primeiro'],
    [alvoId, ownerId, 'primeiro', 'segundo'],
    [alvoId, adminId, 'segundo', null]
  ])
  assert.ok(novas.every(t => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t.criado_em)))
})

test('PUT sem mudança de obras_login (ausente, igual, ou valor inválido) não grava', async () => {
  await put(alvoId, { obras_login: 'fixo' }, admin)
  const n = trocas().length
  assert.strictEqual((await put(alvoId, { name: 'Outro Nome' }, admin)).status, 200)
  assert.strictEqual((await put(alvoId, { obras_login: 'fixo' }, admin)).status, 200)
  assert.strictEqual((await put(alvoId, { obras_login: ' ruim' }, admin)).status, 400)
  assert.strictEqual((await put(alvoId, { active: 0 }, admin)).status, 200)
  assert.strictEqual(trocas().length, n)
  h.db.updateAppUser(alvoId, { active: 1 })
})

test('POST com obras_login grava a criação; sem obras_login não grava', async () => {
  const n = trocas().length
  let r = await h.request('POST', '/api/users', { token: admin, body: { name: 'Novo Log', username: 'novo_log', obras_login: 'novo.obras' } })
  assert.strictEqual(r.status, 201)
  r = await h.request('POST', '/api/users', { token: admin, body: { name: 'Sem Log', username: 'sem_log' } })
  assert.strictEqual(r.status, 201)
  r = await h.request('POST', '/api/users', { token: admin, body: { name: 'Vazio Log', username: 'vazio_log', obras_login: '' } })
  assert.strictEqual(r.status, 201)
  const novas = trocas().slice(n)
  assert.strictEqual(novas.length, 1)
  const novoId = h.db.getAppUserByUsername('novo_log').id
  assert.deepStrictEqual([novas[0].alvo_id, novas[0].por_id, novas[0].antes, novas[0].depois], [novoId, adminId, null, 'novo.obras'])
})

test('admin (não owner) não altera o PRÓPRIO obras_login: 403, nada muda, nada registrado', async () => {
  h.db.updateAppUser(adminId, { obras_login: 'meu.atual' })
  const n = trocas().length
  for (const v of ['admin', '', null]) {
    const r = await put(adminId, { obras_login: v }, admin)
    assert.strictEqual(r.status, 403, `aceitou ${JSON.stringify(v)}`)
    assert.match(r.json.error, /Peça a outro administrador/)
  }
  // e nem junto com outras mudanças (nada do pedido é aplicado)
  const r = await put(adminId, { obras_login: 'outro', name: 'Mudou Nome' }, admin)
  assert.strictEqual(r.status, 403)
  assert.strictEqual(h.db.getAppUser(adminId).obras_login, 'meu.atual')
  assert.notStrictEqual(h.db.getAppUser(adminId).name, 'Mudou Nome')
  assert.strictEqual(trocas().length, n)
})

test('admin pode editar o próprio cadastro sem mexer no obras_login (ou repetindo o mesmo valor)', async () => {
  h.db.updateAppUser(adminId, { obras_login: 'meu.atual' })
  assert.strictEqual((await put(adminId, { name: 'Admin Log' }, admin)).status, 200)
  assert.strictEqual((await put(adminId, { obras_login: 'meu.atual' }, admin)).status, 200)
  assert.strictEqual(h.db.getAppUser(adminId).obras_login, 'meu.atual')
})

test('outro admin altera o obras_login desse admin (e fica registrado)', async () => {
  const n = trocas().length
  assert.strictEqual((await put(adminId, { obras_login: 'trocado.por.colega' }, admin2)).status, 200)
  assert.strictEqual(h.db.getAppUser(adminId).obras_login, 'trocado.por.colega')
  const novas = trocas().slice(n)
  assert.deepStrictEqual(novas.map(t => [t.alvo_id, t.por_id, t.antes, t.depois]), [[adminId, admin2Id, 'meu.atual', 'trocado.por.colega']])
})

test('owner pode alterar o próprio obras_login (e fica registrado)', async () => {
  const n = trocas().length
  assert.strictEqual((await put(ownerId, { obras_login: 'dono.obras' }, owner)).status, 200)
  assert.strictEqual(h.db.getAppUser(ownerId).obras_login, 'dono.obras')
  const novas = trocas().slice(n)
  assert.deepStrictEqual(novas.map(t => [t.alvo_id, t.por_id, t.antes, t.depois]), [[ownerId, ownerId, null, 'dono.obras']])
})

test('admin continua podendo preencher o obras_login de outros, inclusive do owner (decisão do dono)', async () => {
  assert.strictEqual((await put(ownerId, { obras_login: 'dono.via.admin' }, admin)).status, 200)
  assert.strictEqual(h.db.getAppUser(ownerId).obras_login, 'dono.via.admin')
})
