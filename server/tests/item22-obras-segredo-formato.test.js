// Login único, rodada 2 (SEC-7): o segredo só é aceito no formato
// ^[A-Za-z0-9_-]{32,256}$ com pelo menos 10 caracteres distintos.
const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert')
const crypto = require('crypto')
const h = require('./helper')

const BOM_SEGREDO = 'segredoDeTesteInventado_0123456789abcdefXYZ' // inventado
let owner, func

before(async () => {
  await h.start()
  delete process.env.OBRAS_SSO_SECRET
  h.createUser('own_fmt', 'owner')
  const id = h.createUser('func_fmt', 'employee')
  h.db.updateAppUser(id, { obras_login: 'func.obras' })
  owner = await h.login('own_fmt')
  func  = await h.login('func_fmt')
  h.db.setSetting('obras_url', 'http://obras.teste.invalid')
})
afterEach(() => { delete process.env.OBRAS_SSO_SECRET })
after(() => h.stop())

const put = obras_sso_secret => h.request('PUT', '/api/settings', { token: owner, body: { obras_sso_secret } })

test('o segredo gerado pelo comando do guia (64 hex) é aceito; base64url e 256 caracteres também', async () => {
  const validos = [
    crypto.randomBytes(32).toString('hex'),
    crypto.randomBytes(32).toString('base64url'),
    'abcdefghij0123456789_-ABCDEFGHIJ',               // 32, mínimo
    ('0123456789abcdef'.repeat(16))                    // 256, máximo
  ]
  for (const v of validos) {
    const r = await put(v)
    assert.strictEqual(r.status, 200, `${v}: ${r.text}`)
    assert.strictEqual(h.db.getSetting('obras_sso_secret'), v)
  }
})

test('fracos ou ambíguos são recusados com mensagem que aponta o guia, e nada muda', async () => {
  h.db.setSetting('obras_sso_secret', BOM_SEGREDO)
  const ruins = {
    '"a" x 32':                'a'.repeat(32),
    'só 9 distintos':          '012345678'.repeat(4),
    'curto (31)':              'abcdefghij0123456789_-ABCDEFGHI',
    'longo (257)':             '0123456789abcdef'.repeat(16) + 'x',
    'entre aspas':             '"' + BOM_SEGREDO + '"',
    'aspas simples':           "'" + BOM_SEGREDO + "'",
    'quebra no meio':          'abcdefghij0123456789\r\nABCDEFGHIJKLMN',
    'espaço no meio':          'abcdefghij0123456789 ABCDEFGHIJKLMN',
    'espaço no fim':           BOM_SEGREDO + ' ',
    'base64 com + / =':        'abcdefghij0123456789+/ABCDEFGHIJ==',
    'acento':                  'abcdefghij0123456789ãABCDEFGHIJKLMN',
    'BOM':                     '﻿' + BOM_SEGREDO
  }
  for (const [nome, v] of Object.entries(ruins)) {
    const r = await put(v)
    assert.strictEqual(r.status, 400, `aceitou ${nome}`)
    assert.match(r.json.error, /comando do guia/, nome)
  }
  assert.strictEqual(h.db.getSetting('obras_sso_secret'), BOM_SEGREDO)
})

test('segredo fraco já gravado no banco (versão antiga) desliga o login único', async () => {
  h.db.setSetting('obras_sso_secret', 'a'.repeat(40))
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: func })).json, { habilitado: false })
  assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token: func })).status, 403)
  h.db.setSetting('obras_sso_secret', BOM_SEGREDO)
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: func })).json, { habilitado: true })
})

test('a mesma regra vale para a variável OBRAS_SSO_SECRET (fraca desliga)', async () => {
  h.db.setSetting('obras_sso_secret', BOM_SEGREDO)
  process.env.OBRAS_SSO_SECRET = '"' + 'b'.repeat(40) + '"'
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: func })).json, { habilitado: false })
  process.env.OBRAS_SSO_SECRET = crypto.randomBytes(32).toString('hex')
  assert.deepStrictEqual((await h.request('GET', '/api/obras/status', { token: func })).json, { habilitado: true })
})
