// Login único (item 1): coluna app_users.obras_login e tabela obras_sso_log,
// por migração idempotente. Aqui NÃO usamos o helper: montamos um banco "antigo"
// (com o esquema de antes, já com dados) e conferimos que ele migra sem perder nada.
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs   = require('fs')
const os   = require('os')
const path = require('path')
const Database = require('better-sqlite3')

const ROOT = path.join(__dirname, '../..')
for (const f of ['.db-path', '.docs-path']) {
  if (fs.existsSync(path.join(ROOT, f))) {
    throw new Error(`Arquivo ${f} existe na raiz do projeto: os testes foram abortados para não tocar no banco real.`)
  }
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'esfera-teste-banco-'))
process.env.DB_PATH   = path.join(tmpDir, 'antigo.db')
process.env.DOCS_PATH = path.join(tmpDir, 'documentos')

// Banco "antigo": esquema de antes do login único (sem obras_login, sem obras_sso_log)
{
  const antigo = new Database(process.env.DB_PATH)
  antigo.exec(`
    CREATE TABLE clients (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, rg TEXT, cpf_cnpj TEXT,
      email TEXT, phone TEXT, address TEXT, work_address TEXT, project_type TEXT, notes TEXT,
      contract_signed INTEGER DEFAULT 0, contract_date TEXT, contract_file_path TEXT, wp_user_id INTEGER,
      wp_username TEXT, wp_password_hash TEXT, created_at TEXT DEFAULT (datetime('now','localtime')));
    CREATE TABLE projects (id INTEGER PRIMARY KEY AUTOINCREMENT, client_id INTEGER, trello_card_id TEXT UNIQUE,
      trello_card_name TEXT, current_list_id TEXT, current_list_name TEXT, client_approved INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now','localtime')));
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE app_users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role TEXT DEFAULT 'employee', active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now','localtime')));
    INSERT INTO clients (name) VALUES ('CLIENTE ANTIGO');
    INSERT INTO settings (key, value) VALUES ('wp_url', 'http://exemplo.invalid');
    INSERT INTO app_users (name, username, password_hash, role, active) VALUES ('Admin Antigo', 'admin', 'hash-inventado', 'admin', 1);
    INSERT INTO app_users (name, username, password_hash, role, active) VALUES ('Func Antigo', 'func', 'hash-inventado', 'employee', 0);
  `)
  antigo.close()
}

const origLog = console.log
console.log = () => {}
const db = require('../database')
db.initialize()
console.log = origLog

