// Login único, rodada 2 (SEC-3): o segredo vem primeiro da variável de ambiente
// OBRAS_SSO_SECRET (pontas sem espaços/BOM) e só se ela estiver vazia, do banco.
const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert')
const jwt = require('jsonwebtoken')
const h = require('./helper')

// Valores INVENTADOS, só para os testes
const SEGREDO_BANCO = 'segredoDoBancoDeTeste_0123456789abcdefXYZ'
const SEGREDO_ENV   = 'segredoDaVariavelDeTeste-9876543210ABCDEFxyz'

let owner, func
before(async () => {
  await h.start()
  delete process.env.OBRAS_SSO_SECRET
  h.createUser('own_env', 'owner')
  const id = h.createUser('func_env', 'employee')
  h.db.updateAppUser(id, { obras_login: 'func.obras' })
  owner = await h.login('own_env')
  func  = await h.login('func_env')
  h.db.setSetting('obras_url', 'http://obras.teste.invalid:8765')
})
afterEach(() => {
  delete process.env.OBRAS_SSO_SECRET
  h.db.setSetting('obras_sso_secret', SEGREDO_BANCO)
})
after(() => h.stop())

async function assinadoCom() {
  const r = await h.request('POST', '/api/obras/ticket', { token: func })
  if (r.status !== 200) return r.status
  for (const [nome, s] of [['env', SEGREDO_ENV], ['banco', SEGREDO_BANCO]]) {
    try { jwt.verify(r.json.ticket, s, { algorithms: ['HS256'] }); return nome } catch (_) {}
  }
  return 'nenhum'
}

test('sem a variável, usa o segredo do banco', async () => {
  h.db.setSetting('obras_sso_secret', SEGREDO_BANCO)
  assert.strictEqual(await assinadoCom(), 'banco')
})

test('com a variável, ela vale e o banco é ignorado', async () => {
  h.db.setSetting('obras_sso_secret', SEGREDO_BANCO)
  process.env.OBRAS_SSO_SECRET = SEGREDO_ENV
  assert.strictEqual(await assinadoCom(), 'env')
  h.db.setSetting('obras_sso_secret', '') // mesmo sem nada no banco
  assert.strictEqual(await assinadoCom(), 'env')
})

test('espaços, quebra de linha (CRLF) e BOM nas pontas da variável são tirados', async () => {
  for (const v of [`  ${SEGREDO_ENV}  `, `${SEGREDO_ENV}\r\n`, `﻿${SEGREDO_ENV}`, `\t${SEGREDO_ENV}\n`]) {
    process.env.OBRAS_SSO_SECRET = v
    assert.strictEqual(await assinadoCom(), 'env', JSON.stringify(v))
  }
})

test('variável vazia (ou só espaços) volta para o banco', async () => {
  for (const v of ['', '   ', '﻿']) {
    process.env.OBRAS_SSO_SECRET = v
    assert.strictEqual(await assinadoCom(), 'banco', JSON.stringify(v))
  }
})

test('variável preenchida mas inválida desliga (não cai para o banco)', async () => {
  process.env.OBRAS_SSO_SECRET = 'curta-demais'
  assert.strictEqual(await assinadoCom(), 403)
  const r = await h.request('GET', '/api/obras/status', { token: func })
  assert.deepStrictEqual(r.json, { habilitado: false })
})

test('GET /api/settings: com a variável, mostra "definido no servidor" e nunca o valor', async () => {
  h.db.setSetting('obras_sso_secret', '')
  process.env.OBRAS_SSO_SECRET = SEGREDO_ENV
  for (const token of [owner, func]) {
    const r = await h.request('GET', '/api/settings', { token })
    assert.strictEqual(r.status, 200)
    assert.strictEqual(r.json.obras_sso_secret_env_set, true)
    assert.strictEqual(r.json.obras_sso_secret_set, true)
    assert.ok(!r.text.includes(SEGREDO_ENV))
    assert.ok(!('obras_sso_secret' in r.json))
  }
  delete process.env.OBRAS_SSO_SECRET
  const r = await h.request('GET', '/api/settings', { token: owner })
  assert.strictEqual(r.json.obras_sso_secret_env_set, false)
  assert.strictEqual(r.json.obras_sso_secret_set, false)
})

test('com a variável, o PUT não grava segredo no banco (400); vazio e o indicador continuam aceitos', async () => {
  process.env.OBRAS_SSO_SECRET = SEGREDO_ENV
  h.db.setSetting('obras_sso_secret', SEGREDO_BANCO)
  let r = await h.request('PUT', '/api/settings', { token: owner, body: { obras_sso_secret: 'outroSegredoQualquer_0123456789abcdefg', wp_url: 'http://nao.invalid' } })
  assert.strictEqual(r.status, 400)
  assert.match(r.json.error, /definido no servidor/)
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), SEGREDO_BANCO)
  assert.notStrictEqual(h.db.getSetting('wp_url'), 'http://nao.invalid')
  r = await h.request('PUT', '/api/settings', { token: owner, body: { obras_sso_secret: '', obras_sso_secret_env_set: true, obras_sso_secret_set: true, obras_url: 'http://obras.teste.invalid:8765' } })
  assert.strictEqual(r.status, 200, r.text)
  assert.strictEqual(h.db.getSetting('obras_sso_secret_env_set'), null)
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), SEGREDO_BANCO)
})
