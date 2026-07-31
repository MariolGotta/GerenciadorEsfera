const express = require('express')
const router = express.Router()
const db = require('../database')

function calcHours(start, end) {
  if (!start || !end) return 0
  const toMins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  let s = toMins(start)
  let e = toMins(end)
  if (e <= s) e += 24 * 60 // virada de meia-noite
  return Math.round((e - s) / 60 * 100) / 100
}

// GET /api/time — lista apontamentos
// admin: todos | employee: somente os próprios
// ?clientId=X: todos os do cliente (útil no perfil do cliente)
router.get('/', (req, res) => {
  try {
    const { role, userId } = req.user
    const clientId = req.query.clientId ? Number(req.query.clientId) : null
    const adminView = role === 'admin' || role === 'owner' || clientId != null
    const entries = db.listTimeEntries({ userId, clientId, adminView })
    res.json(entries)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/time/summary — resumo geral (admin)
router.get('/summary', (req, res) => {
  try {
    if (!['admin', 'owner'].includes(req.user.role)) return res.status(403).json({ error: 'Acesso restrito' })
    res.json(db.getTimeSummary())
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/time/client/:clientId — resumo por etapa/colaborador para um cliente
router.get('/client/:clientId', (req, res) => {
  try {
    res.json(db.getClientHoursSummary(Number(req.params.clientId)))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/time — criar apontamento
router.post('/', (req, res) => {
  try {
    const { userId, username } = req.user
    const user = db.getAppUser(userId)
    const { client_id, date, etapa, department, description, start_time, end_time } = req.body
    if (!date || !start_time || !end_time) {
      return res.status(400).json({ error: 'Data, hora início e fim são obrigatórios' })
    }
    const hours = calcHours(start_time, end_time)
    const id = db.createTimeEntry({
      user_id:     userId,
      user_name:   user?.name || username,
      client_id:   client_id || null,
      date,
      etapa:       etapa      || '',
      department:  department || '',
      description: description || '',
      start_time,
      end_time,
      hours
    })
    res.status(201).json({ id, hours })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PUT /api/time/:id — editar apontamento (somente admin)
router.put('/:id', (req, res) => {
  try {
    if (!['admin', 'owner'].includes(req.user.role)) return res.status(403).json({ error: 'Somente administradores podem editar apontamentos' })
    const entry = db.getTimeEntry(Number(req.params.id))
    if (!entry) return res.status(404).json({ error: 'Apontamento não encontrado' })
    const { client_id, date, etapa, department, description, start_time, end_time } = req.body
    const hours = calcHours(start_time, end_time)
    db.updateTimeEntry(Number(req.params.id), {
      client_id: client_id || null,
      date, etapa, department, description, start_time, end_time, hours
    })
    res.json({ success: true, hours })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE /api/time/:id — excluir (próprio ou admin)
router.delete('/:id', (req, res) => {
  try {
    if (!['admin', 'owner'].includes(req.user.role)) return res.status(403).json({ error: 'Somente administradores podem excluir apontamentos' })
    const entry = db.getTimeEntry(Number(req.params.id))
    if (!entry) return res.status(404).json({ error: 'Apontamento não encontrado' })
    db.deleteTimeEntry(Number(req.params.id))
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
