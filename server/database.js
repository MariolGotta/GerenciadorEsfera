const Database = require('better-sqlite3')
const path = require('path')
const fs = require('fs')

let db = null

function getDbPath() {
  // Priority: settings file > .env > default
  const settingsFile = path.join(__dirname, '../.db-path')
  if (fs.existsSync(settingsFile)) {
    const p = fs.readFileSync(settingsFile, 'utf8').trim()
    if (p) return p
  }
  return process.env.DB_PATH || path.join(__dirname, '../esfera.db')
}

function getDocsPath() {
  const settingsFile = path.join(__dirname, '../.docs-path')
  if (fs.existsSync(settingsFile)) {
    const p = fs.readFileSync(settingsFile, 'utf8').trim()
    if (p) return p
  }
  return process.env.DOCS_PATH || path.join(__dirname, '../documentos')
}

function initialize() {
  const dbPath = getDbPath()
  const dir = path.dirname(dbPath)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  createTables()
  limparObrasSsoLog()
  marcarEnviosIncertos()

  // Ensure docs folder exists
  const docsPath = getDocsPath()
  if (!fs.existsSync(docsPath)) fs.mkdirSync(docsPath, { recursive: true })

  console.log(`[DB] Banco de dados: ${dbPath}`)
  console.log(`[DB] Documentos: ${docsPath}`)
  return db
}

