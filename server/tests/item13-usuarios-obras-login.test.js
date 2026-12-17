// Login único (item 3): obras_login em POST/PUT/GET /api/users.
// Só admin/owner alteram; validação: texto, sem espaços nas pontas, até 64
// caracteres, sem caracteres de controle; vazio vira NULL.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

let admin, owner, func, funcId, alvoId

before(async () => {
  await h.start()
  h.createUser('adm_obras', 'admin')
  h.createUser('own_obras', 'owner')
  funcId = h.createUser('func_obras', 'employee')
  alvoId = h.createUser('alvo_obras', 'employee')
  admin = await h.login('adm_obras')
  owner = await h.login('own_obras')
  func  = await h.login('func_obras')
})
after(() => h.stop())

const obrasLogin = id => h.db.getAppUser(id).obras_login

test('admin grava obras_login pelo PUT e a resposta traz o campo (sem password_hash)', async () => {
  const r = await h.request('PUT', `/api/users/${alvoId}`, { token: admin, body: { obras_login: 'alvo.obras' } })
  assert.strictEqual(r.status, 200, r.text)
  assert.strictEqual(r.json.obras_login, 'alvo.obras')
  assert.ok(!('password_hash' in r.json))
  assert.strictEqual(obrasLogin(alvoId), 'alvo.obras')
})

test('owner também grava; vazio e null viram NULL', async () => {
  let r = await h.request('PUT', `/api/users/${alvoId}`, { token: owner, body: { obras_login: 'dono.definiu' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(obrasLogin(alvoId), 'dono.definiu')
  r = await h.request('PUT', `/api/users/${alvoId}`, { token: owner, body: { obras_login: '' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(obrasLogin(alvoId), null)
  h.db.updateAppUser(alvoId, { obras_login: 'x' })
  r = await h.request('PUT', `/api/users/${alvoId}`, { token: owner, body: { obras_login: null } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(obrasLogin(alvoId), null)
})

test('PUT sem obras_login não mexe no valor atual', async () => {
  h.db.updateAppUser(alvoId, { obras_login: 'fica.assim' })
  const r = await h.request('PUT', `/api/users/${alvoId}`, { token: admin, body: { name: 'Alvo Renomeado' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(obrasLogin(alvoId), 'fica.assim')
})

test('valores inválidos dão 400 e não alteram nada', async () => {
  h.db.updateAppUser(alvoId, { obras_login: 'original' })
  const invalidos = [
    ' espaco.antes', 'espaco.depois ', '   ', 'a'.repeat(65), 'tab\tno meio', 'quebra\nlinha',
    'nulo\u0000', 'del\u007f', 'c1\u0085', 123, true, ['a'], { a: 1 }
  ]
  for (const v of invalidos) {
    const r = await h.request('PUT', `/api/users/${alvoId}`, { token: admin, body: { obras_login: v, name: 'Não Muda' } })
    assert.strictEqual(r.status, 400, `aceitou ${JSON.stringify(v)}`)
    assert.match(r.json.error, /Esfera Obras/)
  }
  assert.strictEqual(obrasLogin(alvoId), 'original')
  assert.notStrictEqual(h.db.getAppUser(alvoId).name, 'Não Muda')
})

test('64 caracteres e espaço no meio são aceitos', async () => {
  let r = await h.request('PUT', `/api/users/${alvoId}`, { token: admin, body: { obras_login: 'b'.repeat(64) } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(obrasLogin(alvoId), 'b'.repeat(64))
  r = await h.request('PUT', `/api/users/${alvoId}`, { token: admin, body: { obras_login: 'Maria Silva' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(obrasLogin(alvoId), 'Maria Silva')
})

test('employee não altera o obras_login de outro nem o próprio (403)', async () => {
  h.db.updateAppUser(alvoId, { obras_login: 'do.alvo' })
  h.db.updateAppUser(funcId, { obras_login: null })
  let r = await h.request('PUT', `/api/users/${alvoId}`, { token: func, body: { obras_login: 'invadido' } })
  assert.strictEqual(r.status, 403)
  r = await h.request('PUT', `/api/users/${funcId}`, { token: func, body: { obras_login: 'eu.mesmo' } })
  assert.strictEqual(r.status, 403)
  r = await h.request('POST', '/api/users', { token: func, body: { name: 'X', username: 'xxx', obras_login: 'x' } })
  assert.strictEqual(r.status, 403)
  assert.strictEqual(obrasLogin(alvoId), 'do.alvo')
  assert.strictEqual(obrasLogin(funcId), null)
})

test('POST /api/users aceita obras_login (vazio vira NULL; inválido dá 400 e não cria)', async () => {
  let r = await h.request('POST', '/api/users', { token: admin, body: { name: 'Com Obras', username: 'com_obras', obras_login: 'com.obras' } })
  assert.strictEqual(r.status, 201, r.text)
  assert.strictEqual(r.json.obras_login, 'com.obras')
  assert.ok(!('password_hash' in r.json))
  assert.strictEqual(h.db.getAppUserByUsername('com_obras').obras_login, 'com.obras')

  r = await h.request('POST', '/api/users', { token: admin, body: { name: 'Sem Obras', username: 'sem_obras', obras_login: '' } })
  assert.strictEqual(r.status, 201)
  assert.strictEqual(r.json.obras_login, null)
  assert.strictEqual(h.db.getAppUserByUsername('sem_obras').obras_login, null)

  r = await h.request('POST', '/api/users', { token: admin, body: { name: 'Ruim', username: 'ruim_obras', obras_login: ' ruim' } })
  assert.strictEqual(r.status, 400)
  assert.strictEqual(h.db.getAppUserByUsername('ruim_obras'), undefined)
})

test('GET /api/users devolve obras_login e nenhum segredo', async () => {
  h.db.updateAppUser(alvoId, { obras_login: 'na.lista' })
  h.db.setSetting('obras_sso_secret', 'segredo-sso-de-teste-0123456789-abcdefghij')
  const r = await h.request('GET', '/api/users', { token: admin })
  assert.strictEqual(r.status, 200)
  const alvo = r.json.find(u => u.id === alvoId)
  assert.strictEqual(alvo.obras_login, 'na.lista')
  assert.ok(r.json.every(u => 'obras_login' in u && !('password_hash' in u)))
  assert.ok(!r.text.includes('segredo-sso-de-teste'))
})
