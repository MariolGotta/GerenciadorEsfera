const jwt = require('jsonwebtoken')
const db  = require('../database')

function authMiddleware(req, res, next) {
  const header = req.headers['authorization'] || ''
  const token  = header.startsWith('Bearer ') ? header.slice(7) : null

  if (!token) return res.status(401).json({ error: 'Não autenticado.' })

  try {
    const secret = db.getSetting('jwt_secret')
    if (!secret) return res.status(401).json({ error: 'Não autenticado.' })
    const payload = jwt.verify(token, secret)
    // Papel e status vêm do banco a cada requisição (não do token), para que
    // rebaixar, desativar ou apagar um usuário valha imediatamente.
    const user = db.getAppUser(payload.userId)
    if (!user || !user.active) return res.status(401).json({ error: 'Usuário inativo ou inexistente. Faça login novamente.' })
    req.user = { userId: user.id, username: user.username, role: user.role }
    next()
  } catch {
    return res.status(401).json({ error: 'Token inválido ou expirado. Faça login novamente.' })
  }
}

module.exports = authMiddleware
