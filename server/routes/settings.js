const express = require('express')
const router = express.Router()
const fs = require('fs')
const path = require('path')
const db = require('../database')

// Chaves secretas (jwt_secret, trello_token, wp_app_password, totp_secret...):
// o valor nunca sai pela API; só se informa se está configurado (<chave>_set).
const SEGREDO = /(secret|token|password|hash)/i

// GET /api/settings
router.get('/', (req, res) => {
  try {
    const settings = db.getAllSettings()
    const safe = {}
    for (const [key, value] of Object.entries(settings)) {
      if (key === 'jwt_secret' || /hash/i.test(key)) continue // nunca saem, nem como indicador
      if (SEGREDO.test(key)) safe[`${key}_set`] = !!value
      else safe[key] = value
    }
    res.json(safe)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PUT /api/settings — somente owner
router.put('/', (req, res) => {
  if (req.user?.role !== 'owner') return res.status(403).json({ error: 'Acesso restrito ao Owner.' })
  try {
    const data = req.body
    for (const [key, value] of Object.entries(data)) {
      if (SEGREDO.test(key) && key.endsWith('_set')) continue // indicador devolvido pelo GET
      if (SEGREDO.test(key) && value === '') continue          // segredo vazio = manter o atual
      if (value !== undefined && value !== null) {
        db.setSetting(key, value)
      }
    }

    // Handle special DB/Docs path changes
    if (data.db_path) {
      fs.writeFileSync(path.join(__dirname, '../../.db-path'), data.db_path, 'utf8')
    }
    if (data.docs_path) {
      fs.writeFileSync(path.join(__dirname, '../../.docs-path'), data.docs_path, 'utf8')
    }

    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/settings/paths — current db/docs paths
router.get('/paths', (req, res) => {
  res.json({
    db_path:   db.getDbPath(),
    docs_path: db.getDocsPath()
  })
})

module.exports = router