after(() => {
  // Windows não apaga arquivo com conexão aberta (EBUSY): fecha antes de apagar
  try { db.getDb().close() } catch (_) {}
  fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

// database.initialize() abre uma conexão nova a cada chamada sem fechar a anterior.
// Nos testes que rodam a migração de novo, fechamos a atual antes, para não deixar
// conexões esquecidas apontando para antigo.db.
function reinicializar(vezes = 1) {
  const origLogR = console.log
  console.log = () => {}
  try {
    for (let i = 0; i < vezes; i++) {
      db.getDb().close()
      db.initialize()
    }
  } finally { console.log = origLogR }
}

function colunas(tabela) {
  return db.getDb().prepare(`PRAGMA table_info(${tabela})`).all().map(c => c.name)
}

test('banco existente ganha app_users.obras_login (vazio) sem perder dados', () => {
  assert.ok(colunas('app_users').includes('obras_login'))
  const users = db.getDb().prepare('SELECT * FROM app_users ORDER BY id').all()
  assert.strictEqual(users.length, 2)
  assert.deepStrictEqual(users.map(u => [u.name, u.username, u.password_hash, u.role, u.active, u.obras_login]), [
    ['Admin Antigo', 'admin', 'hash-inventado', 'admin', 1, null],
    ['Func Antigo',  'func',  'hash-inventado', 'employee', 0, null]
  ])
  assert.strictEqual(db.getSetting('wp_url'), 'http://exemplo.invalid')
  assert.strictEqual(db.listClients().length, 1)
})

test('tabela obras_sso_log criada com as colunas do contrato', () => {
  assert.deepStrictEqual(colunas('obras_sso_log'), ['id', 'user_id', 'obras_login', 'ip', 'criado_em'])
})

test('migração é idempotente (rodar de novo não falha nem duplica nada)', () => {
  db.getDb().prepare("UPDATE app_users SET obras_login = 'admin.obras' WHERE username = 'admin'").run()
  db.insertObrasSsoLog({ user_id: 1, obras_login: 'admin.obras', ip: '127.0.0.1' })
  reinicializar(2)
  assert.strictEqual(db.getAppUserByUsername('admin').obras_login, 'admin.obras')
  assert.strictEqual(db.listAppUsers().length, 2)
  const log = db.getDb().prepare('SELECT * FROM obras_sso_log').all()
  assert.strictEqual(log.length, 1)
  assert.strictEqual(log[0].obras_login, 'admin.obras')
  assert.match(log[0].criado_em, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
})

test('obras_login pode ser gravado e apagado (NULL) pelas funções do banco', () => {
  const id = db.createAppUser({ name: 'Novo', username: 'novo', password_hash: 'x', role: 'employee', obras_login: 'novo.obras' })
  assert.strictEqual(db.getAppUser(id).obras_login, 'novo.obras')
  assert.strictEqual(db.listAppUsers().find(u => u.id === id).obras_login, 'novo.obras')
  db.updateAppUser(id, { obras_login: null })
  assert.strictEqual(db.getAppUser(id).obras_login, null)
  db.updateAppUser(id, { obras_login: 'outro' })
  assert.strictEqual(db.getAppUser(id).obras_login, 'outro')
  db.updateAppUser(id, { name: 'Novo 2' }) // não mexe no obras_login
  assert.strictEqual(db.getAppUser(id).obras_login, 'outro')
})

test('rodada 2: banco existente ganha obras_login_log (idempotente)', () => {
  assert.deepStrictEqual(colunas('obras_login_log'), ['id', 'alvo_id', 'por_id', 'antes', 'depois', 'criado_em'])
  db.insertObrasLoginLog({ alvo_id: 1, por_id: 2, antes: null, depois: 'x' })
  reinicializar()
  assert.strictEqual(db.getDb().prepare('SELECT COUNT(*) c FROM obras_login_log').get().c, 1)
})

test('rodada 2: na inicialização, linhas de obras_sso_log com mais de 180 dias são apagadas', () => {
  const d = db.getDb()
  d.prepare('DELETE FROM obras_sso_log').run()
  const ins = d.prepare("INSERT INTO obras_sso_log (user_id, obras_login, ip, criado_em) VALUES (?, ?, ?, datetime('now','localtime', ?))")
  ins.run(1, 'velho', '127.0.0.1', '-181 days')
  ins.run(1, 'velho2', '127.0.0.1', '-400 days')
  ins.run(1, 'recente', '127.0.0.1', '-179 days')
  ins.run(1, 'hoje', '127.0.0.1', '-0 days')
  reinicializar()
  const sobra = db.getDb().prepare('SELECT obras_login FROM obras_sso_log ORDER BY id').all().map(r => r.obras_login)
  assert.deepStrictEqual(sobra, ['recente', 'hoje'])
})

// Deve ser o ÚLTIMO teste do arquivo: fecha a conexão atual e confere que não
// sobrou nenhum arquivo do banco temporário aberto (no Windows isso daria EBUSY
// ao apagar). Só onde existe /proc (Linux).
test('nenhuma conexão esquecida com o banco temporário', { skip: !fs.existsSync('/proc/self/fd') && 'sem /proc' }, () => {
  db.getDb().close()
  const abertos = fs.readdirSync('/proc/self/fd')
    .map(fd => { try { return fs.readlinkSync(`/proc/self/fd/${fd}`) } catch (_) { return '' } })
    .filter(alvo => alvo.startsWith(tmpDir))
  assert.deepStrictEqual(abertos, [])
})
