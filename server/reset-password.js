/**
 * Script de emergência — redefine a senha do primeiro administrador.
 *
 * Uso: node server/reset-password.js <usuario> <nova-senha>
 * Exemplo: node server/reset-password.js admin minhaNovaS3nha
 */
const bcrypt = require('bcryptjs')
const crypto = require('crypto')
const path   = require('path')
const fs     = require('fs')

function getDbPath() {
  const f = path.join(__dirname, '../.db-path')
  if (fs.existsSync(f)) { const p = fs.readFileSync(f, 'utf8').trim(); if (p) return p }
  return process.env.DB_PATH || path.join(__dirname, '../esfera.db')
}

const [,, usernameArg, newPasswordArg] = process.argv

if (!usernameArg || !newPasswordArg) {
  console.error('\n  ❌ Uso: node server/reset-password.js <usuario> <nova-senha>')
  console.error('  Exemplo: node server/reset-password.js admin novaSenha123\n')
  process.exit(1)
}
if (newPasswordArg.length < 4) {
  console.error('\n  ❌ A senha deve ter pelo menos 4 caracteres.\n')
  process.exit(1)
}

const dbPath = getDbPath()
if (!fs.existsSync(dbPath)) {
  console.error(`\n  ❌ Banco não encontrado: ${dbPath}\n`)
  process.exit(1)
}

const Database = require('better-sqlite3')
const db = new Database(dbPath)

const user = db.prepare("SELECT * FROM app_users WHERE username = ?").get(usernameArg)
if (!user) {
  console.error(`\n  ❌ Usuário "${usernameArg}" não encontrado.\n`)
  const all = db.prepare("SELECT username, role FROM app_users").all()
  if (all.length) {
    console.error('  Usuários existentes:')
    all.forEach(u => console.error(`    - ${u.username} (${u.role})`))
  }
  console.error('')
  process.exit(1)
}

const hash = bcrypt.hashSync(newPasswordArg, 10)
db.prepare("UPDATE app_users SET password_hash = ? WHERE username = ?").run(hash, usernameArg)

// Rotaciona JWT secret
const newSecret = crypto.randomBytes(64).toString('hex')
db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('jwt_secret', ?)").run(newSecret)
db.prepare("DELETE FROM settings WHERE key = 'totp_secret'").run()

db.close()

console.log(`\n  ✅ Senha do usuário "${usernameArg}" redefinida com sucesso!`)
console.log(`  📍 Banco: ${dbPath}`)
console.log('  🔒 Todas as sessões anteriores foram invalidadas.\n')
