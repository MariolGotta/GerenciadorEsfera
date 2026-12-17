// Item 2: GET /api/settings e /api/users não devolvem segredos nem password_hash.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

// Valores inventados, só para o teste
const SEGREDOS = {
  trello_token:        'TRELLO-TOKEN-FALSO-111',
  wp_app_password:     'WP-SENHA-APP-FALSA-222',
  totp_secret:         'TOTPSEGREDOFALSO333',
  totp_secret_pending: 'TOTPPENDENTEFALSO444',
  app_password_hash:   'HASH-ANTIGO-FALSO-555'
}
let tokenOwner, tokenAdmin, tokenFunc

before(async () => {
  await h.start()
  h.createUser('dono_cfg', 'owner')
  h.createUser('admin_cfg', 'admin')
  h.createUser('func_cfg', 'employee')
  tokenOwner = await h.login('dono_cfg')
  tokenAdmin = await h.login('admin_cfg')
  tokenFunc  = await h.login('func_cfg')
  for (const [k, v] of Object.entries(SEGREDOS)) h.db.setSetting(k, v)
  h.db.setSetting('wp_url', 'https://exemplo.invalid')
  h.db.setSetting('trello_board_id', 'BOARD-TESTE')
})
after(() => h.stop())

function semSegredos(text) {
  const jwtSecret = h.db.getSetting('jwt_secret')
  assert.ok(jwtSecret, 'jwt_secret deveria existir após o login')
  assert.ok(!text.includes(jwtSecret), 'vazou jwt_secret')
  assert.ok(!text.includes('jwt_secret'), 'chave jwt_secret não deve aparecer')
  for (const [k, v] of Object.entries(SEGREDOS)) assert.ok(!text.includes(v), `vazou ${k}`)
  assert.ok(!text.includes('password_hash'), 'vazou password_hash')
  assert.ok(!text.includes('$2a$') && !text.includes('$2b$'), 'vazou hash bcrypt')
}

for (const [papel, tk] of [['owner', () => tokenOwner], ['admin', () => tokenAdmin], ['employee', () => tokenFunc]]) {
  test(`GET /api/settings (${papel}) não contém segredos e indica o que está configurado`, async () => {
    const r = await h.request('GET', '/api/settings', { token: tk() })
    assert.strictEqual(r.status, 200)
    semSegredos(r.text)
    assert.strictEqual(r.json.wp_url, 'https://exemplo.invalid')
    assert.strictEqual(r.json.trello_board_id, 'BOARD-TESTE')
    assert.strictEqual(r.json.trello_token_set, true)
    assert.strictEqual(r.json.wp_app_password_set, true)
    assert.strictEqual(r.json.totp_secret_set, true)
  })
}

test('PUT /api/settings: segredo vazio mantém o atual; preenchido troca; flags não viram configuração', async () => {
  const atual = (await h.request('GET', '/api/settings', { token: tokenOwner })).json
  // O frontend reenvia o que recebeu + campos de segredo vazios
  const r = await h.request('PUT', '/api/settings', {
    token: tokenOwner,
    body: { ...atual, trello_token: '', wp_app_password: '', wp_url: 'https://novo.invalid' }
  })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(h.db.getSetting('trello_token'), SEGREDOS.trello_token)
  assert.strictEqual(h.db.getSetting('wp_app_password'), SEGREDOS.wp_app_password)
  assert.strictEqual(h.db.getSetting('wp_url'), 'https://novo.invalid')
  assert.strictEqual(h.db.getSetting('trello_token_set'), null)
  assert.strictEqual(h.db.getSetting('wp_app_password_set'), null)

  const r2 = await h.request('PUT', '/api/settings', { token: tokenOwner, body: { trello_token: 'TOKEN-NOVO-FALSO' } })
  assert.strictEqual(r2.status, 200)
  assert.strictEqual(h.db.getSetting('trello_token'), 'TOKEN-NOVO-FALSO')
  const r3 = await h.request('GET', '/api/settings', { token: tokenOwner })
  assert.ok(!r3.text.includes('TOKEN-NOVO-FALSO'))
})

test('GET /api/users não devolve password_hash', async () => {
  const r = await h.request('GET', '/api/users', { token: tokenAdmin })
  assert.strictEqual(r.status, 200)
  assert.ok(r.json.length >= 3)
  semSegredos(r.text)
})

test('POST /api/users não devolve password_hash (só a senha temporária)', async () => {
  const r = await h.request('POST', '/api/users', { token: tokenAdmin, body: { name: 'Novo', username: 'novo_cfg' } })
  assert.strictEqual(r.status, 201)
  assert.ok(r.json.tempPassword)
  semSegredos(r.text)
})

test('PUT /api/users/:id não devolve password_hash e continua salvando', async () => {
  const id = h.db.getAppUserByUsername('func_cfg').id
  const r = await h.request('PUT', `/api/users/${id}`, { token: tokenAdmin, body: { name: 'Nome Alterado' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.json.name, 'Nome Alterado')
  assert.strictEqual(r.json.username, 'func_cfg')
  semSegredos(r.text)
})

test('respostas de login/verify não devolvem password_hash', async () => {
  const r = await h.request('POST', '/api/auth/login', { body: { username: 'admin_cfg', password: h.SENHA_TESTE } })
  assert.strictEqual(r.status, 200)
  assert.ok(!r.text.includes('password_hash'))
  const v = await h.request('GET', '/api/auth/verify', { token: r.json.token })
  assert.ok(!v.text.includes('password_hash'))
})
