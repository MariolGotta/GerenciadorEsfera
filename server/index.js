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
app.use(express.json({ limit: '256kb' }))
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
    const payload = jwt.verify(token, secret)
    // Usuário tem que existir e estar ativo no banco (não basta o token)
    const user = db.getAppUser(payload.userId)
    if (!user || !user.active) return res.status(401).end()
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

// Download de arquivos — exige login. Links <a href>/window.open não enviam
// cabeçalho, então aceita também ?token= (como o SSE). A rota em si fica em
// routes/documents.js, atrás do authMiddleware.
app.use('/api/docs/download', (req, res, next) => {
  if (!req.headers['authorization'] && typeof req.query.token === 'string') {
    req.headers['authorization'] = `Bearer ${req.query.token}`
  }
  next()
})

// Rotas protegidas (exigem token JWT)
app.use('/api/users',     require('./routes/users'))
app.use('/api/clients',   authMiddleware, require('./routes/clients'))
app.use('/api/settings',  authMiddleware, require('./routes/settings'))
app.use('/api/trello',    authMiddleware, require('./routes/trello'))
app.use('/api/wp',        authMiddleware, require('./routes/wordpress'))
app.use('/api/docs',      authMiddleware, require('./routes/documents'))
app.use('/api/time',      authMiddleware, require('./routes/time'))
app.use('/api/obras',     authMiddleware, require('./routes/obras'))
app.use('/api/cep',       authMiddleware, require('./routes/cep'))
app.use('/api/aprovacoes', authMiddleware, require('./routes/aprovacoes'))
app.use('/api/reunioes', (req, res, next) => {
  if (!req.headers.authorization && typeof req.query.token === 'string') req.headers.authorization = `Bearer ${req.query.token}`
  next()
}, authMiddleware, require('./routes/reunioes'))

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

// ─── Tratador final de erros ─────────────────────────────────────────────────
// Nunca devolve stack trace nem mensagens internas. Erros 4xx do próprio
// Express (ex.: JSON malformado) mantêm o status.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500
  if (status === 500) console.error('[Erro]', err)
  if (res.headersSent) return res.end()
  res.status(status).json({ error: status === 500 ? 'Erro interno.' : 'Requisição inválida.' })
})

module.exports = { app, broadcast }
