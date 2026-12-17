// Login único, rodada 2 (SEC-6): a claim "nome" é limpa ao montar o ticket:
// controle e separadores de linha viram espaço; no máximo 100 caracteres.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const jwt = require('jsonwebtoken')
const h = require('./helper')

const SEGREDO_SSO = 'segredoDeTesteInventado_0123456789abcdefXYZ'
before(async () => {
  await h.start()
  h.db.setSetting('obras_url', 'http://obras.teste.invalid')
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
})
after(() => h.stop())

let seq = 0
async function nomeNoTicket(nome) {
  const username = `nome_${++seq}`
  const id = h.createUser(username, 'employee')
  h.db.updateAppUser(id, { name: nome, obras_login: 'x.obras' })
  const token = await h.login(username)
  const r = await h.request('POST', '/api/obras/ticket', { token })
  assert.strictEqual(r.status, 200, r.text)
  return jwt.verify(r.json.ticket, SEGREDO_SSO, { algorithms: ['HS256'] }).nome
}

test('quebra de linha, TAB, controle C0/C1 e separadores U+2028/U+2029 viram espaço', async () => {
  assert.strictEqual(await nomeNoTicket('Fulano\n[INFO] login ok user=admin'), 'Fulano [INFO] login ok user=admin')
  assert.strictEqual(await nomeNoTicket('a\r\nb\tc\u0000d\u0085e\u007Ff'), 'a  b c d e f')
  assert.strictEqual(await nomeNoTicket('linha outra fim'), 'linha outra fim')
})

test('nome comum (acentos, espaços) passa intacto', async () => {
  assert.strictEqual(await nomeNoTicket('José da Conceição'), 'José da Conceição')
})

test('no máximo 100 caracteres (sem partir caractere fora do BMP)', async () => {
  assert.strictEqual(await nomeNoTicket('a'.repeat(150)), 'a'.repeat(100))
  const n = await nomeNoTicket('😀'.repeat(150))
  assert.strictEqual(Array.from(n).length, 100)
  assert.strictEqual(n, '😀'.repeat(100))
})

test('o nome cadastrado no Gerenciador não é alterado (só o do ticket)', async () => {
  const id = h.createUser('nome_banco', 'employee')
  h.db.updateAppUser(id, { name: 'Com\nQuebra', obras_login: 'y.obras' })
  const token = await h.login('nome_banco')
  assert.strictEqual((await h.request('POST', '/api/obras/ticket', { token })).status, 200)
  assert.strictEqual(h.db.getAppUser(id).name, 'Com\nQuebra')
})
