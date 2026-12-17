// Login único, rodada 2 (SEC-5): obras_login recusa controle C0/C1, \p{Cf},
// \p{Zl}, \p{Zp}, qualquer espaço nas pontas e texto fora de NFC. Nada é
// transformado: o valor é gravado e vai no ticket EXATAMENTE como enviado.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const jwt = require('jsonwebtoken')
const h = require('./helper')

const SEGREDO_SSO = 'segredoDeTesteInventado_0123456789abcdefXYZ'
let admin, alvoId, alvo2Id

before(async () => {
  await h.start()
  h.createUser('adm_uni', 'admin')
  alvoId  = h.createUser('alvo_uni', 'employee')
  alvo2Id = h.createUser('alvo2_uni', 'employee')
  admin = await h.login('adm_uni')
})
after(() => h.stop())

const put = (id, obras_login) => h.request('PUT', `/api/users/${id}`, { token: admin, body: { obras_login } })

test('casos do relatório e outros invisíveis são recusados (400, mensagem em português) e nada muda', async () => {
  h.db.updateAppUser(alvoId, { obras_login: 'original' })
  const ruins = {
    'RLO (U+202E)':              'adm‮in',
    'LRI (U+2066)':              'adm⁦in',
    'largura zero (U+200B)':     'ad​min',
    'ZWJ (U+200D)':              'ad‍min',
    'soft hyphen (U+00AD)':      'ad­min',
    'BOM no meio (U+FEFF)':      'ad﻿min',
    'separador de linha U+2028': 'admin x',
    'separador de parágrafo U+2029': 'admin x',
    'NFD (e + acento)':          'josé',
    'NFD Ç':                     'Conceição',
    'espaço no início':          ' admin',
    'espaço no fim':             'admin ',
    'NBSP no fim':               'admin ',
    'espaço ideográfico no início': '　admin',
    'BOM no início':             '﻿admin',
    'TAB':                       'ad\tmin',
    'C1 (U+0085)':               'ad\u0085min',
    'DEL':                       'ad\u007Fmin',
    'nulo':                      'admin\u0000'
  }
  for (const [nome, v] of Object.entries(ruins)) {
    const r = await put(alvoId, v)
    assert.strictEqual(r.status, 400, `aceitou ${nome}`)
    assert.match(r.json.error, /Esfera Obras/, nome)
  }
  assert.strictEqual(h.db.getAppUser(alvoId).obras_login, 'original')
})

test('mensagem própria para texto fora de NFC', async () => {
  const r = await put(alvoId, 'josé')
  assert.strictEqual(r.status, 400)
  assert.match(r.json.error, /acento/i)
})

test('valores válidos são gravados EXATAMENTE como enviados (sem minúsculas nem normalização)', async () => {
  for (const v of ['ADMIN', 'Admin', 'José', 'Conceição', 'Maria Silva', 'maria.silva@escritorio', 'a'.repeat(64)]) {
    const r = await put(alvoId, v)
    assert.strictEqual(r.status, 200, `${v}: ${r.text}`)
    assert.strictEqual(h.db.getAppUser(alvoId).obras_login, v)
  }
})

test('o ticket leva o obras_login byte a byte como cadastrado', async () => {
  h.db.setSetting('obras_url', 'http://obras.teste.invalid')
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
  const id = h.createUser('func_uni', 'employee')
  assert.strictEqual((await put(id, 'JOSÉ.Conceição')).status, 200)
  const token = await h.login('func_uni')
  const r = await h.request('POST', '/api/obras/ticket', { token })
  assert.strictEqual(r.status, 200)
  const login = jwt.verify(r.json.ticket, SEGREDO_SSO, { algorithms: ['HS256'] }).login
  assert.strictEqual(login, 'JOSÉ.Conceição')
  assert.deepStrictEqual(Buffer.from(login), Buffer.from('JOSÉ.Conceição'))
})

test('não há unicidade: dois usuários podem ter o mesmo obras_login (decisão pendente do dono)', async () => {
  assert.strictEqual((await put(alvoId, 'compartilhado')).status, 200)
  assert.strictEqual((await put(alvo2Id, 'compartilhado')).status, 200)
})

test('POST /api/users aplica a mesma regra', async () => {
  let r = await h.request('POST', '/api/users', { token: admin, body: { name: 'Bidi', username: 'bidi_uni', obras_login: 'adm‮in' } })
  assert.strictEqual(r.status, 400)
  assert.strictEqual(h.db.getAppUserByUsername('bidi_uni'), undefined)
  r = await h.request('POST', '/api/users', { token: admin, body: { name: 'NFD', username: 'nfd_uni', obras_login: 'josé' } })
  assert.strictEqual(r.status, 400)
})
