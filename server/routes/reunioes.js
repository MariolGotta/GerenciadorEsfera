const express = require('express')
const multer = require('multer')
const fs = require('fs')
const path = require('path')
const db = require('../database')
const router = express.Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1 } })
const sql = () => db.getDb()
const admin = (req) => ['admin', 'owner'].includes(req.user.role)
const item = (id) => sql().prepare('SELECT * FROM reunioes WHERE id=?').get(id)
const dentro = (base, alvo) => {
  const r = path.relative(base, alvo)
  return !!r && !r.startsWith('..') && !path.isAbsolute(r)
}
function pasta(id, criar = false) {
  const base = fs.realpathSync(db.getDocsPath())
  const raiz = path.join(base, 'reunioes')
  if (criar) fs.mkdirSync(raiz, { recursive: true })
  const realRaiz = fs.realpathSync(raiz)
  if (!dentro(base, realRaiz)) throw Error('Pasta inválida')
  const dir = path.join(realRaiz, String(id))
  if (criar) fs.mkdirSync(dir, { recursive: true })
  const realDir = fs.realpathSync(dir)
  if (!dentro(realRaiz, realDir) || path.relative(dir, realDir)) throw Error('Pasta inválida')
  return realDir
}
function arquivo(row, campo) {
  if (!row[campo]) return null
  const dir = pasta(row.id),
    destino = path.resolve(db.getDocsPath(), row[campo])
  if (!dentro(dir, destino)) return null
  const real = fs.realpathSync(destino)
  return dentro(dir, real) && fs.statSync(real).isFile() ? real : null
}
router.post(
  '/',
  (req, res, next) =>
    upload.single('pdf')(req, res, (err) =>
      err ? res.status(400).json({ error: 'PDF inválido ou maior que 30 MB.' }) : next()
    ),
  (req, res) => {
    const { consentimento, titulo, cliente_id } = req.body
    if (consentimento !== true && consentimento !== 'true')
      return res.status(400).json({ error: 'Confirme que os participantes foram avisados.' })
    if (titulo && (typeof titulo !== 'string' || titulo.length > 200))
      return res.status(400).json({ error: 'Título inválido.' })
    if (cliente_id && (!/^\d+$/.test(String(cliente_id)) || !db.getClient(Number(cliente_id))))
      return res.status(400).json({ error: 'Cliente inválido.' })
    if (
      req.file &&
      (req.file.mimetype !== 'application/pdf' || req.file.buffer.subarray(0, 4).toString() !== '%PDF')
    )
      return res.status(400).json({ error: 'PDF inválido.' })
    const result = sql()
      .prepare(
        "INSERT INTO reunioes (cliente_id,titulo,iniciada_por,consentimento_por,consentimento_em) VALUES (?,?,?,?,datetime('now','localtime'))"
      )
      .run(cliente_id ? Number(cliente_id) : null, titulo || '', req.user.userId, req.user.userId)
    const id = Number(result.lastInsertRowid)
    try {
      if (req.file) {
        fs.writeFileSync(path.join(pasta(id, true), 'projeto.pdf'), req.file.buffer, { flag: 'wx' })
        sql()
          .prepare('UPDATE reunioes SET pdf_arquivo=? WHERE id=?')
          .run(path.join('reunioes', String(id), 'projeto.pdf'), id)
      }
      res.status(201).json({ id })
    } catch (_) {
      sql().prepare('DELETE FROM reunioes WHERE id=?').run(id)
      res.status(500).json({ error: 'Não foi possível guardar o PDF.' })
    }
  }
)
router.put('/:id/audio', express.raw({ type: () => true, limit: '20mb' }), (req, res) => {
  const row = item(req.params.id)
  if (!row) return res.status(404).json({ error: 'Reunião não encontrada.' })
  if (row.iniciada_por !== req.user.userId)
    return res.status(403).json({ error: 'Somente quem iniciou pode enviar áudio.' })
  if (row.status !== 'gravando') return res.status(409).json({ error: 'Reunião já finalizada.' })
  const parte = req.query.parte
  if (!/^\d+$/.test(String(parte)) || Number(parte) !== row.proxima_parte)
    return res.status(409).json({ error: 'Parte fora de ordem.', parte_esperada: row.proxima_parte })
  if (!Buffer.isBuffer(req.body) || !req.body.length)
    return res.status(400).json({ error: 'Áudio inválido.' })
  if (
    row.audio_bytes + req.body.length > 2 * 1024 * 1024 * 1024 ||
    sql()
      .prepare(
        "SELECT datetime(iniciada_em,'+4 hours') <= datetime('now','localtime') AS limite FROM reunioes WHERE id=?"
      )
      .get(row.id).limite
  )
    return res.status(400).json({ error: 'Limite de gravação atingido.' })
  const mime = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
  if (
    !['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg'].includes(mime) ||
    (row.audio_mime && row.audio_mime !== mime)
  )
    return res.status(400).json({ error: 'Formato de áudio inválido.' })
  try {
    const dir = pasta(row.id, true),
      alvo = path.join(dir, 'audio')
    if (
      fs.existsSync(alvo) &&
      !arquivo({ ...row, audio_arquivo: path.join('reunioes', String(row.id), 'audio') }, 'audio_arquivo')
    )
      return res.status(400).json({ error: 'Arquivo inválido.' })
    fs.appendFileSync(alvo, req.body)
    sql()
      .prepare(
        "UPDATE reunioes SET audio_arquivo=?, audio_mime=?, audio_bytes=audio_bytes+?, proxima_parte=proxima_parte+1, ultimo_pedaco_em=datetime('now','localtime') WHERE id=?"
      )
      .run(path.join('reunioes', String(row.id), 'audio'), mime, req.body.length, row.id)
    res.json({ proxima_parte: row.proxima_parte + 1 })
  } catch (_) {
    res.status(500).json({ error: 'Não foi possível guardar o áudio.' })
  }
})
router.post('/:id/finalizar', (req, res) => {
  const row = item(req.params.id)
  if (!row) return res.status(404).json({ error: 'Reunião não encontrada.' })
  if (row.iniciada_por !== req.user.userId && !admin(req))
    return res.status(403).json({ error: 'Sem permissão.' })
  sql()
    .prepare(
      "UPDATE reunioes SET status='gravada', finalizada_em=datetime('now','localtime') WHERE id=? AND status='gravando'"
    )
    .run(row.id)
  res.json({ sucesso: true })
})
const selecionar = `SELECT r.*, c.name AS cliente_nome, u.name AS iniciada_nome, a.name AS consentimento_nome, CAST((julianday(COALESCE(r.finalizada_em, datetime('now','localtime'))) - julianday(r.iniciada_em))*86400 AS INTEGER) AS duracao FROM reunioes r LEFT JOIN clients c ON c.id=r.cliente_id LEFT JOIN app_users u ON u.id=r.iniciada_por LEFT JOIN app_users a ON a.id=r.consentimento_por`
router.get('/', (req, res) => {
  sql()
    .prepare(
      "UPDATE reunioes SET status='gravada', finalizada_em=COALESCE(ultimo_pedaco_em,iniciada_em) WHERE status='gravando' AND COALESCE(ultimo_pedaco_em,iniciada_em) <= datetime('now','localtime','-12 hours')"
    )
    .run()
  res.json(sql().prepare(`${selecionar} ORDER BY r.id DESC`).all())
})
router.get('/:id', (req, res) => {
  const row = sql().prepare(`${selecionar} WHERE r.id=?`).get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Reunião não encontrada.' })
  res.json(row)
})
router.get('/:id/audio', (req, res) => {
  if (!admin(req)) return res.status(403).json({ error: 'Acesso restrito a administradores.' })
  const row = item(req.params.id)
  try {
    const alvo = row && arquivo(row, 'audio_arquivo')
    if (!alvo) return res.status(404).json({ error: 'Áudio não encontrado.' })
    res.type(row.audio_mime).sendFile(alvo)
  } catch (_) {
    res.status(404).json({ error: 'Áudio não encontrado.' })
  }
})
router.get('/:id/pdf', (req, res) => {
  const row = item(req.params.id)
  if (!row) return res.status(404).json({ error: 'Reunião não encontrada.' })
  if (!admin(req) && row.iniciada_por !== req.user.userId)
    return res.status(403).json({ error: 'Sem permissão.' })
  try {
    const alvo = arquivo(row, 'pdf_arquivo')
    if (!alvo) return res.status(404).json({ error: 'PDF não encontrado.' })
    res.type('application/pdf').sendFile(alvo)
  } catch (_) {
    res.status(404).json({ error: 'PDF não encontrado.' })
  }
})
router.delete('/:id/audio', (req, res) => {
  if (!admin(req)) return res.status(403).json({ error: 'Acesso restrito a administradores.' })
  const row = item(req.params.id)
  if (!row || !row.audio_arquivo) return res.status(404).json({ error: 'Áudio não encontrado.' })
  if (row.status === 'gravando')
    return res.status(409).json({ error: 'Finalize a reunião antes de excluir.' })
  try {
    const alvo = arquivo(row, 'audio_arquivo')
    if (!alvo) return res.status(404).json({ error: 'Áudio não encontrado.' })
    fs.unlinkSync(alvo)
    sql()
      .prepare(
        "UPDATE reunioes SET audio_arquivo=NULL, audio_excluido_por=?, audio_excluido_em=datetime('now','localtime') WHERE id=?"
      )
      .run(req.user.userId, row.id)
    res.json({ sucesso: true })
  } catch (_) {
    res.status(500).json({ error: 'Não foi possível excluir o áudio.' })
  }
})
module.exports = router
