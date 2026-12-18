const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const h = require('./helper')
const email = require('../email')
let admin,
  funcionario,
  userId,
  adminId,
  id,
  enviados = []
before(async () => {
  await h.start()
  adminId = h.createUser('admin24', 'admin')
  userId = h.createUser('func24')
  admin = await h.login('admin24')
  funcionario = await h.login('func24')
  email.setCriarTransporte(() => ({ sendMail: async (mensagem) => enviados.push(mensagem) }))
})
after(h.stop)
const payload = {
  para: ['cliente@example.test'],
  cc: [],
  assunto: 'Assunto',
  corpo_texto: 'Texto de teste',
  anexos: []
}
test('autenticação e validação da fila', async () => {
  assert.equal((await h.request('GET', '/api/aprovacoes')).status, 401)
  assert.equal(
    (
      await h.request('POST', '/api/aprovacoes', {
        token: funcionario,
        body: { titulo: 'Teste', payload: { ...payload, para: ['invalido'] } }
      })
    ).status,
    400
  )
  assert.equal(
    (
      await h.request('POST', '/api/aprovacoes', {
        token: funcionario,
        body: { titulo: 'Teste', payload: { ...payload, anexos: ['../fora'] } }
      })
    ).status,
    400
  )
  const r = await h.request('POST', '/api/aprovacoes', {
    token: funcionario,
    body: { titulo: 'Teste', payload }
  })
  assert.equal(r.status, 201)
  id = r.json.id
  assert.equal(
    (
      await h.request('POST', `/api/aprovacoes/${id}/aprovar`, {
        token: funcionario,
        body: { confirmo: true }
      })
    ).status,
    403
  )
  assert.equal(
    (await h.request('POST', `/api/aprovacoes/${id}/aprovar`, { token: admin, body: {} })).status,
    400
  )
  const semConfig = await h.request('POST', `/api/aprovacoes/${id}/aprovar`, {
    token: admin,
    body: { confirmo: true }
  })
  assert.equal(semConfig.status, 400)
  assert.match(semConfig.json.error, /Configure o e-mail/)
  assert.equal(enviados.length, 0)
})
test('segredo protegido, envio único e papel atualizado', async () => {
  for (const [k, v] of Object.entries({
    smtp_host: 'smtp.example.test',
    smtp_port: '587',
    smtp_secure: 'false',
    smtp_user: 'teste',
    smtp_pass: 'senha-inventada',
    smtp_from: 'esfera@example.test'
  }))
    h.db.setSetting(k, v)
  const settings = await h.request('GET', '/api/settings', { token: admin })
  assert.equal(settings.text.includes('senha-inventada'), false)
  const r = await h.request('POST', `/api/aprovacoes/${id}/aprovar`, {
    token: admin,
    body: { confirmo: true }
  })
  assert.equal(r.status, 200)
  assert.equal(enviados.length, 1)
  assert.equal(enviados[0].from, 'esfera@example.test')
  const row = h.db.getDb().prepare('SELECT * FROM fila_aprovacao WHERE id=?').get(id)
  assert.equal(row.status, 'enviado')
  assert.equal(row.decidido_por, adminId)
  assert.ok(row.enviado_em && row.decidido_em)
  assert.equal(
    (await h.request('POST', `/api/aprovacoes/${id}/aprovar`, { token: admin, body: { confirmo: true } }))
      .status,
    409
  )
  const novo = await h.request('POST', '/api/aprovacoes', {
    token: funcionario,
    body: { titulo: 'Outro', payload }
  })
  h.db.updateAppUser(adminId, { role: 'employee' })
  assert.equal(
    (
      await h.request('POST', `/api/aprovacoes/${novo.json.id}/aprovar`, {
        token: admin,
        body: { confirmo: true }
      })
    ).status,
    403
  )
})
test('lista vazia, escolha de todos e erro SMTP sem revelar senha', async () => {
  h.db.setSetting('aprovacao_quem', 'todos')
  let criado = await h.request('POST', '/api/aprovacoes', {
    token: funcionario,
    body: { titulo: 'Sem destinatário', payload: { ...payload, para: [] } }
  })
  let r = await h.request('POST', `/api/aprovacoes/${criado.json.id}/aprovar`, {
    token: funcionario,
    body: { confirmo: true }
  })
  assert.equal(r.status, 400)
  assert.equal(r.json.error, 'Faltam os e-mails dos participantes')
  criado = await h.request('POST', '/api/aprovacoes', {
    token: funcionario,
    body: { titulo: 'Erro', payload }
  })
  email.setCriarTransporte(() => ({
    sendMail: async () => {
      throw new Error('senha-inventada')
    }
  }))
  r = await h.request('POST', `/api/aprovacoes/${criado.json.id}/aprovar`, {
    token: funcionario,
    body: { confirmo: true }
  })
  assert.equal(r.status, 502)
  assert.equal(r.text.includes('senha-inventada'), false)
  const row = h.db.getDb().prepare('SELECT * FROM fila_aprovacao WHERE id=?').get(criado.json.id)
  assert.equal(row.status, 'erro')
  assert.equal(row.erro.includes('senha-inventada'), false)
})

test('funcionário comum não lê a fila nem um item (só quem pode aprovar)', async () => {
  h.db.setSetting('aprovacao_quem', 'administradores')
  h.createUser('admin24b', 'admin')
  const adminNovo = await h.login('admin24b')
  assert.equal((await h.request('GET', '/api/aprovacoes', { token: funcionario })).status, 403)
  assert.equal((await h.request('GET', `/api/aprovacoes/${id}`, { token: funcionario })).status, 403)
  assert.equal((await h.request('GET', '/api/aprovacoes', { token: adminNovo })).status, 200)
  assert.equal((await h.request('GET', `/api/aprovacoes/${id}`, { token: adminNovo })).status, 200)
  h.db.setSetting('aprovacao_quem', 'todos')
  assert.equal((await h.request('GET', '/api/aprovacoes', { token: funcionario })).status, 200)
})
