const express = require('express')
const router = express.Router()
const path = require('path')
const fs = require('fs')
const db = require('../database')
const { generateContract, generateRequerimento, generateFromTemplate, listTemplates } = require('../docGenerator')

// POST /api/docs/contract/:clientId — regenerate contract
router.post('/contract/:clientId', (req, res) => {
  try {
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })

    const { fileName, filePath } = generateContract(client)
    db.insertDocument({ client_id: client.id, type: 'contract', file_name: fileName, file_path: filePath })
    db.updateClient(client.id, { contract_file_path: filePath })

    res.json({ success: true, fileName, downloadUrl: `/api/docs/download/${encodeURIComponent(fileName)}` })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/docs/requerimento/:clientId
router.post('/requerimento/:clientId', (req, res) => {
  try {
    const { type } = req.body
    if (!type) return res.status(400).json({ error: 'Tipo de requerimento obrigatório (prefeitura | condominio)' })

    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })

    const { fileName, filePath } = generateRequerimento(client, type)
    db.insertDocument({
      client_id: client.id,
      type: `requirement_${type}`,
      file_name: fileName,
      file_path: filePath
    })

    res.json({ success: true, fileName, downloadUrl: `/api/docs/download/${encodeURIComponent(fileName)}` })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/docs/templates
router.get('/templates', (req, res) => {
  try {
    res.json(listTemplates())
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST /api/docs/generate/:clientId
router.post('/generate/:clientId', (req, res) => {
  try {
    const { templateFile, ...extra } = req.body
    if (!templateFile) return res.status(400).json({ error: 'templateFile obrigatório' })
    const client = db.getClient(Number(req.params.clientId))
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' })
    const { fileName, filePath, templateName } = generateFromTemplate(templateFile, client, extra)
    db.insertDocument({ client_id: client.id, type: templateName, file_name: fileName, file_path: filePath })
    res.json({ success: true, fileName, downloadUrl: `/api/docs/download/${encodeURIComponent(fileName)}` })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET /api/docs/download/:filename
router.get('/download/:filename', (req, res) => {
  try {
    const docsPath = path.resolve(db.getDocsPath())
    // O Express já decodifica o parâmetro uma vez; não decodificar de novo
    const fileName = req.params.filename
    // Só nomes simples, dentro da pasta de documentos
    if (!fileName || !fileName.trim() || fileName.includes('\0') ||
        fileName.includes('/') || fileName.includes('\\') || fileName === '.' || fileName === '..') {
      return res.status(400).json({ error: 'Nome de arquivo inválido' })
    }
    const filePath = path.resolve(docsPath, fileName)
    if (!filePath.startsWith(docsPath + path.sep)) {
      return res.status(400).json({ error: 'Nome de arquivo inválido' })
    }

    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return res.status(404).json({ error: 'Arquivo não encontrado' })
    }

    res.download(filePath, fileName)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE /api/docs/:id
router.delete('/:id', (req, res) => {
  try {
    db.deleteDocument(Number(req.params.id))
    res.json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router