function createTables() {
  // Migração: adiciona colunas novas se não existirem (banco já existente)
  const clientCols = db.prepare("PRAGMA table_info(clients)").all().map(c => c.name)
  if (!clientCols.includes('wp_page_id'))         db.exec("ALTER TABLE clients ADD COLUMN wp_page_id INTEGER")
  if (!clientCols.includes('wp_page_password'))   db.exec("ALTER TABLE clients ADD COLUMN wp_page_password TEXT")
  if (!clientCols.includes('wp_page_url'))        db.exec("ALTER TABLE clients ADD COLUMN wp_page_url TEXT")
  if (!clientCols.includes('arqdrive_folder_id')) db.exec("ALTER TABLE clients ADD COLUMN arqdrive_folder_id INTEGER")
  // Endereço da obra detalhado
  if (!clientCols.includes('rua_obra'))        db.exec("ALTER TABLE clients ADD COLUMN rua_obra TEXT")
  if (!clientCols.includes('num_obra'))        db.exec("ALTER TABLE clients ADD COLUMN num_obra TEXT")
  if (!clientCols.includes('bairro_obra'))     db.exec("ALTER TABLE clients ADD COLUMN bairro_obra TEXT")
  if (!clientCols.includes('cidade_obra'))     db.exec("ALTER TABLE clients ADD COLUMN cidade_obra TEXT")
  if (!clientCols.includes('estado_obra'))     db.exec("ALTER TABLE clients ADD COLUMN estado_obra TEXT")
  if (!clientCols.includes('cep_obra'))        db.exec("ALTER TABLE clients ADD COLUMN cep_obra TEXT")
  if (!clientCols.includes('loteamento_obra')) db.exec("ALTER TABLE clients ADD COLUMN loteamento_obra TEXT")
  // Endereço residencial detalhado
  if (!clientCols.includes('rua'))            db.exec("ALTER TABLE clients ADD COLUMN rua TEXT")
  if (!clientCols.includes('num'))            db.exec("ALTER TABLE clients ADD COLUMN num TEXT")
  if (!clientCols.includes('bairro'))         db.exec("ALTER TABLE clients ADD COLUMN bairro TEXT")
  if (!clientCols.includes('cidade'))         db.exec("ALTER TABLE clients ADD COLUMN cidade TEXT")
  if (!clientCols.includes('estado'))         db.exec("ALTER TABLE clients ADD COLUMN estado TEXT")
  if (!clientCols.includes('cep'))            db.exec("ALTER TABLE clients ADD COLUMN cep TEXT")
  if (!clientCols.includes('loteamento'))     db.exec("ALTER TABLE clients ADD COLUMN loteamento TEXT")
  // Dados do lote/propriedade
  if (!clientCols.includes('lote'))           db.exec("ALTER TABLE clients ADD COLUMN lote TEXT")
  if (!clientCols.includes('quadra'))         db.exec("ALTER TABLE clients ADD COLUMN quadra TEXT")
  if (!clientCols.includes('quarteirao'))     db.exec("ALTER TABLE clients ADD COLUMN quarteirao TEXT")
  if (!clientCols.includes('zona'))           db.exec("ALTER TABLE clients ADD COLUMN zona TEXT")
  // Data de nascimento
  if (!clientCols.includes('birth_date'))     db.exec("ALTER TABLE clients ADD COLUMN birth_date TEXT")
  // Normaliza nomes existentes para maiúscula
  db.exec("UPDATE clients SET name = UPPER(name) WHERE name != UPPER(name)")

  // Migração: projetos
  const projectCols = db.prepare("PRAGMA table_info(projects)").all().map(c => c.name)
  if (!projectCols.includes('placa_obra_done')) db.exec("ALTER TABLE projects ADD COLUMN placa_obra_done INTEGER DEFAULT 0")

  // time_entries
  db.exec(`
    CREATE TABLE IF NOT EXISTS time_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT NOT NULL,
      client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      etapa TEXT,
      description TEXT,
      start_time TEXT,
      end_time TEXT,
      hours REAL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    )
  `)
  const timeEntryCols = db.prepare("PRAGMA table_info(time_entries)").all().map(c => c.name)
  if (!timeEntryCols.includes('department')) db.exec("ALTER TABLE time_entries ADD COLUMN department TEXT")

  db.exec(`
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      rg TEXT,
      cpf_cnpj TEXT,
      email TEXT,
      phone TEXT,
      address TEXT,
      work_address TEXT,
      project_type TEXT,
      notes TEXT,
      contract_signed INTEGER DEFAULT 0,
      contract_date TEXT,
      contract_file_path TEXT,
      wp_user_id INTEGER,
      wp_username TEXT,
      wp_password_hash TEXT,
      wp_page_id INTEGER,
      wp_page_password TEXT,
      wp_page_url TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      trello_card_id TEXT UNIQUE,
      trello_card_name TEXT,
      current_list_id TEXT,
      current_list_name TEXT,
      client_approved INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS trello_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id TEXT,
      card_name TEXT,
      from_list TEXT,
      to_list TEXT,
      timestamp TEXT DEFAULT (datetime('now','localtime')),
      notified INTEGER DEFAULT 0,
      acted_on INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
      type TEXT,
      file_name TEXT,
      file_path TEXT,
      wp_url TEXT,
      uploaded_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS app_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'employee',
      active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );
  `)

  // Migração: login único com o Esfera Obras (depois do CREATE TABLE app_users,
  // para funcionar também em banco novo). Vazio/NULL = sem acesso ao Esfera Obras.
  const appUserCols = db.prepare("PRAGMA table_info(app_users)").all().map(c => c.name)
  if (!appUserCols.includes('obras_login')) db.exec("ALTER TABLE app_users ADD COLUMN obras_login TEXT")

  db.exec(`
    CREATE TABLE IF NOT EXISTS fila_aprovacao (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo TEXT NOT NULL CHECK (tipo = 'email'),
      status TEXT NOT NULL DEFAULT 'pendente'
        CHECK (status IN ('pendente','aprovado','enviando','incerto','enviado','rejeitado','erro')),
      titulo TEXT NOT NULL,
      payload TEXT NOT NULL,
      cliente_id INTEGER REFERENCES clients(id),
      origem TEXT,
      criado_por INTEGER NOT NULL REFERENCES app_users(id),
      criado_em TEXT DEFAULT (datetime('now','localtime')),
      decidido_por INTEGER REFERENCES app_users(id),
      decidido_em TEXT,
      enviado_em TEXT,
      erro TEXT,
      motivo_rejeicao TEXT
    )
  `)

  // SQLite não permite alterar o CHECK diretamente; recria a tabela preservando os registros.
  const definicaoFila = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type='table' AND name='fila_aprovacao'"
  ).get().sql
  if (!definicaoFila.includes("'enviando'")) {
    const novaDefinicao = definicaoFila
      .replace(/CREATE TABLE (?:IF NOT EXISTS )?[\"`\[]?fila_aprovacao[\"`\]]?/i, 'CREATE TABLE fila_aprovacao_nova')
      .replace(
        "'pendente','aprovado','enviado','rejeitado','erro'",
        "'pendente','aprovado','enviando','incerto','enviado','rejeitado','erro'"
      )
    if (novaDefinicao === definicaoFila || !novaDefinicao.includes("'enviando'")) {
      throw new Error('Não foi possível atualizar a fila de aprovação.')
    }
    const objetos = db.prepare(`
      SELECT sql FROM sqlite_master WHERE tbl_name='fila_aprovacao'
      AND sql IS NOT NULL AND type IN ('index','trigger')
    `).all()
    db.transaction(() => {
      db.exec(novaDefinicao)
      db.exec('INSERT INTO fila_aprovacao_nova SELECT * FROM fila_aprovacao')
      db.exec('DROP TABLE fila_aprovacao')
      db.exec('ALTER TABLE fila_aprovacao_nova RENAME TO fila_aprovacao')
      for (const objeto of objetos) db.exec(objeto.sql)
    })()
  }
  const filaCols = db.prepare('PRAGMA table_info(fila_aprovacao)').all().map((c) => c.name)
  if (!filaCols.includes('message_id')) {
    db.exec('ALTER TABLE fila_aprovacao ADD COLUMN message_id TEXT')
  }
  if (!filaCols.includes('envio_iniciado_em')) {
    db.exec('ALTER TABLE fila_aprovacao ADD COLUMN envio_iniciado_em TEXT')
  }
  if (!filaCols.includes('reenviado_por')) {
    db.exec('ALTER TABLE fila_aprovacao ADD COLUMN reenviado_por INTEGER REFERENCES app_users(id)')
  }
  if (!filaCols.includes('reenviado_em')) {
    db.exec('ALTER TABLE fila_aprovacao ADD COLUMN reenviado_em TEXT')
  }
  db.exec(`
    UPDATE fila_aprovacao SET status='incerto',
      erro='Envio interrompido: confira a caixa de enviados da conta de e-mail antes de reenviar.'
    WHERE status='aprovado'
  `)

  db.exec(`
    CREATE TABLE IF NOT EXISTS reunioes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER REFERENCES clients(id),
      titulo TEXT,
      iniciada_por INTEGER NOT NULL REFERENCES app_users(id),
      iniciada_em TEXT DEFAULT (datetime('now','localtime')),
      finalizada_em TEXT,
      consentimento_por INTEGER NOT NULL REFERENCES app_users(id),
      consentimento_em TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'gravando' CHECK (status IN ('gravando','gravada','transcrevendo','transcrita','ata_pronta')),
      audio_arquivo TEXT,
      audio_mime TEXT,
      audio_bytes INTEGER NOT NULL DEFAULT 0,
      pdf_arquivo TEXT,
      transcricao_texto TEXT,
      audio_excluido_por INTEGER REFERENCES app_users(id),
      audio_excluido_em TEXT
    )
  `)

  const reuniaoCols = db.prepare("PRAGMA table_info(reunioes)").all().map(c => c.name)
  if (!reuniaoCols.includes('proxima_parte')) db.exec("ALTER TABLE reunioes ADD COLUMN proxima_parte INTEGER NOT NULL DEFAULT 0")
  if (!reuniaoCols.includes('ultimo_pedaco_em')) db.exec("ALTER TABLE reunioes ADD COLUMN ultimo_pedaco_em TEXT")

  // Registro de cada ticket do login único emitido para o Esfera Obras
  db.exec(`
    CREATE TABLE IF NOT EXISTS obras_sso_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      obras_login TEXT,
      ip TEXT,
      criado_em TEXT DEFAULT (datetime('now','localtime'))
    )
  `)

  // Registro de cada troca de obras_login (quem mudou, de quem, valor antigo e novo)
  db.exec(`
    CREATE TABLE IF NOT EXISTS obras_login_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alvo_id INTEGER,
      por_id INTEGER,
      antes TEXT,
      depois TEXT,
      criado_em TEXT DEFAULT (datetime('now','localtime'))
    )
  `)

  // Migração: se não há usuários mas existe app_password_hash, cria admin
  const adminCount = db.prepare("SELECT COUNT(*) as c FROM app_users WHERE role = 'admin'").get().c
  if (adminCount === 0) {
    const oldHash = db.prepare("SELECT value FROM settings WHERE key = 'app_password_hash'").get()
    if (oldHash && oldHash.value) {
      db.prepare("INSERT INTO app_users (name, username, password_hash, role) VALUES (?, ?, ?, 'admin')")
        .run('Administrador', 'admin', oldHash.value)
      console.log('[DB] Usuário admin migrado do sistema anterior.')
    }
  }
}

// ─── App Users ───────────────────────────────────────────────────────────────

function listAppUsers() {
  return db.prepare("SELECT id, name, username, role, active, obras_login, created_at FROM app_users ORDER BY created_at ASC").all()
}

function getAppUser(id) {
  return db.prepare("SELECT * FROM app_users WHERE id = ?").get(id)
}

function getAppUserByUsername(username) {
  return db.prepare("SELECT * FROM app_users WHERE username = ?").get(username)
}

function countAdminUsers() {
  return db.prepare("SELECT COUNT(*) as c FROM app_users WHERE role = 'admin'").get().c
}

function countAllUsers() {
  return db.prepare("SELECT COUNT(*) as c FROM app_users").get().c
}

function createAppUser(data) {
  const result = db.prepare(`
    INSERT INTO app_users (name, username, password_hash, role, active, obras_login)
    VALUES (@name, @username, @password_hash, @role, @active, @obras_login)
  `).run({
    name:          data.name,
    username:      data.username,
    password_hash: data.password_hash,
    role:          data.role || 'employee',
    active:        data.active !== undefined ? data.active : 1,
    obras_login:   data.obras_login || null
  })
  return result.lastInsertRowid
}

function updateAppUser(id, data) {
  const allowed = ['name', 'username', 'password_hash', 'role', 'active', 'obras_login']
  const fields  = Object.keys(data).filter(k => allowed.includes(k) && data[k] !== undefined)
  if (!fields.length) return
  const set = fields.map(k => `${k} = @${k}`).join(', ')
  db.prepare(`UPDATE app_users SET ${set} WHERE id = @id`).run({ ...data, id })
}

function deleteAppUser(id) {
  db.prepare("DELETE FROM app_users WHERE id = ?").run(id)
}

// ─── Login único (Esfera Obras) ─────────────────────────────────────────────

function insertObrasSsoLog({ user_id, obras_login, ip }) {
  db.prepare("INSERT INTO obras_sso_log (user_id, obras_login, ip) VALUES (?, ?, ?)")
    .run(user_id, obras_login, ip || null)
}

// Apaga registros de tickets com mais de 180 dias (roda na inicialização)
function limparObrasSsoLog(dias = 180) {
  db.prepare("DELETE FROM obras_sso_log WHERE criado_em < datetime('now','localtime', ?)").run(`-${dias} days`)
}

function insertObrasLoginLog({ alvo_id, por_id, antes, depois }) {
  db.prepare("INSERT INTO obras_login_log (alvo_id, por_id, antes, depois) VALUES (?, ?, ?, ?)")
    .run(alvo_id, por_id, antes ?? null, depois ?? null)
}

// ─── Clients ────────────────────────────────────────────────────────────────

function listClients() {
  return db.prepare('SELECT * FROM clients ORDER BY name COLLATE NOCASE ASC').all()
}

function getClient(id) {
  return db.prepare('SELECT * FROM clients WHERE id = ?').get(id)
}

function createClient(data) {
  const stmt = db.prepare(`
    INSERT INTO clients (name, rg, cpf_cnpj, email, phone, address, work_address, project_type, notes)
    VALUES (@name, @rg, @cpf_cnpj, @email, @phone, @address, @work_address, @project_type, @notes)
  `)
  const result = stmt.run({
    name: (data.name || '').toUpperCase(),
    rg: data.rg || '',
    cpf_cnpj: data.cpf_cnpj || '',
    email: data.email || '',
    phone: data.phone || '',
    address: data.address || '',
    work_address: data.work_address || '',
    project_type: data.project_type || '',
    notes: data.notes || ''
  })
  return result.lastInsertRowid
}

function updateClient(id, data) {
  if (data.name) data = { ...data, name: data.name.toUpperCase() }
  const allowed = ['name','rg','cpf_cnpj','email','phone','address','work_address',
    'project_type','notes','contract_signed','contract_date','contract_file_path',
    'wp_user_id','wp_username','wp_password_hash',
    'wp_page_id','wp_page_password','wp_page_url',
    'arqdrive_folder_id',
    'rua_obra','num_obra','bairro_obra','cidade_obra','estado_obra','cep_obra','loteamento_obra',
    'rua','num','bairro','cidade','estado','cep','loteamento',
    'lote','quadra','quarteirao','zona']
  const fields = Object.keys(data).filter(k => allowed.includes(k))
  if (!fields.length) return
  const set = fields.map(k => `${k} = @${k}`).join(', ')
  db.prepare(`UPDATE clients SET ${set} WHERE id = @id`).run({ ...data, id })
}

function deleteClient(id) {
  db.prepare('DELETE FROM clients WHERE id = ?').run(id)
}

// ─── Projects ───────────────────────────────────────────────────────────────

function listProjects(clientId) {
  return db.prepare('SELECT * FROM projects WHERE client_id = ?').all(clientId)
}

function upsertProject(data) {
  db.prepare(`
    INSERT INTO projects (client_id, trello_card_id, trello_card_name, current_list_id, current_list_name)
    VALUES (@client_id, @trello_card_id, @trello_card_name, @current_list_id, @current_list_name)
    ON CONFLICT(trello_card_id) DO UPDATE SET
      current_list_id = @current_list_id,
      current_list_name = @current_list_name
  `).run(data)
}

function updateProjectList(cardId, listId, listName) {
  db.prepare(`
    UPDATE projects SET current_list_id = ?, current_list_name = ? WHERE trello_card_id = ?
  `).run(listId, listName, cardId)
}

function isPlacaObraDone(cardId) {
  const row = db.prepare('SELECT placa_obra_done FROM projects WHERE trello_card_id = ?').get(cardId)
  return row ? !!row.placa_obra_done : false
}

function markPlacaObraDone(cardId) {
  db.prepare('UPDATE projects SET placa_obra_done = 1 WHERE trello_card_id = ?').run(cardId)
}

function unlinkCard(cardId) {
  db.prepare('DELETE FROM projects WHERE trello_card_id = ?').run(cardId)
}

// ─── Trello Events ──────────────────────────────────────────────────────────

function insertTrelloEvent(data) {
  const result = db.prepare(`
    INSERT INTO trello_events (card_id, card_name, from_list, to_list)
    VALUES (@card_id, @card_name, @from_list, @to_list)
  `).run(data)
  return result.lastInsertRowid
}

function listTrelloEvents(limit = 100) {
  return db.prepare(
    'SELECT * FROM trello_events ORDER BY timestamp DESC LIMIT ?'
  ).all(limit)
}

function markEventActed(id) {
  db.prepare('UPDATE trello_events SET acted_on = 1 WHERE id = ?').run(id)
}

// ─── Documents ──────────────────────────────────────────────────────────────

function insertDocument(data) {
  const result = db.prepare(`
    INSERT INTO documents (client_id, project_id, type, file_name, file_path, wp_url)
    VALUES (@client_id, @project_id, @type, @file_name, @file_path, @wp_url)
  `).run({
    client_id: data.client_id,
    project_id: data.project_id || null,
    type: data.type || 'upload',
    file_name: data.file_name || '',
    file_path: data.file_path || '',
    wp_url: data.wp_url || null
  })
  return result.lastInsertRowid
}

function listDocuments(clientId) {
  return db.prepare(
    'SELECT * FROM documents WHERE client_id = ? ORDER BY uploaded_at DESC'
  ).all(clientId)
}

function deleteDocument(id) {
  db.prepare('DELETE FROM documents WHERE id = ?').run(id)
}

// ─── Time Entries ────────────────────────────────────────────────────────────

function listTimeEntries({ userId, clientId, adminView } = {}) {
  const where = []
  const params = []
  if (!adminView && userId != null) { where.push('te.user_id = ?'); params.push(userId) }
  if (clientId != null) { where.push('te.client_id = ?'); params.push(clientId) }
  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const q = `
    SELECT te.*, c.name AS client_name
    FROM time_entries te
    LEFT JOIN clients c ON te.client_id = c.id
    ${whereClause}
    ORDER BY te.date DESC, te.start_time DESC
  `
  const stmt = db.prepare(q)
  return params.length ? stmt.all(...params) : stmt.all()
}

function getTimeEntry(id) {
  return db.prepare('SELECT * FROM time_entries WHERE id = ?').get(id)
}

function createTimeEntry(data) {
  const result = db.prepare(`
    INSERT INTO time_entries (user_id, user_name, client_id, date, etapa, department, description, start_time, end_time, hours)
    VALUES (@user_id, @user_name, @client_id, @date, @etapa, @department, @description, @start_time, @end_time, @hours)
  `).run({
    user_id:     data.user_id     || null,
    user_name:   data.user_name   || '',
    client_id:   data.client_id   || null,
    date:        data.date        || '',
    etapa:       data.etapa       || '',
    department:  data.department  || '',
    description: data.description || '',
    start_time:  data.start_time  || '',
    end_time:    data.end_time    || '',
    hours:       data.hours       || 0
  })
  return result.lastInsertRowid
}

function updateTimeEntry(id, data) {
  const allowed = ['date', 'client_id', 'etapa', 'department', 'description', 'start_time', 'end_time', 'hours']
  const fields = Object.keys(data).filter(k => allowed.includes(k) && data[k] !== undefined)
  if (!fields.length) return
  const set = fields.map(k => `${k} = @${k}`).join(', ')
  db.prepare(`UPDATE time_entries SET ${set} WHERE id = @id`).run({ ...data, id })
}

function deleteTimeEntry(id) {
  db.prepare('DELETE FROM time_entries WHERE id = ?').run(id)
}

function getTimeSummary() {
  const byCollaborator = db.prepare(`
    SELECT user_name, SUM(hours) AS total_hours
    FROM time_entries
    GROUP BY user_id, user_name
    ORDER BY total_hours DESC
  `).all()
  const byProject = db.prepare(`
    SELECT COALESCE(c.name, 'Sem projeto') AS project_name, SUM(te.hours) AS total_hours
    FROM time_entries te
    LEFT JOIN clients c ON te.client_id = c.id
    GROUP BY te.client_id
    ORDER BY total_hours DESC
  `).all()
  const byDepartment = db.prepare(`
    SELECT COALESCE(NULLIF(department, ''), 'Não informado') AS department, SUM(hours) AS total_hours
    FROM time_entries
    GROUP BY department
    ORDER BY total_hours DESC
  `).all()
  const row = db.prepare('SELECT SUM(hours) AS total FROM time_entries').get()
  return { byCollaborator, byProject, byDepartment, total: row?.total || 0 }
}

function getClientHoursSummary(clientId) {
  const byEtapa = db.prepare(`
    SELECT COALESCE(etapa, 'Sem etapa') AS etapa, SUM(hours) AS total_hours
    FROM time_entries WHERE client_id = ?
    GROUP BY etapa ORDER BY total_hours DESC
  `).all(clientId)
  const byUser = db.prepare(`
    SELECT user_name, SUM(hours) AS total_hours
    FROM time_entries WHERE client_id = ?
    GROUP BY user_id, user_name ORDER BY total_hours DESC
  `).all(clientId)
  const row = db.prepare('SELECT SUM(hours) AS total FROM time_entries WHERE client_id = ?').get(clientId)
  return { byEtapa, byUser, total: row?.total || 0 }
}

// ─── Settings ───────────────────────────────────────────────────────────────

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row ? row.value : null
}

