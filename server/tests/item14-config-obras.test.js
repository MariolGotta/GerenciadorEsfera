// Login único (item 4): obras_url e obras_sso_secret em /api/settings.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

// Valores INVENTADOS, só para os testes
const SEGREDO_SSO = 'segredo-sso-de-teste-0123456789-abcdefghij'

let owner, admin, func

before(async () => {
  await h.start()
  h.createUser('own_cfg', 'owner')
  h.createUser('adm_cfg', 'admin')
  h.createUser('func_cfg', 'employee')
  owner = await h.login('own_cfg')
  admin = await h.login('adm_cfg')
  func  = await h.login('func_cfg')
})
after(() => h.stop())

const put = (body, token = owner) => h.request('PUT', '/api/settings', { token, body })

test('owner grava obras_url e obras_sso_secret; GET nunca devolve o segredo', async () => {
  let r = await put({ obras_url: 'http://servidor:8765', obras_sso_secret: SEGREDO_SSO })
  assert.strictEqual(r.status, 200, r.text)
  assert.strictEqual(h.db.getSetting('obras_url'), 'http://servidor:8765')
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), SEGREDO_SSO)
  for (const token of [owner, admin, func]) {
    r = await h.request('GET', '/api/settings', { token })
    assert.strictEqual(r.status, 200)
    assert.ok(!r.text.includes(SEGREDO_SSO))
    assert.ok(!('obras_sso_secret' in r.json))
    assert.strictEqual(r.json.obras_sso_secret_set, true)
    assert.strictEqual(r.json.obras_url, 'http://servidor:8765')
  }
})

test('segredo vazio mantém o atual; indicador _set é ignorado', async () => {
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
  const r = await put({ obras_sso_secret: '', obras_sso_secret_set: true, obras_url: 'http://servidor:8765' })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), SEGREDO_SSO)
  assert.strictEqual(h.db.getSetting('obras_sso_secret_set'), null)
})

test('segredo curto (menos de 32), não-texto, com espaço nas pontas ou igual ao jwt_secret é rejeitado', async () => {
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
  const ruins = ['a'.repeat(31), 'curto', 12345678901234567890123456789012345, ['x'.repeat(40)],
    ' ' + 'c'.repeat(40), 'c'.repeat(40) + '\n', h.db.getSetting('jwt_secret')]
  for (const v of ruins) {
    const r = await put({ obras_sso_secret: v, wp_url: 'http://nao-pode-gravar.invalid' })
    assert.strictEqual(r.status, 400, `aceitou ${JSON.stringify(v)}`)
    assert.ok(!r.text.includes(SEGREDO_SSO))
  }
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), SEGREDO_SSO)
  assert.notStrictEqual(h.db.getSetting('wp_url'), 'http://nao-pode-gravar.invalid') // nada foi gravado
  assert.strictEqual((await put({ obras_sso_secret: 'abcdefghij0123456789_-ABCDEFGHIJ' })).status, 200)
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), 'abcdefghij0123456789_-ABCDEFGHIJ')
})

test('obras_url: só http/https; barra no fim é removida; vazio desliga', async () => {
  h.db.setSetting('obras_url', 'http://antes:8765')
  const ruins = ['ftp://servidor', 'javascript:alert(1)', 'servidor:8765', 'file:///c:/x', 'http://',
    'http://usuario:senha@servidor', 'http://servidor/?a=1', 'http://servidor/#x', 123, ['http://x']]
  for (const v of ruins) {
    const r = await put({ obras_url: v })
    assert.strictEqual(r.status, 400, `aceitou ${JSON.stringify(v)}`)
    assert.match(r.json.error, /Esfera Obras/)
  }
  assert.strictEqual(h.db.getSetting('obras_url'), 'http://antes:8765')

  assert.strictEqual((await put({ obras_url: 'https://obras.escritorio.local/' })).status, 200)
  assert.strictEqual(h.db.getSetting('obras_url'), 'https://obras.escritorio.local')
  assert.strictEqual((await put({ obras_url: 'http://192.168.0.10:8765//' })).status, 200)
  assert.strictEqual(h.db.getSetting('obras_url'), 'http://192.168.0.10:8765')
  assert.strictEqual((await put({ obras_url: 'http://servidor/obras/' })).status, 200)
  assert.strictEqual(h.db.getSetting('obras_url'), 'http://servidor/obras')
  assert.strictEqual((await put({ obras_url: '' })).status, 200)
  assert.strictEqual(h.db.getSetting('obras_url'), '')
})

test('só o owner grava (admin e employee: 403, nada muda)', async () => {
  h.db.setSetting('obras_url', 'http://fixo:8765')
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
  for (const token of [admin, func]) {
    const r = await put({ obras_url: 'http://outro:1', obras_sso_secret: 'e'.repeat(40) }, token)
    assert.strictEqual(r.status, 403)
  }
  assert.strictEqual(h.db.getSetting('obras_url'), 'http://fixo:8765')
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), SEGREDO_SSO)
})

test('ticket usa o endereço normalizado gravado pela tela', async () => {
  await put({ obras_url: 'http://servidor:8765/', obras_sso_secret: SEGREDO_SSO })
  const id = h.createUser('func_cfg_ticket', 'employee')
  h.db.updateAppUser(id, { obras_login: 'func.obras' })
  const token = await h.login('func_cfg_ticket')
  const r = await h.request('POST', '/api/obras/ticket', { token })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.json.url, 'http://servidor:8765/sso')
})
