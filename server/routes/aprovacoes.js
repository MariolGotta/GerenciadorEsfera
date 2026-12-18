const express = require('express')
const { randomUUID } = require('crypto')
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
  db.marcarEnviosIncertos()
  const status = req.query.status
  const estados = ['pendente', 'aprovado', 'enviando', 'incerto', 'enviado', 'rejeitado', 'erro']
  if (status && !estados.includes(status))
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
async function enviarItem(req, res, reenvio) {
  if (!podeAprovar(req)) return res.status(403).json({ error: 'Sem permissão para aprovar.' })
  if (req.body?.confirmo !== true) return res.status(400).json({ error: 'Confirme o envio.' })
  db.marcarEnviosIncertos()
  const row = item(req.params.id)
  if (!row) return res.status(404).json({ error: 'Item não encontrado' })
  const permitidos = reenvio ? ['incerto', 'erro'] : ['pendente']
  if (!permitidos.includes(row.status)) return res.status(409).json({ error: 'Item não pode ser enviado.' })
  const payload = JSON.parse(row.payload)
  const erro = email.validarPayload(payload, true)
  if (erro) return res.status(400).json({ error: erro })
  if (!email.configuracao()) return res.status(400).json({ error: 'Configure o e-mail em Configurações' })
  const messageId = `<${randomUUID()}@esfera.local>`
  const alterado = consulta().prepare(`
    UPDATE fila_aprovacao
    SET status='enviando', message_id=?, envio_iniciado_em=datetime('now','localtime'),
        decidido_por=CASE WHEN ? THEN decidido_por ELSE ? END,
        decidido_em=CASE WHEN ? THEN decidido_em ELSE datetime('now','localtime') END,
        reenviado_por=CASE WHEN ? THEN ? ELSE reenviado_por END,
        reenviado_em=CASE WHEN ? THEN datetime('now','localtime') ELSE reenviado_em END,
        erro=NULL
    WHERE id=? AND status=?
  `).run(messageId, reenvio ? 1 : 0, req.user.userId, reenvio ? 1 : 0,
    reenvio ? 1 : 0, req.user.userId, reenvio ? 1 : 0, row.id, row.status)
  if (!alterado.changes) return res.status(409).json({ error: 'Item já decidido.' })
  try {
    await email.enviar(payload, { messageId, copia: true })
    const salvo = consulta().prepare(`
      UPDATE fila_aprovacao SET status='enviado', enviado_em=datetime('now','localtime')
      WHERE id=? AND status='enviando' AND message_id=?
    `).run(row.id, messageId)
    if (!salvo.changes) return res.status(409).json({ error: 'Confira a situação do envio na fila.' })
    res.json({ sucesso: true })
  } catch (_) {
    consulta().prepare(`
      UPDATE fila_aprovacao SET status='erro', erro='Não foi possível enviar o e-mail.'
      WHERE id=? AND status='enviando' AND message_id=?
    `).run(row.id, messageId)
    res.status(502).json({ error: 'Não foi possível enviar o e-mail.' })
  }
}
router.post('/:id/aprovar', (req, res) => enviarItem(req, res, false))
router.post('/:id/reenviar', (req, res) => enviarItem(req, res, true))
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
