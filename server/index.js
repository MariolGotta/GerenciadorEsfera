require('dotenv').config()
const express = require('express')
const cors = require('cors')
const path = require('path')
const fs = require('fs')

const db = require('./database')
const { startTrelloPoller, stopTrelloPoller } = require('./trello')
const authMiddleware = require('./middleware/auth')

// ─── SSE clients set ─────────────────────────────────────────────────────────
const sseClients = new Set()

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  sseClients.forEach(client => {
    try { client.write(payload) } catch (_) { sseClients.delete(client) }
  })
}

// ─── App setup ───────────────────────────────────────────────────────────────
const app = express()
app.use(cors())
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Serve built React app
const publicDir = path.join(__dirname, '../public')
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir))
}

// ─── SSE endpoint (token via query param pois EventSource não suporta headers)
app.get('/api/events', (req, res) => {
  const jwt = require('jsonwebtoken')
  const token = req.query.token
  if (!token) return res.status(401).end()
  try {
    const secret = db.getSetting('jwt_secret')
    if (!secret) return res.status(401).end()
    jwt.verify(token, secret)
  } catch {
    return res.status(401).end()
  }
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  // Send a keepalive comment every 30s
  const keepAlive = setInterval(() => {
    try { res.write(': keepalive\n\n') } catch (_) {}
  }, 30000)

  sseClients.add(res)
  req.on('close', () => {
    clearInterval(keepAlive)
    sseClients.delete(res)
  })
})

// ─── API Routes ──────────────────────────────────────────────────────────────
// Rotas públicas (sem autenticação)
app.use('/api/auth', require('./routes/auth'))

// Download de arquivos — público (sem JWT para funcionar com <a href> direto)
app.get('/api/docs/download/:filename', (req, res) => {
  try {
    const docsPath = db.getDocsPath()
    const fileName = decodeURIComponent(req.params.filename)
    const filePath = path.join(docsPath, fileName)
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Arquivo não encontrado' })
    res.download(filePath, fileName)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Rotas protegidas (exigem token JWT)
app.use('/api/users',     require('./routes/users'))
app.use('/api/clients',   authMiddleware, require('./routes/clients'))
app.use('/api/settings',  authMiddleware, require('./routes/settings'))
app.use('/api/trello',    authMiddleware, require('./routes/trello'))
app.use('/api/wp',        authMiddleware, require('./routes/wordpress'))
app.use('/api/docs',      authMiddleware, require('./routes/documents'))
app.use('/api/time',      authMiddleware, require('./routes/time'))

// ─── SPA fallback ────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  const indexPath = path.join(publicDir, 'index.html')
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath)
  } else {
    res.status(200).send(`
      <html><body style="font-family:sans-serif;padding:40px;text-align:center">
        <h2>Esfera Arquitetura — Sistema de Gestão</h2>
        <p>Interface não compilada. Execute <code>instalar.bat</code> primeiro.</p>
      </body></html>
    `)
  }
})

// ─── Start ───────────────────────────────────────────────────────────────────
db.initialize()

// Pass broadcast function to trello poller
const trello = require('./trello')
trello.setBroadcast(broadcast)

// Só sobe o servidor e o polling do Trello quando executado diretamente
// (nos testes o app é importado sem iniciar nada disso)
if (require.main === module) {
  startTrelloPoller()

  const PORT = process.env.PORT || 3000
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  Esfera Arquitetura — Sistema de Gestão`)
    console.log(`  ─────────────────────────────────────────`)
    console.log(`  Servidor rodando em http://localhost:${PORT}`)
    console.log(`  Acesso na rede: http://<IP-do-servidor>:${PORT}`)
    console.log(`  ─────────────────────────────────────────\n`)
  })

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n  ERRO: A porta ${PORT} já está em uso.`)
      console.error(`  Feche a janela anterior do servidor e tente novamente.`)
      console.error(`  Ou altere a porta no arquivo .env (PORT=3001)\n`)
    } else {
      console.error('\n  ERRO ao iniciar servidor:', err.message)
    }
    process.exit(1)
  })

  process.on('SIGINT', () => {
    stopTrelloPoller()
    process.exit(0)
  })
}

module.exports = { app, broadcast }
