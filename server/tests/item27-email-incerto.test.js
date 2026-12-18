const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const h = require('./helper')
const email = require('../email')
let admin
let funcionario
let adminId

before(async () => {
  await h.start()
  adminId = h.createUser('admin27', 'admin')
  h.createUser('func27')
  admin = await h.login('admin27')
  funcionario = await h.login('func27')
  const configuracoes = {
    smtp_host: 'smtp.example.test',
    smtp_port: '587',
    smtp_secure: 'false',
    smtp_user: 'usuario-inventado',
    smtp_pass: 'senha-inventada',
    smtp_from: 'remetente@example.test'
  }
  for (const [chave, valor] of Object.entries(configuracoes)) h.db.setSetting(chave, valor)
})
after(h.stop)

test('envio interrompido fica incerto e só é reenviado com confirmação', async () => {
  const payload = {
    para: ['cliente@example.test'],
    cc: [],
    assunto: 'Teste',
    corpo_texto: 'Mensagem inventada',
    anexos: []
  }
  const criado = await h.request('POST', '/api/aprovacoes', {
    token: funcionario,
    body: { titulo: 'Teste', payload }
  })
  const id = criado.json.id
  let liberar
  let avisar
  let mensagem
  const iniciado = new Promise((resolve) => {
    avisar = resolve
  })
  const bloqueado = new Promise((resolve) => {
    liberar = resolve
  })
  let chamadas = 0
  email.setCriarTransporte(() => ({
    async sendMail(dados) {
      chamadas++
      mensagem = dados
      const row = h.db.getDb().prepare('SELECT * FROM fila_aprovacao WHERE id=?').get(id)
      assert.equal(row.status, 'enviando')
      assert.equal(row.message_id, dados.messageId)
      if (chamadas === 1) {
        avisar()
        await bloqueado
      }
    }
  }))
  const primeira = h.request('POST', `/api/aprovacoes/${id}/aprovar`, {
    token: admin,
    body: { confirmo: true }
  })
  await iniciado
  assert.equal(mensagem.bcc, 'remetente@example.test')
  assert.match(mensagem.messageId, /^<.+@esfera\.local>$/)
  h.db.getDb().prepare(`
    UPDATE fila_aprovacao SET envio_iniciado_em=datetime('now','localtime','-3 minutes') WHERE id=?
  `).run(id)
  const lista = await h.request('GET', '/api/aprovacoes?status=incerto', { token: admin })
  assert.equal(lista.json[0].id, id)
  assert.match(lista.json[0].erro, /confira a caixa de enviados/)
  assert.equal(chamadas, 1)
  assert.equal((await h.request('POST', `/api/aprovacoes/${id}/reenviar`, {
    token: funcionario, body: { confirmo: true }
  })).status, 403)
  assert.equal((await h.request('POST', `/api/aprovacoes/${id}/reenviar`, {
    token: admin, body: {}
  })).status, 400)
  const reenviado = await h.request('POST', `/api/aprovacoes/${id}/reenviar`, {
    token: admin, body: { confirmo: true }
  })
  assert.equal(reenviado.status, 200)
  const row = h.db.getDb().prepare('SELECT * FROM fila_aprovacao WHERE id=?').get(id)
  assert.equal(row.status, 'enviado')
  assert.equal(row.reenviado_por, adminId)
  assert.ok(row.reenviado_em)
  assert.equal(chamadas, 2)
  liberar()
  assert.equal((await primeira).status, 409)
})

test('cópia pode ser desligada e não acompanha e-mail de teste', async () => {
  const mensagens = []
  email.setCriarTransporte(() => ({
    async sendMail(dados) {
      mensagens.push(dados)
    }
  }))
  h.db.setSetting('smtp_copia_para_remetente', 'false')
  const payload = {
    para: ['cliente@example.test'],
    cc: [],
    assunto: 'Teste sem cópia',
    corpo_texto: 'Mensagem inventada',
    anexos: []
  }
  const criado = await h.request('POST', '/api/aprovacoes', {
    token: funcionario,
    body: { titulo: 'Outro teste', payload }
  })
  const enviado = await h.request('POST', `/api/aprovacoes/${criado.json.id}/aprovar`, {
    token: admin,
    body: { confirmo: true }
  })
  assert.equal(enviado.status, 200)
  assert.equal(mensagens[0].bcc, undefined)
  h.db.setSetting('smtp_copia_para_remetente', 'true')
  const teste = await h.request('POST', '/api/aprovacoes/teste', {
    token: admin,
    body: { para: 'teste@example.test' }
  })
  assert.equal(teste.status, 200)
  assert.equal(mensagens[1].bcc, undefined)
})

test('migração preserva itens e marca aprovação antiga como incerta', () => {
  const banco = h.db.getDb()
  banco.exec(`
    CREATE TABLE fila_antiga (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo TEXT NOT NULL CHECK (tipo = 'email'),
      status TEXT NOT NULL DEFAULT 'pendente'
        CHECK (status IN ('pendente','aprovado','enviado','rejeitado','erro')),
      titulo TEXT NOT NULL,
      payload TEXT NOT NULL,
      cliente_id INTEGER REFERENCES clients(id),
      origem TEXT,
      criado_por INTEGER NOT NULL REFERENCES app_users(id),
      criado_em TEXT DEFAULT (datetime('now','localtime')),
      decidido_por INTEGER REFERENCES app_users(id),
      decidido_em TEXT,
      enviado_em TEXT,
      erro TEXT,
      motivo_rejeicao TEXT
    );
    INSERT INTO fila_antiga
      (id, tipo, status, titulo, payload, cliente_id, origem, criado_por, criado_em,
       decidido_por, decidido_em, enviado_em, erro, motivo_rejeicao)
      SELECT id, tipo, 'aprovado', titulo, payload, cliente_id, origem, criado_por, criado_em,
       decidido_por, decidido_em, enviado_em, erro, motivo_rejeicao FROM fila_aprovacao LIMIT 1;
    DROP TABLE fila_aprovacao;
    ALTER TABLE fila_antiga RENAME TO fila_aprovacao;
  `)
  banco.close()
  h.db.initialize()
  const row = h.db.getDb().prepare('SELECT * FROM fila_aprovacao').get()
  assert.equal(row.status, 'incerto')
  assert.match(row.erro, /confira a caixa de enviados/)
  assert.equal(row.titulo, 'Teste')
})
