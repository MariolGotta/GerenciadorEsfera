// Item 10 (SEC-5): download resolve links simbólicos (realpath) e compara com
// path.relative; pasta na raiz da unidade (D:\) não quebra os downloads.
//
// Portabilidade (o servidor real é Windows):
// - O preparo comum NÃO cria links: testes que não dependem deles passam em
//   qualquer sistema.
// - Links de PASTA usam junção no Windows ('junction', não exige privilégio
//   de administrador) e link simbólico comum nos outros sistemas. Ambos
//   exercitam o fs.realpathSync.
// - Links de ARQUIVO são criados só nos testes que precisam deles. Se o
//   sistema negar (EPERM/EACCES, ex.: Windows sem privilégio), esses testes
//   são pulados, não falham.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const fs   = require('fs')
const path = require('path')
const h = require('./helper')
const documentsRouter = require('../routes/documents')

const CONTEUDO_DOC     = 'conteudo-doc-item10'
const CONTEUDO_SEGREDO = 'SEGREDO-FORA-DA-PASTA-ITEM10'
const MSG_SKIP = 'sem permissao para criar link de arquivo neste sistema'
const TIPO_LINK_PASTA = process.platform === 'win32' ? 'junction' : 'dir'
let token

before(async () => {
  await h.start()
  h.createUser('func_links', 'employee')
  token = await h.login('func_links')
  fs.writeFileSync(path.join(h.docsDir, 'Doc_Item10.docx'), CONTEUDO_DOC)
  fs.writeFileSync(path.join(h.tmpDir, 'segredo10.txt'), CONTEUDO_SEGREDO)
})
after(() => h.stop())

const baixar = (nome) => h.request('GET', `/api/docs/download/${encodeURIComponent(nome)}`, { token })

// Cria (uma vez) os links de ARQUIVO. Devolve false se o sistema não permitir.
let linksDeArquivo = null
function criarLinksDeArquivo() {
  if (linksDeArquivo !== null) return linksDeArquivo
  try {
    // apontando para FORA da pasta
    fs.symlinkSync(path.join(h.tmpDir, 'segredo10.txt'), path.join(h.docsDir, 'atalho_fora.docx'), 'file')
    // apontando para DENTRO da pasta
    fs.symlinkSync(path.join(h.docsDir, 'Doc_Item10.docx'), path.join(h.docsDir, 'atalho_dentro.docx'), 'file')
    // quebrado
    fs.symlinkSync(path.join(h.tmpDir, 'nao-existe.txt'), path.join(h.docsDir, 'quebrado.docx'), 'file')
    linksDeArquivo = true
  } catch (err) {
    if (err.code !== 'EPERM' && err.code !== 'EACCES') throw err
    linksDeArquivo = false
  }
  return linksDeArquivo
}

// Cria (uma vez) as junções/links de PASTA.
let linksDePasta = false
function criarLinksDePasta() {
  if (linksDePasta) return
  // dentro da pasta de documentos, apontando para a pasta-pai (FORA)
  fs.symlinkSync(h.tmpDir, path.join(h.docsDir, 'pasta_fora'), TIPO_LINK_PASTA)
  // fora, apontando para a pasta de documentos (para configurar DOCS_PATH por link)
  fs.symlinkSync(h.docsDir, path.join(h.tmpDir, 'docs_link'), TIPO_LINK_PASTA)
  linksDePasta = true
}

// ── Sem links: passam em qualquer sistema ──────────────────────────────────

test('arquivo normal continua baixando', async () => {
  const r = await baixar('Doc_Item10.docx')
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.text, CONTEUDO_DOC)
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

// ── Junção/link de PASTA (Windows: junção, sem privilégio) ──────────────────

test('junção/link de pasta dentro da pasta apontando para fora → 400, sem vazar', async () => {
  criarLinksDePasta()
  // o próprio atalho resolve para fora da pasta: o realpath tem que barrar (400, não 404)
  assert.strictEqual((await baixar('pasta_fora')).status, 400)
  // e não dá para atravessar o atalho
  const r = await h.request('GET', '/api/docs/download/pasta_fora%2Fsegredo10.txt', { token })
  assert.ok([400, 404].includes(r.status))
  assert.ok(!r.text.includes(CONTEUDO_SEGREDO))
})

test('pasta de documentos configurada por junção/link continua funcionando', async () => {
  criarLinksDePasta()
  const antes = process.env.DOCS_PATH
  process.env.DOCS_PATH = path.join(h.tmpDir, 'docs_link')
  try {
    const r = await baixar('Doc_Item10.docx')
    assert.strictEqual(r.status, 200)
    assert.strictEqual(r.text, CONTEUDO_DOC)
    assert.strictEqual((await baixar('pasta_fora')).status, 400)
  } finally {
    process.env.DOCS_PATH = antes
  }
})

// ── Link de ARQUIVO (pulado se o sistema não permitir) ─────────────────────

test('link de arquivo dentro da pasta apontando para fora → 400, sem vazar', async (t) => {
  if (!criarLinksDeArquivo()) return t.skip(MSG_SKIP)
  const r = await baixar('atalho_fora.docx')
  assert.strictEqual(r.status, 400)
  assert.ok(!r.text.includes(CONTEUDO_SEGREDO))
})

test('link de arquivo apontando para dentro da pasta continua baixando', async (t) => {
  if (!criarLinksDeArquivo()) return t.skip(MSG_SKIP)
  const r = await baixar('atalho_dentro.docx')
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.text, CONTEUDO_DOC)
})

test('link de arquivo quebrado → 404', async (t) => {
  if (!criarLinksDeArquivo()) return t.skip(MSG_SKIP)
  assert.strictEqual((await baixar('quebrado.docx')).status, 404)
})

test('link de arquivo para fora também é barrado com a pasta configurada por junção/link', async (t) => {
  if (!criarLinksDeArquivo()) return t.skip(MSG_SKIP)
  criarLinksDePasta()
  const antes = process.env.DOCS_PATH
  process.env.DOCS_PATH = path.join(h.tmpDir, 'docs_link')
  try {
    const r = await baixar('atalho_fora.docx')
    assert.strictEqual(r.status, 400)
    assert.ok(!r.text.includes(CONTEUDO_SEGREDO))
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
