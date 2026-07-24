const express = require('express')
const router = express.Router()
const db = require('../database')
const { fetchAllCards, poll } = require('../trello')

// GET /api/trello/cards
router.get('/cards', async (req, res) => {
  try {
    const data = await fetchAllCards()
    res.json(data)
  } catch (err) {
    const status = err.response?.status
    if (status === 401) {
      return res.status(400).json({ error: 'API Key ou Token inválidos (401). Gere um novo Token vinculado à sua API Key.' })
    }
    if (status === 404) {
      return res.status(400).json({ error: 'Board ID não encontrado (404). Verifique o ID do quadro na URL do Trello.' })
    }
    res.status(400).json({ error: err.message })
  }
})

// GET /api/trello/events
router.get('/events', (req, res) => {
  try {
    const events = db.listTrelloEvents(200)
    res.json(events)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PUT /api/trello/events/:id/act
router.put('/events/:id/act', (req, res) => {
  try {
    db.markEventActed(Number(req.params.id))
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/trello/poll — force immediate poll
router.post('/poll', async (req, res) => {
  try {
    await poll()
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/trello/clients/:id/cards — cards vinculados a um cliente
router.get('/clients/:id/cards', (req, res) => {
  try {
    res.json(db.listProjects(Number(req.params.id)))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/trello/link — vincular card a cliente
router.post('/link', (req, res) => {
  try {
    const { cardId, cardName, listId, listName, clientId } = req.body
    if (!cardId || !clientId) return res.status(400).json({ error: 'cardId e clientId são obrigatórios' })
    db.upsertProject({
      client_id:          Number(clientId),
      trello_card_id:     cardId,
      trello_card_name:   cardName || cardId,
      current_list_id:    listId   || '',
      current_list_name:  listName || ''
    })
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE /api/trello/link/:cardId — desvincular card
router.delete('/link/:cardId', (req, res) => {
  try {
    db.unlinkCard(req.params.cardId)
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
