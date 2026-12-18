const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const h = require('./helper')
let admin, funcionario, outro, adminId, base, id
before(async () => {
  base = await h.start()
  adminId = h.createUser('admin25', 'admin')
  h.createUser('func25')
  h.createUser('outro25')
  admin = await h.login('admin25')
  funcionario = await h.login('func25')
  outro = await h.login('outro25')
})
after(h.stop)
async function bin(method, url, token, body, extra = {}) {
  return fetch(base + url, { method, headers: { Authorization: `Bearer ${token}`, ...extra }, body })
}
test('criação exige login, consentimento e PDF verdadeiro', async () => {
  assert.equal((await h.request('GET', '/api/reunioes')).status, 401)
  assert.equal((await h.request('POST', '/api/reunioes', { token: funcionario, body: {} })).status, 400)
  const form = new FormData()
  form.set('consentimento', 'true')
  form.set('pdf', new Blob(['falso'], { type: 'application/pdf' }), 'projeto.pdf')
  assert.equal((await bin('POST', '/api/reunioes', funcionario, form)).status, 400)
  const r = await h.request('POST', '/api/reunioes', {
    token: funcionario,
    body: { consentimento: true, titulo: 'Reunião teste' }
  })
  assert.equal(r.status, 201)
  id = r.json.id
})
test('partes em ordem, permissões, Range e exclusão', async () => {
  const url = `/api/reunioes/${id}/audio`
  assert.equal(
    (await bin('PUT', url + '?parte=0', outro, 'abc', { 'Content-Type': 'audio/webm' })).status,
    403
  )
  let r = await bin('PUT', url + '?parte=1', funcionario, 'abc', { 'Content-Type': 'audio/webm' })
  assert.equal(r.status, 409)
  assert.equal((await r.json()).parte_esperada, 0)
  r = await bin('PUT', url + '?parte=0', funcionario, 'abcdef', { 'Content-Type': 'audio/webm' })
  assert.equal(r.status, 200)
  const file = path.join(h.docsDir, 'reunioes', String(id), 'audio')
  assert.equal(fs.existsSync(file), true)
  assert.equal((await bin('GET', url, funcionario)).status, 403)
  assert.equal((await bin('DELETE', url, funcionario)).status, 403)
  r = await bin('GET', url, admin, undefined, { Range: 'bytes=1-3' })
  assert.equal(r.status, 206)
  assert.equal(await r.text(), 'bcd')
  await h.request('POST', `/api/reunioes/${id}/finalizar`, { token: funcionario, body: {} })
  assert.equal((await bin('DELETE', url, admin)).status, 200)
  assert.equal(fs.existsSync(file), false)
  const row = h.db.getDb().prepare('SELECT * FROM reunioes WHERE id=?').get(id)
  assert.equal(row.audio_excluido_por, adminId)
  assert.ok(row.audio_excluido_em)
  assert.equal((await bin('GET', url, admin)).status, 404)
  h.db.updateAppUser(adminId, { role: 'employee' })
  assert.equal((await bin('GET', url, admin)).status, 403)
})
test('PDF verdadeiro, diretório próprio e reunião abandonada', async () => {
  const form = new FormData()
  form.set('consentimento', 'true')
  form.set('pdf', new Blob(['%PDF-1.4\nconteudo inventado'], { type: 'application/pdf' }), 'original.pdf')
  let r = await bin('POST', '/api/reunioes', funcionario, form)
  assert.equal(r.status, 201)
  const novo = (await r.json()).id
  const row = h.db.getDb().prepare('SELECT * FROM reunioes WHERE id=?').get(novo)
  assert.equal(row.pdf_arquivo, path.join('reunioes', String(novo), 'projeto.pdf'))
  assert.equal(fs.readFileSync(path.join(h.docsDir, row.pdf_arquivo), 'utf8').startsWith('%PDF'), true)
  assert.equal((await bin('GET', `/api/reunioes/${novo}/pdf`, outro)).status, 403)
  assert.equal((await bin('GET', `/api/reunioes/${novo}/pdf`, funcionario)).status, 200)
  h.db
    .getDb()
    .prepare("UPDATE reunioes SET iniciada_em=datetime('now','localtime','-13 hours') WHERE id=?")
    .run(novo)
  r = await h.request('GET', '/api/reunioes', { token: funcionario })
  assert.equal(r.status, 200)
  assert.equal(h.db.getDb().prepare('SELECT status FROM reunioes WHERE id=?').get(novo).status, 'gravada')
})
