// Helper de testes: sobe o app com banco SQLite e pasta de documentos
// temporários (em /tmp), sem polling do Trello e sem integrações.
// Cada arquivo de teste roda em um processo separado (node --test),
// então cada arquivo tem o seu próprio banco.
const fs   = require('fs')
const os   = require('os')
const path = require('path')

const ROOT = path.join(__dirname, '../..')

// Segurança: database.js dá prioridade aos arquivos .db-path/.docs-path da
// raiz do projeto. Se existirem (ex.: no servidor), os testes usariam o banco
// REAL. Nesse caso abortamos sem ler o conteúdo deles.
for (const f of ['.db-path', '.docs-path']) {
  if (fs.existsSync(path.join(ROOT, f))) {
    throw new Error(`Arquivo ${f} existe na raiz do projeto: os testes foram abortados para não tocar no banco real.`)
  }
}

const tmpDir  = fs.mkdtempSync(path.join(os.tmpdir(), 'esfera-teste-'))
const docsDir = path.join(tmpDir, 'documentos')
process.env.DB_PATH   = path.join(tmpDir, 'teste.db')
process.env.DOCS_PATH = docsDir

// Bug pré-existente (fora do escopo): em banco NOVO, database.js roda as
// migrações (ALTER TABLE clients ...) antes do CREATE TABLE e o app não sobe.
// Para os testes, pré-criamos as tabelas com o próprio SQL de database.js.
{
  const Database = require('better-sqlite3')
  const src = fs.readFileSync(path.join(__dirname, '../database.js'), 'utf8')
  const blocos = [...src.matchAll(/db\.exec\(`([\s\S]*?)`\)/g)].map(m => m[1])
    .filter(sql => /CREATE TABLE IF NOT EXISTS clients/.test(sql))
  if (blocos.length !== 1) throw new Error('Não achei o SQL de criação das tabelas em database.js')
  const tmpDb = new Database(process.env.DB_PATH)
  tmpDb.exec(blocos[0])
  tmpDb.close()
}

// Silencia logs do app durante os testes
const origLog = console.log
console.log = () => {}
const { app } = require('../index')
console.log = origLog

const db     = require('../database')
const bcrypt = require('bcryptjs')

let server = null
let baseUrl = null

async function start() {
  if (server) return baseUrl
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve) })
  baseUrl = `http://127.0.0.1:${server.address().port}`
  return baseUrl
}

async function stop() {
  if (server) {
    server.closeAllConnections?.()
    await new Promise(resolve => server.close(resolve))
    server = null
  }
  // Fecha o banco ANTES de apagar a pasta (no Windows, arquivo aberto dá EBUSY)
  try { db.getDb().close() } catch (_) {}
  fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

// Senha inventada, usada só nos testes
const SENHA_TESTE = 'senha-de-teste-123'

function createUser(username, role = 'employee', { active = 1, password = SENHA_TESTE } = {}) {
  const id = db.createAppUser({
    name: `Usuário ${username}`,
    username,
    password_hash: bcrypt.hashSync(password, 4),
    role,
    active
  })
  return id
}

async function request(method, url, { token, body, headers = {} } = {}) {
  const h = { ...headers }
  if (token) h['Authorization'] = `Bearer ${token}`
  if (body !== undefined) h['Content-Type'] = 'application/json'
  const res = await fetch(baseUrl + url, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (_) {}
  return { status: res.status, text, json, headers: res.headers }
}

async function login(username, password = SENHA_TESTE) {
  const r = await request('POST', '/api/auth/login', { body: { username, password } })
  if (r.status !== 200) throw new Error(`login falhou para ${username}: ${r.status} ${r.text}`)
  return r.json.token
}

module.exports = { start, stop, db, createUser, request, login, docsDir, tmpDir, SENHA_TESTE }
