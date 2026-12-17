const express = require('express')
const router = express.Router()
const fs = require('fs')
const path = require('path')
const db = require('../database')
const { SEGREDO_MINIMO: SSO_SEGREDO_MINIMO, segredoDoAmbiente } = require('../obrasConfig')

// Chaves secretas (jwt_secret, trello_token, wp_app_password, totp_secret...):
// o valor nunca sai pela API; só se informa se está configurado (<chave>_set).
const SEGREDO = /(secret|token|password|hash)/i

// Login único com o Esfera Obras: valida obras_url (normaliza, sem barra no fim)
// e obras_sso_secret antes de gravar qualquer coisa. Devolve a mensagem de erro ou null.
function validarObras(data) {
  if (data.obras_url !== undefined && data.obras_url !== null) {
    const erroUrl = 'Endereço do Esfera Obras inválido: use http:// ou https:// (ex.: http://servidor:8765).'
    if (typeof data.obras_url !== 'string') return erroUrl
    const url = data.obras_url.trim().replace(/\/+$/, '')
    if (url) {
      let u
      try { u = new URL(url) } catch { return erroUrl }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return erroUrl
      if (!u.hostname || u.username || u.password || u.search || u.hash) return erroUrl
    }
    data.obras_url = url
  }
  const s = data.obras_sso_secret
  if (s !== undefined && s !== null && s !== '') {
    if (segredoDoAmbiente()) {
      return 'O segredo do login único está definido no servidor (variável OBRAS_SSO_SECRET) e não pode ser gravado pela tela. Deixe o campo em branco.'
    }
    if (typeof s !== 'string' || s.length < SSO_SEGREDO_MINIMO) {
      return `Segredo do login único do Esfera Obras deve ter pelo menos ${SSO_SEGREDO_MINIMO} caracteres.`
    }
    if (s.trim() !== s) return 'Segredo do login único do Esfera Obras não pode ter espaços no início ou no fim.'
    if (s === db.getSetting('jwt_secret')) return 'Segredo do login único do Esfera Obras deve ser diferente do segredo interno do sistema.'
  }
  return null
}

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
    // Segredo do login único definido na variável de ambiente do servidor
    const segredoNoServidor = !!segredoDoAmbiente()
    safe.obras_sso_secret_env_set = segredoNoServidor
    safe.obras_sso_secret_set = segredoNoServidor || !!safe.obras_sso_secret_set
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
    const erroObras = validarObras(data)
    if (erroObras) return res.status(400).json({ error: erroObras })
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