function marcarEnviosIncertos() {
  db.prepare(`
    UPDATE fila_aprovacao
    SET status='incerto',
      erro='Envio interrompido: confira a caixa de enviados da conta de e-mail antes de reenviar.'
    WHERE status='enviando' AND envio_iniciado_em <= datetime('now','localtime','-2 minutes')
  `).run()
}

function enfileirarEmail({ titulo, payload, cliente_id, origem, criado_por }) {
  const result = db.prepare(`
    INSERT INTO fila_aprovacao (tipo, titulo, payload, cliente_id, origem, criado_por)
    VALUES ('email', ?, ?, ?, ?, ?)
  `).run(titulo, JSON.stringify(payload), cliente_id || null, origem || null, criado_por)
  return result.lastInsertRowid
}

function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value ?? ''))
}

function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  return Object.fromEntries(rows.map(r => [r.key, r.value]))
}

function getBirthdaysThisWeek() {
  const clients = db.prepare(
    "SELECT id, name, phone, birth_date FROM clients WHERE birth_date IS NOT NULL AND birth_date != ''"
  ).all()

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  return clients
    .map(c => {
      const parts = c.birth_date.split('-').map(Number)
      const month = parts[1], day = parts[2]
      let bd = new Date(today.getFullYear(), month - 1, day)
      if (bd < today) bd = new Date(today.getFullYear() + 1, month - 1, day)
      const daysUntil = Math.round((bd - today) / (1000 * 60 * 60 * 24))
      return { ...c, days_until: daysUntil, birthday_fmt: `${String(day).padStart(2,'0')}/${String(month).padStart(2,'0')}` }
    })
    .filter(c => c.days_until <= 7)
    .sort((a, b) => a.days_until - b.days_until)
}

module.exports = {
  initialize,
  getDbPath,
  getDocsPath,
  getDb: () => db,
  // clients
  listClients, getClient, createClient, updateClient, deleteClient,
  // projects
  listProjects, upsertProject, updateProjectList, unlinkCard,
  // trello
  insertTrelloEvent, listTrelloEvents, markEventActed,
  isPlacaObraDone, markPlacaObraDone,
  // documents
  insertDocument, listDocuments, deleteDocument,
  // settings
  getSetting, setSetting, getAllSettings,
  enfileirarEmail, marcarEnviosIncertos,
  // app users
  listAppUsers, getAppUser, getAppUserByUsername,
  countAdminUsers, countAllUsers,
  createAppUser, updateAppUser, deleteAppUser,
  // login único (Esfera Obras)
  insertObrasSsoLog, insertObrasLoginLog, limparObrasSsoLog,
  // time entries
  listTimeEntries, getTimeEntry, createTimeEntry, updateTimeEntry, deleteTimeEntry,
  getTimeSummary, getClientHoursSummary,
  getBirthdaysThisWeek
}
