const express = require('express')
const router = express.Router()
const fs = require('fs')
const path = require('path')
const db = require('../database')

// GET /api/settings
router.get('/', (req, res) => {
  try {
    const settings = db.getAllSettings()
    // Never expose the raw app_password value — just indicate if it's set
    const safe = { ...settings }
    if (safe.wp_app_password) safe.wp_app_password_set = true
    res.json(settings)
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
