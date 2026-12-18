const express = require('express')
const db = require('../database')
const email = require('../email')
const router = express.Router()
const podeAprovar = (req) =>
  ['admin', 'owner'].includes(req.user.role) || db.getSetting('aprovacao_quem') === 'todos'
const consulta = () => db.getDb()
function item(id) {
  return consulta().prepare('SELECT * FROM fila_aprovacao WHERE id = ?').get(id)
}
function apresentar(row) {
  return { ...row, payload: JSON.parse(row.payload) }
}
router.get('/permissao', (req, res) => res.json({ pode_aprovar: podeAprovar(req) }))
router.get('/', (req, res) => {
  if (!podeAprovar(req)) return res.status(403).json({ error: 'Sem permissão para ver a fila de aprovação.' })
  const status = req.query.status
  if (status && !['pendente', 'aprovado', 'enviado', 'rejeitado', 'erro'].includes(status))
    return res.status(400).json({ error: 'Status inválido' })
  const sql = `SELECT * FROM fila_aprovacao ${status ? 'WHERE status = ?' : ''} ORDER BY status != 'pendente', id DESC`
  res.json((status ? consulta().prepare(sql).all(status) : consulta().prepare(sql).all()).map(apresentar))
})
router.post('/teste', async (req, res) => {
  if (!['admin', 'owner'].includes(req.user.role))
    return res.status(403).json({ error: 'Acesso restrito a administradores.' })
  const p = {
    para: [req.body.para],
    cc: [],
    assunto: 'Teste de e-mail',
    corpo_texto: 'Esta é uma mensagem de teste do sistema Esfera.',
    anexos: []
  }
  const erro = email.validarPayload(p, true)
  if (erro) return res.status(400).json({ error: erro })
  if (!email.configuracao()) return res.status(400).json({ error: 'Configure o e-mail em Configurações' })
  try {
    await email.enviar(p)
    res.json({ sucesso: true })
  } catch (_) {
    res.status(502).json({ error: 'Não foi possível enviar o e-mail de teste.' })
  }
})
router.get('/:id', (req, res) => {
  if (!podeAprovar(req)) return res.status(403).json({ error: 'Sem permissão para ver a fila de aprovação.' })
  const row = item(req.params.id)
  if (!row) return res.status(404).json({ error: 'Item não encontrado' })
  res.json(apresentar(row))
})
router.post('/', (req, res) => {
  const { titulo, payload, cliente_id, origem } = req.body || {}
  const erro = email.validarPayload(payload)
  if (erro) return res.status(400).json({ error: erro })
  if (
    typeof titulo !== 'string' ||
    !titulo.trim() ||
    titulo.length > 200 ||
    (origem != null && (typeof origem !== 'string' || origem.length > 500)) ||
    (cliente_id != null && (!Number.isInteger(cliente_id) || !db.getClient(cliente_id)))
  )
    return res.status(400).json({ error: 'Dados inválidos' })
  const id = db.enfileirarEmail({ titulo, payload, cliente_id, origem, criado_por: req.user.userId })
  res.status(201).json({ id })
})
router.post('/:id/aprovar', async (req, res) => {
  if (!podeAprovar(req)) return res.status(403).json({ error: 'Sem permissão para aprovar.' })
  if (req.body?.confirmo !== true) return res.status(400).json({ error: 'Confirme o envio.' })
  const row = item(req.params.id)
  if (!row) return res.status(404).json({ error: 'Item não encontrado' })
  if (row.status !== 'pendente') return res.status(409).json({ error: 'Item já decidido.' })
  const payload = JSON.parse(row.payload),
    erro = email.validarPayload(payload, true)
  if (erro) return res.status(400).json({ error: erro })
  if (!email.configuracao()) return res.status(400).json({ error: 'Configure o e-mail em Configurações' })
  const alterado = consulta()
    .prepare(
      "UPDATE fila_aprovacao SET status='aprovado', decidido_por=?, decidido_em=datetime('now','localtime') WHERE id=? AND status='pendente'"
    )
    .run(req.user.userId, row.id)
  if (!alterado.changes) return res.status(409).json({ error: 'Item já decidido.' })
  try {
    await email.enviar(payload)
    consulta()
      .prepare(
        "UPDATE fila_aprovacao SET status='enviado', enviado_em=datetime('now','localtime') WHERE id=?"
      )
      .run(row.id)
    res.json({ sucesso: true })
  } catch (_) {
    consulta()
      .prepare("UPDATE fila_aprovacao SET status='erro', erro='Não foi possível enviar o e-mail.' WHERE id=?")
      .run(row.id)
    res.status(502).json({ error: 'Não foi possível enviar o e-mail.' })
  }
})
router.post('/:id/rejeitar', (req, res) => {
  if (!podeAprovar(req)) return res.status(403).json({ error: 'Sem permissão para rejeitar.' })
  const motivo = req.body?.motivo || ''
  if (typeof motivo !== 'string' || motivo.length > 2000)
    return res.status(400).json({ error: 'Motivo inválido' })
  const row = item(req.params.id)
  if (!row) return res.status(404).json({ error: 'Item não encontrado' })
  const result = consulta()
    .prepare(
      "UPDATE fila_aprovacao SET status='rejeitado', decidido_por=?, decidido_em=datetime('now','localtime'), motivo_rejeicao=? WHERE id=? AND status='pendente'"
    )
    .run(req.user.userId, motivo, row.id)
  if (!result.changes) return res.status(409).json({ error: 'Item já decidido.' })
  res.json({ sucesso: true })
})
module.exports = router
