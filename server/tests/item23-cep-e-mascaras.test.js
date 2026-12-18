// Item 23: consulta de CEP (rota /api/cep, ViaCEP trocado por um cliente HTTP falso, sem rede)
// e máscaras de digitação (CEP, telefone, CPF/CNPJ) e ordem alfabética do cliente.
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert')
const path = require('path')
const { pathToFileURL } = require('url')
const h = require('./helper')
const cepRoute = require('../routes/cep')

let token
let chamadas
before(async () => {
  await h.start()
  h.createUser('func_cep', 'employee')
  token = await h.login('func_cep')
})
after(() => h.stop())
beforeEach(() => {
  chamadas = []
  cepRoute._cache.clear()
  cepRoute._http.get = async (url) => { chamadas.push(url); return { data: { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'sp' } } }
})

test('sem login → 401 e nenhuma consulta externa', async () => {
  const r = await h.request('GET', '/api/cep/01001000')
  assert.strictEqual(r.status, 401)
  assert.strictEqual(chamadas.length, 0)
})

test('CEP válido devolve rua, bairro, cidade e estado (maiúsculo) e só o CEP vai ao serviço', async () => {
  const r = await h.request('GET', '/api/cep/01001000', { token })
  assert.strictEqual(r.status, 200)
  assert.deepStrictEqual(r.json, { cep: '01001000', rua: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', estado: 'SP' })
  assert.deepStrictEqual(chamadas, ['https://viacep.com.br/ws/01001000/json/'])
})

test('resultado fica guardado: a segunda consulta não sai de novo', async () => {
  await h.request('GET', '/api/cep/01001000', { token })
  await h.request('GET', '/api/cep/01001000', { token })
  assert.strictEqual(chamadas.length, 1)
})

test('CEP com formato errado → 400, sem consulta externa (nada além de 8 números chega à URL)', async () => {
  for (const ruim of ['123', '0100100', '010010000', 'abcdefgh', '01.001-000', '..%2F..', '0100100a', '01001000%0A']) {
    const r = await h.request('GET', '/api/cep/' + ruim, { token })
    // 400 da rota, ou 404/página inicial quando o caminho nem chega à rota; nunca endereço
    assert.ok(!(r.json && r.json.rua !== undefined), `${ruim} devolveu endereço`)
    if (r.json) assert.strictEqual(r.status, 400, `${ruim} → ${r.status}`)
  }
  assert.strictEqual(chamadas.length, 0)
})

test('CEP inexistente → 404 em português', async () => {
  cepRoute._http.get = async () => ({ data: { erro: true } })
  const r = await h.request('GET', '/api/cep/99999999', { token })
  assert.strictEqual(r.status, 404)
  assert.match(r.json.error, /não encontrado/i)
})

test('serviço fora do ar → 502 em português, sem detalhe técnico', async () => {
  cepRoute._http.get = async () => { throw new Error('ECONNREFUSED 10.0.0.1:443') }
  const r = await h.request('GET', '/api/cep/01001000', { token })
  assert.strictEqual(r.status, 502)
  assert.ok(!/ECONNREFUSED|10\.0\.0\.1/.test(r.text))
})

// ── Máscaras (módulo do frontend, carregado como módulo ES) ──────────────────────────────
let m
before(async () => {
  m = await import(pathToFileURL(path.join(__dirname, '../../client/src/utils/mascaras.js')).href)
})

test('CEP: 00.000-000 enquanto digita, aceita colado e ignora letras', () => {
  assert.strictEqual(m.formatCep('01001000'), '01.001-000')
  assert.strictEqual(m.formatCep('0100'), '01.00')
  assert.strictEqual(m.formatCep('01.001-000'), '01.001-000')
  assert.strictEqual(m.formatCep('01a001b000999'), '01.001-000')
  assert.strictEqual(m.formatCep(''), '')
  assert.strictEqual(m.formatCep(null), '')
})

test('Telefone: (00) 0 0000-0000 com 11 dígitos; (00) 0000-0000 com 10', () => {
  assert.strictEqual(m.formatTelefone('11987654321'), '(11) 9 8765-4321')
  assert.strictEqual(m.formatTelefone('1133334444'), '(11) 3333-4444')
  assert.strictEqual(m.formatTelefone('(11) 9 8765-4321'), '(11) 9 8765-4321')
  assert.strictEqual(m.formatTelefone('1'), '(1')
  assert.strictEqual(m.formatTelefone('119'), '(11) 9')
  assert.strictEqual(m.formatTelefone('11987654321999'), '(11) 9 8765-4321')
  assert.strictEqual(m.formatTelefone(''), '')
})

test('CPF: 000.000.000-00 e, com mais de 11 dígitos, CNPJ 00.000.000/0000-00', () => {
  assert.strictEqual(m.formatCpfCnpj('12345678909'), '123.456.789-09')
  assert.strictEqual(m.formatCpfCnpj('123456'), '123.456')
  assert.strictEqual(m.formatCpfCnpj('123.456.789-09'), '123.456.789-09')
  assert.strictEqual(m.formatCpfCnpj('12345678000195'), '12.345.678/0001-95')
  assert.strictEqual(m.formatCpfCnpj('12.345.678/0001-95'), '12.345.678/0001-95')
  assert.strictEqual(m.formatCpfCnpj(undefined), '')
})

test('ordem alfabética em português: ignora maiúsculas e acentos e não altera a lista original', () => {
  const original = ['Reunião', 'administrativo', 'Álvaro', 'Zé', 'Ana']
  const ordenada = m.emOrdemAlfabetica(original)
  assert.deepStrictEqual(ordenada, ['administrativo', 'Álvaro', 'Ana', 'Reunião', 'Zé'])
  assert.deepStrictEqual(original, ['Reunião', 'administrativo', 'Álvaro', 'Zé', 'Ana'])
  const clientes = [{ name: 'Maria' }, { name: 'ana' }, { name: 'Éder' }]
  assert.deepStrictEqual(m.emOrdemAlfabetica(clientes, c => c.name).map(c => c.name), ['ana', 'Éder', 'Maria'])
})
