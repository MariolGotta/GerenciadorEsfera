// Item 9 (SEC-4): /login e /recover validam tipos (400 em português) e o
// tratador final de erros não devolve stack trace.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const speakeasy = require('speakeasy')
const h = require('./helper')

let tokenAdmin
const SEGREDO = speakeasy.generateSecret({ length: 20 }).base32 // inventado

before(async () => {
  await h.start()
  h.createUser('admin_tipos', 'admin')
  tokenAdmin = await h.login('admin_tipos')
  h.db.setSetting('totp_secret', SEGREDO)
})
after(() => h.stop())

function semStack(r) {
  assert.ok(!/at .+\(.*\.js:\d+/.test(r.text), 'resposta tem stack trace')
  assert.ok(!r.text.includes('<pre>'), 'resposta tem página de erro do Express')
  assert.ok(!r.text.includes(__dirname.split('/server/')[0]), 'resposta expõe caminho interno')
}

const invalidos = [
  ['array', ['admin_tipos', 'x']],
  ['objeto', { a: 1 }],
  ['número', 12345],
  ['booleano', true],
  ['vazio', ''],
  ['null', null],
]

for (const [nome, valor] of invalidos) {
  test(`/login com username ${nome} → 400 sem stack`, async () => {
    const r = await h.request('POST', '/api/auth/login', { body: { username: valor, password: h.SENHA_TESTE } })
    assert.strictEqual(r.status, 400)
    assert.match(r.json.error, /usuário e senha/i)
    semStack(r)
  })
  test(`/login com password ${nome} → 400 sem stack`, async () => {
    const r = await h.request('POST', '/api/auth/login', { body: { username: 'admin_tipos', password: valor } })
    assert.strictEqual(r.status, 400)
    semStack(r)
  })
  for (const campo of ['username', 'totpCode', 'newPassword']) {
    test(`/recover com ${campo} ${nome} → 400 sem stack`, async () => {
      const body = {
        username: 'admin_tipos',
        totpCode: speakeasy.totp({ secret: SEGREDO, encoding: 'base32' }),
        newPassword: 'nova-senha-teste',
        [campo]: valor
      }
      const r = await h.request('POST', '/api/auth/recover', { body })
      assert.strictEqual(r.status, 400)
      assert.ok(r.json && typeof r.json.error === 'string')
      semStack(r)
    })
  }
}

test('login válido continua funcionando', async () => {
  const r = await h.request('POST', '/api/auth/login', { body: { username: 'admin_tipos', password: h.SENHA_TESTE } })
  assert.strictEqual(r.status, 200)
})

test('erro forçado (exceção não tratada numa rota) responde só "Erro interno."', async () => {
  // currentPassword numérico faz o bcrypt lançar exceção dentro da rota
  const r = await h.request('POST', '/api/auth/change-password', {
    token: tokenAdmin, body: { currentPassword: 123, newPassword: 'abcd' }
  })
  assert.strictEqual(r.status, 500)
  assert.deepStrictEqual(r.json, { error: 'Erro interno.' })
  semStack(r)
})

test('JSON malformado responde 400 sem stack', async () => {
  const res = await fetch(`${await h.start()}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"username": '
  })
  const text = await res.text()
  assert.strictEqual(res.status, 400)
  semStack({ text })
})
