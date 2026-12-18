const nodemailer = require('nodemailer')
const db = require('./database')
const fs = require('fs')
const path = require('path')

let criarTransporte = (config) => nodemailer.createTransport(config)
function setCriarTransporte(fn) {
  criarTransporte = fn
}
function emailValido(s) {
  return typeof s === 'string' && s.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s)
}
function caminhoAnexo(relativo) {
  if (typeof relativo !== 'string' || !relativo || path.isAbsolute(relativo) || relativo.includes('\0'))
    throw new Error('Anexo inválido')
  const base = fs.realpathSync(db.getDocsPath())
  const alvo = path.resolve(base, relativo)
  const dentro = (p) => {
    const r = path.relative(base, p)
    return r && !r.startsWith('..') && !path.isAbsolute(r)
  }
  if (!dentro(alvo)) throw new Error('Anexo inválido')
  const real = fs.realpathSync(alvo)
  if (!dentro(real) || !fs.statSync(real).isFile()) throw new Error('Anexo inválido')
  return real
}
function validarPayload(p, exigeDestinatario = false) {
  if (
    !p ||
    typeof p !== 'object' ||
    !Array.isArray(p.para) ||
    !Array.isArray(p.cc || []) ||
    !Array.isArray(p.anexos || [])
  )
    return 'Dados do e-mail inválidos'
  const destinatarios = [...p.para, ...(p.cc || [])]
  if (exigeDestinatario && !destinatarios.length) return 'Faltam os e-mails dos participantes'
  if (destinatarios.length > 20 || destinatarios.some((x) => !emailValido(x)))
    return 'Destinatário de e-mail inválido'
  if (
    typeof p.assunto !== 'string' ||
    !p.assunto.trim() ||
    p.assunto.length > 200 ||
    /[\r\n]/.test(p.assunto)
  )
    return 'Assunto inválido'
  if (
    typeof p.corpo_texto !== 'string' ||
    !p.corpo_texto.trim() ||
    p.corpo_texto.length > 100000 ||
    (p.corpo_html != null && (typeof p.corpo_html !== 'string' || p.corpo_html.length > 100000))
  )
    return 'Corpo do e-mail inválido'
  if ((p.anexos || []).length > 5) return 'Anexos inválidos'
  try {
    ;(p.anexos || []).forEach(caminhoAnexo)
  } catch (_) {
    return 'Anexo inválido'
  }
  return null
}
function configuracao() {
  const host = db.getSetting('smtp_host'),
    port = Number(db.getSetting('smtp_port'))
  const user = db.getSetting('smtp_user'),
    pass = db.getSetting('smtp_pass'),
    from = db.getSetting('smtp_from')
  const secure = db.getSetting('smtp_secure')
  if (
    !host ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !user ||
    !pass ||
    !emailValido(from) ||
    !['true', 'false'].includes(secure)
  )
    return null
  return { host, port, secure: secure === 'true', auth: { user, pass }, from }
}
async function enviar(p, { messageId, copia = false } = {}) {
  const config = configuracao()
  if (!config) throw new Error('Configure o e-mail em Configurações')
  const { from, ...opcoes } = config
  await criarTransporte(opcoes).sendMail({
    from,
    messageId,
    bcc: copia && db.getSetting('smtp_copia_para_remetente') !== 'false' ? from : undefined,
    to: p.para,
    cc: p.cc || [],
    subject: p.assunto,
    text: p.corpo_texto,
    html: p.corpo_html || undefined,
    attachments: (p.anexos || []).map((a) => ({ path: caminhoAnexo(a) }))
  })
}
module.exports = { validarPayload, configuracao, enviar, setCriarTransporte, emailValido }
