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

// true se `alvo` está DENTRO de `base` (nunca a própria base). Usa
// path.relative, que funciona com a pasta na raiz da unidade (ex.: D:), compara a
// letra da unidade sem diferenciar maiúsculas no Windows e recusa outra unidade.
function dentroDaPasta(base, alvo, p = path) {
  const rel = p.relative(base, alvo)
  return !!rel && !rel.startsWith('..') && !p.isAbsolute(rel)
}

// GET /api/docs/download/:filename
router.get('/download/:filename', (req, res) => {
  try {
    // O Express já decodifica o parâmetro uma vez; não decodificar de novo
    const fileName = req.params.filename
    // Só nomes simples, dentro da pasta de documentos
    if (!fileName || !fileName.trim() || fileName.includes('\0') ||
        fileName.includes('/') || fileName.includes('\\') || fileName === '.' || fileName === '..') {
      return res.status(400).json({ error: 'Nome de arquivo inválido' })
    }
    const docsPath = path.resolve(db.getDocsPath())
    if (!fs.existsSync(docsPath)) {
      return res.status(404).json({ error: 'Arquivo não encontrado' })
    }
    // Resolve links simbólicos/junções da pasta e do arquivo antes de comparar
    const base = fs.realpathSync(docsPath)
    const filePath = path.resolve(base, fileName)
    if (!dentroDaPasta(base, filePath)) {
      return res.status(400).json({ error: 'Nome de arquivo inválido' })
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Arquivo não encontrado' })
    }
    const real = fs.realpathSync(filePath)
    if (!dentroDaPasta(base, real)) {
      return res.status(400).json({ error: 'Nome de arquivo inválido' })
    }
    if (!fs.statSync(real).isFile()) {
      return res.status(404).json({ error: 'Arquivo não encontrado' })
    }

    res.download(real, fileName)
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

// Exportada para teste da comparação de caminhos (inclusive com path.win32)
router.dentroDaPasta = dentroDaPasta

module.exports = router
