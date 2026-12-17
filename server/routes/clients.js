const express = require('express')
const router = express.Router()
const db = require('../database')
const arqdrive = require('../arqdrive')

// GET /api/clients/birthdays — aniversariantes dos próximos 7 dias
router.get('/birthdays', (req, res) => {
  try {
    res.json(db.getBirthdaysThisWeek())
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/clients
router.get('/', (req, res) => {
  try {
    res.json(db.listClients())
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/clients/:id
router.get('/:id', (req, res) => {
  try {
    const client = db.getClient(Number(req.params.id))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })
    res.json(client)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/clients
router.post('/', async (req, res) => {
  try {
    const id = db.createClient(req.body)
    const client = db.getClient(id)

    try {
      const folder = await arqdrive.createFolder(client.name)
      db.updateClient(id, { arqdrive_folder_id: folder.id })
    } catch (aqErr) {
      console.warn('[ArqDrive] Pasta não criada:', aqErr.message)
    }

    res.status(201).json(client)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PUT /api/clients/:id
router.put('/:id', (req, res) => {
  try {
    const id = Number(req.params.id)
    db.updateClient(id, req.body)
    res.json(db.getClient(id))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE /api/clients/:id — somente admin e owner
router.delete('/:id', (req, res) => {
  if (!['admin', 'owner'].includes(req.user?.role)) {
    return res.status(403).json({ error: 'Somente administradores podem excluir clientes.' })
  }
  try {
    db.deleteClient(Number(req.params.id))
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/clients/:id/sign-contract
router.post('/:id/sign-contract', (req, res) => {
  try {
    const id = Number(req.params.id)
    db.updateClient(id, {
      contract_signed: 1,
      contract_date: new Date().toLocaleDateString('pt-BR')
    })
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/clients/:id/documents
router.get('/:id/documents', (req, res) => {
  try {
    res.json(db.listDocuments(Number(req.params.id)))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
