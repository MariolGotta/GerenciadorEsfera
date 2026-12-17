// Item 1: download de documentos exige login e não sai da pasta de documentos.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const fs   = require('fs')
const path = require('path')
const h = require('./helper')

const CONTEUDO_DOC     = 'conteudo-do-documento-de-teste'
const CONTEUDO_SEGREDO = 'CONTEUDO-FORA-DA-PASTA-NAO-PODE-VAZAR'
let token
let segredoPath

before(async () => {
  await h.start()
  h.createUser('func_download', 'employee')
  token = await h.login('func_download')
  fs.writeFileSync(path.join(h.docsDir, 'Contrato_TESTE.docx'), CONTEUDO_DOC)
  // Arquivo fora da pasta de documentos (na pasta pai, como o esfera.db / .env)
  segredoPath = path.join(h.tmpDir, 'segredo.txt')
  fs.writeFileSync(segredoPath, CONTEUDO_SEGREDO)
})
after(() => h.stop())

test('arquivo válido baixa com login (cabeçalho Authorization)', async () => {
  const r = await h.request('GET', '/api/docs/download/Contrato_TESTE.docx', { token })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.text, CONTEUDO_DOC)
})

test('arquivo válido baixa com login via ?token= (links <a href>)', async () => {
  const r = await h.request('GET', `/api/docs/download/Contrato_TESTE.docx?token=${encodeURIComponent(token)}`)
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.text, CONTEUDO_DOC)
})

test('sem login devolve 401', async () => {
  const r = await h.request('GET', '/api/docs/download/Contrato_TESTE.docx')
  assert.strictEqual(r.status, 401)
  assert.ok(!r.text.includes(CONTEUDO_DOC))
})

test('token inválido via ?token= devolve 401', async () => {
  const r = await h.request('GET', '/api/docs/download/Contrato_TESTE.docx?token=invalido')
  assert.strictEqual(r.status, 401)
})

const ataques = [
  ['..%2F', '..%2Fsegredo.txt'],
  ['..%5C (barra invertida)', '..%5Csegredo.txt'],
  ['..%2F maiúsculo/minúsculo', '..%2fsegredo.txt'],
  ['dupla codificação ..%252F', '..%252Fsegredo.txt'],
  ['dupla codificação ..%255C', '..%255Csegredo.txt'],
  ['%2E%2E%2F', '%2E%2E%2Fsegredo.txt'],
  ['subir dois níveis', '..%2F..%2F' + 'segredo.txt'],
  ['caminho absoluto', null], // preenchido no teste
  ['nome com %00', 'Contrato_TESTE.docx%00.txt'],
  ['nome com %00 e ..', '..%2Fsegredo.txt%00'],
  ['nome só com espaço', '%20'],
]

for (const [nome, alvo] of ataques) {
  test(`não sai da pasta: ${nome}`, async () => {
    const enc = alvo ?? encodeURIComponent(segredoPath)
    const r = await h.request('GET', `/api/docs/download/${enc}`, { token })
    assert.ok(!r.text.includes(CONTEUDO_SEGREDO), 'vazou arquivo de fora da pasta')
    assert.ok(!r.text.includes('SQLite format'), 'vazou o banco')
    assert.ok([400, 404].includes(r.status), `status inesperado ${r.status}`)
  })
}

test('caminho absoluto (com barras normais) é rejeitado com 400', async () => {
  const r = await h.request('GET', `/api/docs/download/${encodeURIComponent(segredoPath)}`, { token })
  assert.strictEqual(r.status, 400)
})

test('..%2F para o banco é rejeitado com 400 mesmo sem o arquivo existir na pasta', async () => {
  const r = await h.request('GET', '/api/docs/download/..%2Fteste.db', { token })
  assert.strictEqual(r.status, 400)
})

// Nome vazio, "." e "..": o próprio fetch normaliza a URL (a requisição nem
// chega na rota de download); conferimos só que nada é baixado.
for (const alvo of ['', '.', '..', '%2E', '%2E%2E']) {
  test(`nome "${alvo}" não baixa nada`, async () => {
    const r = await h.request('GET', `/api/docs/download/${alvo}`, { token })
    assert.ok(!r.text.includes(CONTEUDO_SEGREDO))
    assert.ok(!r.text.includes(CONTEUDO_DOC))
    assert.ok(!r.text.includes('SQLite format'))
  })
}
