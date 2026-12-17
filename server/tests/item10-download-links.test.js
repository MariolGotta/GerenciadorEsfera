// Item 10 (SEC-5): download resolve links simbólicos (realpath) e compara com
// path.relative; pasta na raiz da unidade (D:\) não quebra os downloads.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const fs   = require('fs')
const path = require('path')
const h = require('./helper')
const documentsRouter = require('../routes/documents')

const CONTEUDO_DOC     = 'conteudo-doc-item10'
const CONTEUDO_SEGREDO = 'SEGREDO-FORA-DA-PASTA-ITEM10'
let token

before(async () => {
  await h.start()
  h.createUser('func_links', 'employee')
  token = await h.login('func_links')
  fs.writeFileSync(path.join(h.docsDir, 'Doc_Item10.docx'), CONTEUDO_DOC)
  fs.writeFileSync(path.join(h.tmpDir, 'segredo10.txt'), CONTEUDO_SEGREDO)
  // link dentro da pasta apontando para FORA
  fs.symlinkSync(path.join(h.tmpDir, 'segredo10.txt'), path.join(h.docsDir, 'atalho_fora.docx'))
  fs.symlinkSync(h.tmpDir, path.join(h.docsDir, 'pasta_fora'))
  // link dentro da pasta apontando para DENTRO
  fs.symlinkSync(path.join(h.docsDir, 'Doc_Item10.docx'), path.join(h.docsDir, 'atalho_dentro.docx'))
  // link quebrado
  fs.symlinkSync(path.join(h.tmpDir, 'nao-existe.txt'), path.join(h.docsDir, 'quebrado.docx'))
})
after(() => h.stop())

const baixar = (nome) => h.request('GET', `/api/docs/download/${encodeURIComponent(nome)}`, { token })

test('link simbólico dentro da pasta apontando para fora → 400, sem vazar', async () => {
  const r = await baixar('atalho_fora.docx')
  assert.strictEqual(r.status, 400)
  assert.ok(!r.text.includes(CONTEUDO_SEGREDO))
})

test('link para pasta de fora não serve arquivos dela', async () => {
  const r = await h.request('GET', '/api/docs/download/pasta_fora%2Fsegredo10.txt', { token })
  assert.ok([400, 404].includes(r.status))
  assert.ok(!r.text.includes(CONTEUDO_SEGREDO))
  assert.ok([400, 404].includes((await baixar('pasta_fora')).status))
})

test('link simbólico apontando para dentro da pasta continua baixando', async () => {
  const r = await baixar('atalho_dentro.docx')
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.text, CONTEUDO_DOC)
})

test('link quebrado → 404', async () => {
  assert.strictEqual((await baixar('quebrado.docx')).status, 404)
})

test('arquivo normal continua baixando', async () => {
  const r = await baixar('Doc_Item10.docx')
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.text, CONTEUDO_DOC)
})

test('pasta de documentos configurada por um link simbólico continua funcionando', async () => {
  const link = path.join(h.tmpDir, 'docs_link')
  fs.symlinkSync(h.docsDir, link)
  const antes = process.env.DOCS_PATH
  process.env.DOCS_PATH = link
  try {
    const r = await baixar('Doc_Item10.docx')
    assert.strictEqual(r.status, 200)
    assert.strictEqual(r.text, CONTEUDO_DOC)
    assert.strictEqual((await baixar('atalho_fora.docx')).status, 400)
  } finally {
    process.env.DOCS_PATH = antes
  }
})

test('pasta de documentos inexistente → 404 sem expor o caminho', async () => {
  const antes = process.env.DOCS_PATH
  process.env.DOCS_PATH = path.join(h.tmpDir, 'nao-existe-pasta')
  try {
    const r = await baixar('Doc_Item10.docx')
    assert.strictEqual(r.status, 404)
    assert.ok(!r.text.includes(h.tmpDir))
  } finally {
    process.env.DOCS_PATH = antes
  }
})

// ── Função de comparação isolada, com path.win32 (servidor é Windows) ───────
const dentro = (base, alvo) => documentsRouter.dentroDaPasta(base, alvo, path.win32)

test('win32: pasta na raiz da unidade (D:\\) aceita arquivos dela', () => {
  assert.strictEqual(dentro('D:\\', 'D:\\Contrato.docx'), true)
  assert.strictEqual(dentro('D:\\', 'D:\\sub\\a.docx'), true)
  assert.strictEqual(dentro('D:\\', 'E:\\a.docx'), false)
  assert.strictEqual(dentro('D:\\', 'D:\\'), false)
})

test('win32: pasta comum', () => {
  assert.strictEqual(dentro('D:\\Esfera\\documentos', 'D:\\Esfera\\documentos\\a.docx'), true)
  assert.strictEqual(dentro('D:\\Esfera\\documentos', 'd:\\esfera\\DOCUMENTOS\\a.docx'), true) // sem diferenciar maiúsculas
  assert.strictEqual(dentro('D:\\Esfera\\documentos', 'D:\\Esfera\\esfera.db'), false)
  assert.strictEqual(dentro('D:\\Esfera\\documentos', 'D:\\Esfera\\documentos2\\a.docx'), false)
  assert.strictEqual(dentro('D:\\Esfera\\documentos', 'D:\\Esfera\\documentos'), false)
  assert.strictEqual(dentro('D:\\Esfera\\documentos', 'C:\\Windows\\win.ini'), false)
})

test('win32: pasta em compartilhamento de rede (UNC)', () => {
  assert.strictEqual(dentro('\\\\servidor\\docs', '\\\\servidor\\docs\\a.docx'), true)
  assert.strictEqual(dentro('\\\\servidor\\docs', '\\\\servidor\\outro\\a.docx'), false)
  assert.strictEqual(dentro('\\\\servidor\\docs', '\\\\outro\\docs\\a.docx'), false)
})

test('posix: mesma lógica', () => {
  assert.strictEqual(documentsRouter.dentroDaPasta('/', '/a.docx', path.posix), true)
  assert.strictEqual(documentsRouter.dentroDaPasta('/srv/docs', '/srv/docs/a.docx', path.posix), true)
  assert.strictEqual(documentsRouter.dentroDaPasta('/srv/docs', '/srv/esfera.db', path.posix), false)
  assert.strictEqual(documentsRouter.dentroDaPasta('/srv/docs', '/srv/docs', path.posix), false)
})
