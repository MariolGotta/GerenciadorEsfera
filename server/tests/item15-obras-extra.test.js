// Login único (item 6): conferências extras.
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const fs   = require('fs')
const path = require('path')
const jwt  = require('jsonwebtoken')
const h = require('./helper')

const SEGREDO_SSO = 'segredo-sso-de-teste-0123456789-abcdefghij' // inventado

before(() => h.start())
after(() => h.stop())

test('nome e login com acentos e espaço chegam intactos no ticket', async () => {
  h.db.setSetting('obras_url', 'https://obras.teste.invalid')
  h.db.setSetting('obras_sso_secret', SEGREDO_SSO)
  const id = h.db.createAppUser({ name: 'José Conceição', username: 'jose_acento', password_hash: require('bcryptjs').hashSync(h.SENHA_TESTE, 4), role: 'employee', obras_login: 'José C' })
  const token = await h.login('jose_acento')
  const r = await h.request('POST', '/api/obras/ticket', { token })
  assert.strictEqual(r.status, 200)
  const c = jwt.verify(r.json.ticket, SEGREDO_SSO, { algorithms: ['HS256'] })
  assert.strictEqual(c.nome, 'José Conceição')
  assert.strictEqual(c.login, 'José C')
  assert.strictEqual(c.sub, String(id))
  assert.strictEqual(r.json.url, 'https://obras.teste.invalid/sso')
})

// ─── Frontend: executa o trecho do clique (abrirObras, em Sidebar.jsx) com um
// navegador simulado e confere a ORDEM do que acontece, não só o texto.

function carregarAbrirObras() {
  const src = fs.readFileSync(path.join(__dirname, '../../client/src/components/Sidebar.jsx'), 'utf8')
  const ini = src.indexOf('async function abrirObras(')
  assert.ok(ini >= 0, 'abrirObras não encontrada em Sidebar.jsx')
  let i = src.indexOf('{', src.indexOf(')', ini))
  let nivel = 0
  for (; i < src.length; i++) {
    if (src[i] === '{') nivel++
    else if (src[i] === '}' && --nivel === 0) break
  }
  const trecho = src.slice(ini, i + 1)
  return (win, api) => new Function('window', 'api', `${trecho}; return abrirObras`)(win, api)
}

function navegadorSimulado({ bloquearPopup = false, falharTicket = false } = {}) {
  const eventos = []
  const urls = []           // todo endereço que o código tentar usar
  const enviados = []       // formulários enviados
  let opener = { janela: 'Gerenciador' }
  const doc = {
    title: '',
    body: { textContent: '', filhos: [], appendChild(el) { this.filhos.push(el) } },
    createElement(tag) {
      const el = { tag, filhos: [], appendChild(f) { this.filhos.push(f) } }
      if (tag === 'form') el.submit = () => { eventos.push('submit'); enviados.push(el) }
      return el
    }
  }
  const aba = {
    document: doc,
    get opener() { return opener },
    set opener(v) { eventos.push(v === null ? 'opener=null' : 'opener=?'); opener = v },
    close() { eventos.push('close') },
    set location(v) { urls.push(String(v)); eventos.push('location') }
  }
  const win = {
    open(url, alvo, extras) {
      eventos.push('open'); urls.push(String(url))
      win.args = [url, alvo, extras]
      return bloquearPopup ? null : aba
    }
  }
  const api = {
    post(url) {
      eventos.push('post ' + url)
      return falharTicket
        ? Promise.reject(new Error('Seu usuário não tem acesso ao Esfera Obras.'))
        : Promise.resolve({ data: { url: 'http://obras.teste.invalid:8765/sso', ticket: 'TICKET-INVENTADO-123' } })
    }
  }
  const avisos = []
  const addToast = (msg, tipo) => { eventos.push('toast ' + tipo); avisos.push(msg) }
  return { win, api, aba, eventos, urls, enviados, avisos, addToast, get opener() { return opener } }
}

test('frontend: aba em branco já no clique, opener cortado ANTES de pedir o ticket, ticket por POST', async () => {
  const nav = navegadorSimulado()
  await carregarAbrirObras()(nav.win, nav.api)(nav.addToast)
  assert.deepStrictEqual(nav.win.args.slice(0, 2), ['', '_blank'])
  assert.strictEqual(nav.opener, null)
  // ordem: abrir a aba → cortar opener → pedir ticket → enviar
  assert.deepStrictEqual(nav.eventos, ['open', 'opener=null', 'post /obras/ticket', 'submit'])
  assert.strictEqual(nav.enviados.length, 1)
  const form = nav.enviados[0]
  assert.strictEqual(String(form.method).toUpperCase(), 'POST')
  assert.strictEqual(form.action, 'http://obras.teste.invalid:8765/sso')
  assert.ok(nav.aba.document.body.filhos.includes(form), 'formulário fora do documento da aba')
  assert.strictEqual(form.filhos.length, 1)
  assert.deepStrictEqual([form.filhos[0].tag, form.filhos[0].type, form.filhos[0].name, form.filhos[0].value],
    ['input', 'hidden', 'ticket', 'TICKET-INVENTADO-123'])
  // o ticket nunca vai em endereço nenhum
  assert.ok(!form.action.includes('TICKET'))
  assert.ok(nav.urls.every(u => !u.includes('TICKET')), nav.urls.join(' | '))
  assert.deepStrictEqual(nav.avisos, [])
})

test('frontend: se o pedido do ticket falha, fecha a aba e mostra o erro (nada é enviado)', async () => {
  const nav = navegadorSimulado({ falharTicket: true })
  await carregarAbrirObras()(nav.win, nav.api)(nav.addToast)
  assert.deepStrictEqual(nav.eventos, ['open', 'opener=null', 'post /obras/ticket', 'close', 'toast error'])
  assert.strictEqual(nav.enviados.length, 0)
  assert.match(nav.avisos[0], /Esfera Obras/)
})

test('frontend: pop-up bloqueado avisa e nem pede o ticket', async () => {
  const nav = navegadorSimulado({ bloquearPopup: true })
  await carregarAbrirObras()(nav.win, nav.api)(nav.addToast)
  assert.deepStrictEqual(nav.eventos, ['open', 'toast error'])
  assert.match(nav.avisos[0], /pop-up/i)
})
