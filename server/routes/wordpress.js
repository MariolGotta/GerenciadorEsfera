const express = require('express')
const router = express.Router()
const multer = require('multer')
const bcrypt = require('bcryptjs')
const db = require('../database')
const wp = require('../wordpress')
const { listDocuments } = require('../database')
const arqdrive = require('../arqdrive')

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB
})

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#'
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

// GET /api/wp/test — verifica conexão com o WordPress
router.get('/test', async (req, res) => {
  try {
    const result = await wp.testConnection()
    res.json({ success: true, user: result.name || result.slug })
  } catch (err) {
    const msg = err.response?.data?.message || err.message
    const status = err.response?.status
    if (status === 401) return res.status(401).json({ error: 'Credenciais inválidas. Verifique usuário e senha de aplicativo.' })
    if (status === 404) return res.status(404).json({ error: 'URL do WordPress não encontrada. Verifique o endereço do site.' })
    res.status(500).json({ error: msg })
  }
})

// POST /api/wp/create-user/:clientId
router.post('/create-user/:clientId', async (req, res) => {
  try {
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })
    if (!client.contract_signed) return res.status(400).json({ error: 'Contrato não assinado ainda' })
    if (!client.email) return res.status(400).json({ error: 'Cliente sem e-mail cadastrado' })

    const tempPassword = generateTempPassword()
    const { userId, username } = await wp.createUser({
      name: client.name,
      email: client.email,
      password: tempPassword
    })

    const hash = bcrypt.hashSync(tempPassword, 10)
    db.updateClient(client.id, { wp_user_id: userId, wp_username: username, wp_password_hash: hash })

    // Grant ArqDrive folder permission to new WP user
    if (client.arqdrive_folder_id) {
      try { await arqdrive.setPermissions(client.arqdrive_folder_id, [userId]) }
      catch (aqErr) { console.warn('[ArqDrive] Permissão não definida:', aqErr.message) }
    }

    const wpUrl = (db.getSetting('wp_url') || '').replace(/\/$/, '')
    const loginUrl = wpUrl ? `${wpUrl}/wp-login.php` : ''

    res.json({ success: true, username, tempPassword, userId, loginUrl, wpUrl })
  } catch (err) {
    const msg = err.response?.data?.message || err.message
    res.status(500).json({ error: msg })
  }
})

// POST /api/wp/reset-password/:clientId
router.post('/reset-password/:clientId', async (req, res) => {
  try {
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })
    if (!client.wp_user_id) return res.status(400).json({ error: 'Usuário WordPress não criado ainda' })

    const newPassword = generateTempPassword()
    await wp.updateUserPassword(client.wp_user_id, newPassword)

    const hash = bcrypt.hashSync(newPassword, 10)
    db.updateClient(client.id, { wp_password_hash: hash })

    const wpUrl = (db.getSetting('wp_url') || '').replace(/\/$/, '')
    const loginUrl = wpUrl ? `${wpUrl}/wp-login.php` : ''

    res.json({ success: true, newPassword, phone: client.phone, username: client.wp_username, loginUrl, wpUrl })
  } catch (err) {
    const msg = err.response?.data?.message || err.message
    res.status(500).json({ error: msg })
  }
})

// POST /api/wp/upload/:clientId — single or multiple files
router.post('/upload/:clientId', upload.array('files', 50), async (req, res) => {
  try {
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })

    const type = req.body.type || 'upload'
    const results = []

    if (!client.arqdrive_folder_id) {
      return res.status(400).json({ error: 'Cliente sem pasta no ArqDrive. Recadastre o cliente para criar a pasta automaticamente.' })
    }

    for (const file of req.files) {
      await arqdrive.uploadFile(file.buffer, file.originalname, client.arqdrive_folder_id)
      db.insertDocument({
        client_id: client.id,
        type,
        file_name: file.originalname,
        file_path: '',
        wp_url: null
      })
      results.push({ fileName: file.originalname })
    }

    res.json({ success: true, files: results })
  } catch (err) {
    const msg = err.response?.data?.message || err.message
    res.status(500).json({ error: msg })
  }
})

// POST /api/wp/update-page/:clientId — recria a página do cliente
router.post('/update-page/:clientId', async (req, res) => {
  try {
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })

    const allDocs = db.listDocuments(client.id)
    const { pageId, pagePassword, pageUrl } = await wp.createOrUpdateClientPage(client, allDocs)
    db.updateClient(client.id, { wp_page_id: pageId, wp_page_password: pagePassword, wp_page_url: pageUrl })

    res.json({ success: true, pageUrl, pagePassword })
  } catch (err) {
    const msg = err.response?.data?.message || err.message
    res.status(500).json({ error: msg })
  }
})

// GET /api/wp/files/:clientId
router.get('/files/:clientId', async (req, res) => {
  try {
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })

    // Local DB records
    const localDocs = db.listDocuments(client.id).filter(d => d.wp_url)

    res.json(localDocs)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/wp/arqdrive/test
router.get('/arqdrive/test', async (req, res) => {
  try {
    const count = await arqdrive.testConnection()
    res.json({ success: true, folders: count })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/wp/arqdrive/files/:clientId
router.get('/arqdrive/files/:clientId', async (req, res) => {
  try {
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })
    if (!client.arqdrive_folder_id) return res.json([])
    const items = await arqdrive.getItems(client.arqdrive_folder_id)
    res.json(items || [])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
