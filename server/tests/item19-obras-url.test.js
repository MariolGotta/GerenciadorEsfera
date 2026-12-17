// Login único, rodada 2 (SEC-4): obras_url gravada na forma canônica
// (origin + pathname, sem barra no fim); exige "://"; recusa ?, #, espaços,
// aspas, <, >, \, TAB/quebra, javascript:, file:, usuário:senha.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const h = require('./helper')

let owner, func
before(async () => {
  await h.start()
  h.createUser('own_url', 'owner')
  const id = h.createUser('func_url', 'employee')
  h.db.updateAppUser(id, { obras_login: 'func.obras' })
  owner = await h.login('own_url')
  func  = await h.login('func_url')
  h.db.setSetting('obras_sso_secret', 'segredoDeTesteInventado_0123456789abcdefXYZ')
})
after(() => h.stop())

const put = obras_url => h.request('PUT', '/api/settings', { token: owner, body: { obras_url } })

test('casos do relatório do auditor e outros perigosos são recusados (400) e nada muda', async () => {
  h.db.setSetting('obras_url', 'http://antes.invalid:8765')
  const ruins = [
    'http:obras.invalid', 'https:obras.invalid', 'http:/obras.invalid', 'http:\\\\obras.invalid',
    'http://x/#', 'http://x/y?', 'http://x?', 'http://x/#/a', 'http://x/?a=1',
    'http://ob\tras.invalid', 'http://obras.invalid\n', 'http://obras.invalid/\r\n', ' http://obras.invalid', 'http://obras.invalid ',
    'http://obras invalid', 'http://obras.invalid/a b',
    'http://obras.invalid/"x', "http://obras.invalid/'x", 'http://obras.invalid/<x>', 'http://obras.invalid\\x',
    'javascript:alert(1)', 'JAVASCRIPT://x', 'file:///c:/x', 'file://servidor/c', 'ftp://obras.invalid',
    'http://usuario:senha@obras.invalid', 'http://usuario@obras.invalid', 'http://', '//obras.invalid', 'obras.invalid:8765',
    123, ['http://x'], { a: 1 }
  ]
  for (const v of ruins) {
    const r = await put(v)
    assert.strictEqual(r.status, 400, `aceitou ${JSON.stringify(v)}`)
    assert.match(r.json.error, /Esfera Obras/)
  }
  assert.strictEqual(h.db.getSetting('obras_url'), 'http://antes.invalid:8765')
})

test('grava a forma canônica (origin + caminho, sem barra no fim)', async () => {
  const casos = [
    ['http://servidor:8765', 'http://servidor:8765'],
    ['http://servidor:8765/', 'http://servidor:8765'],
    ['http://servidor:8765///', 'http://servidor:8765'],
    ['HTTP://SERVIDOR:8765/', 'http://servidor:8765'],
    ['https://obras.escritorio.local:443/', 'https://obras.escritorio.local'],
    ['http://servidor:80/obras/', 'http://servidor/obras'],
    ['http://192.168.0.10:8765/app/obras//', 'http://192.168.0.10:8765/app/obras'],
    ['http://servidor/a/../obras', 'http://servidor/obras']
  ]
  for (const [entrada, esperado] of casos) {
    const r = await put(entrada)
    assert.strictEqual(r.status, 200, `${entrada}: ${r.text}`)
    assert.strictEqual(h.db.getSetting('obras_url'), esperado, entrada)
  }
})

test('vazio desliga', async () => {
  assert.strictEqual((await put('')).status, 200)
  assert.strictEqual(h.db.getSetting('obras_url'), '')
  assert.strictEqual((await h.request('GET', '/api/obras/status', { token: func })).json.habilitado, false)
})

test('valor fora da regra gravado direto no banco (versão antiga) desliga em vez de ser usado', async () => {
  for (const v of ['http:obras.invalid', 'http://x/#', 'http://x/y?', 'http://ob\tras.invalid', 'javascript:alert(1)']) {
    h.db.setSetting('obras_url', v)
    assert.strictEqual((await h.request('GET', '/api/obras/status', { token: func })).json.habilitado, false, v)
    assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token: func })).status, 403, v)
  }
})

test('o ticket usa o endereço canônico', async () => {
  assert.strictEqual((await put('http://servidor:8765/obras/')).status, 200)
  const r = await h.request('POST', '/api/obras/ticket', { token: func })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.json.url, 'http://servidor:8765/obras/sso')
})
