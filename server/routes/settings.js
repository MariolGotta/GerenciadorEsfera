const express = require('express')
const router = express.Router()
const fs = require('fs')
const path = require('path')
const db = require('../database')
const { segredoDoAmbiente, segredoValido, canonicalizarObrasUrl } = require('../obrasConfig')

// Chaves secretas (jwt_secret, trello_token, wp_app_password, totp_secret...):
// o valor nunca sai pela API; só se informa se está configurado (<chave>_set).
const SEGREDO = /(secret|token|password|hash|^smtp_pass$)/i

// Login único com o Esfera Obras: valida obras_url (normaliza, sem barra no fim)
// e obras_sso_secret antes de gravar qualquer coisa. Devolve a mensagem de erro ou null.
function validarObras(data) {
  if (data.obras_url !== undefined && data.obras_url !== null) {
    const erroUrl = 'Endereço do Esfera Obras inválido: use http:// ou https:// seguido do servidor (ex.: http://servidor:8765), sem espaços, ?, # ou usuário/senha.'
    if (typeof data.obras_url !== 'string') return erroUrl
    if (data.obras_url !== '') { // vazio = desligar
      const url = canonicalizarObrasUrl(data.obras_url)
      if (!url) return erroUrl
      data.obras_url = url
    }
  }
  const s = data.obras_sso_secret
  if (s !== undefined && s !== null && s !== '') {
    if (segredoDoAmbiente()) {
      return 'O segredo do login único está definido no servidor (variável OBRAS_SSO_SECRET) e não pode ser gravado pela tela. Deixe o campo em branco.'
    }
    if (!segredoValido(s)) {
      return 'Segredo do login único inválido: use o texto gerado pelo comando do guia (32 a 256 letras, números, - ou _, sem aspas nem espaços).'
    }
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
  const camposSmtp = [
    'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_pass', 'smtp_from',
    'smtp_copia_para_remetente', 'aprovacao_quem'
  ]
  const adminSmtp = req.user?.role === 'admin' &&
    Object.keys(req.body || {}).every((chave) => camposSmtp.includes(chave))
  if (req.user?.role !== 'owner' && !adminSmtp) {
    return res.status(403).json({ error: 'Acesso restrito ao Owner.' })
  }
  try {
    const data = req.body
    if (data.aprovacao_quem !== undefined && !['todos', 'administradores'].includes(data.aprovacao_quem)) return res.status(400).json({ error: 'Escolha de aprovação inválida.' })
    if (data.smtp_copia_para_remetente !== undefined &&
        !['true', 'false'].includes(data.smtp_copia_para_remetente)) {
      return res.status(400).json({ error: 'Opção de cópia inválida.' })
    }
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
