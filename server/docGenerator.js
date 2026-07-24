const path = require('path')
const fs = require('fs')
const PizZip = require('pizzip')
const Docxtemplater = require('docxtemplater')
const db = require('./database')

function getTemplatesDir() {
  return path.join(__dirname, '../templates')
}

function sanitizeFileName(str) {
  return str.replace(/[^a-zA-Z0-9À-ÿ\s_-]/g, '').replace(/\s+/g, '_').substring(0, 50)
}

function buildData(client, extra = {}) {
  const now  = new Date()
  const date = now.toLocaleDateString('pt-BR')

  // Monta endereço da obra completo a partir dos campos individuais (ou fallback para work_address)
  const obraCompleto = client.rua_obra
    ? [client.rua_obra, client.num_obra, client.bairro_obra, client.cidade_obra, client.estado_obra].filter(Boolean).join(', ')
    : (client.work_address || '')

  // Monta endereço residencial completo (ou fallback para address)
  const resCompleto = client.rua
    ? [client.rua, client.num, client.bairro, client.cidade, client.estado].filter(Boolean).join(', ')
    : (client.address || '')

  return {
    // Dados básicos
    nome:            client.name         || '',
    rg:              client.rg           || '',
    cpf_cnpj:        client.cpf_cnpj     || '',
    email:           client.email        || '',
    telefone:        client.phone        || '',
    tipo_projeto:    client.project_type || '',
    natureza:        client.project_type || '',
    data:            date,
    observacoes:     client.notes        || '',
    // Endereço da obra (campos individuais do cadastro)
    rua_obra:        client.rua_obra        || '',
    num_obra:        client.num_obra        || '',
    bairro_obra:     client.bairro_obra     || '',
    cidade_obra:     client.cidade_obra     || '',
    estado_obra:     client.estado_obra     || '',
    cep_obra:        client.cep_obra        || '',
    loteamento_obra: client.loteamento_obra || '',
    endereco_obra:   obraCompleto,
    // Endereço residencial (campos individuais do cadastro)
    rua:             client.rua        || '',
    num:             client.num        || '',
    bairro:          client.bairro     || '',
    cidade:          client.cidade     || '',
    estado:          client.estado     || '',
    cep:             client.cep        || '',
    loteamento:      client.loteamento || '',
    endereco:        resCompleto,
    // Dados do lote (do cadastro)
    lote:            client.lote       || '',
    quadra:          client.quadra     || '',
    quarteirao:      client.quarteirao || '',
    zona:            client.zona       || '',
    // Campos por documento (vindos do modal de geração)
    art:             extra.art            || '',
    telha:           extra.telha          || '',
    via:             extra.via            || '',
  }
}

function fillTemplate(templateName, data) {
  const templatePath = path.join(getTemplatesDir(), templateName)

  if (!fs.existsSync(templatePath)) {
    throw new Error(
      `Template não encontrado: ${templateName}. ` +
      `Coloque o arquivo em: ${getTemplatesDir()}`
    )
  }

  const content = fs.readFileSync(templatePath, 'binary')
  const zip = new PizZip(content)
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => ''
  })

  doc.render(data)

  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' })
}

function generateContract(client) {
  const docsPath = db.getDocsPath()
  if (!fs.existsSync(docsPath)) fs.mkdirSync(docsPath, { recursive: true })

  const ts = Date.now()
  const fileName = `Contrato_${sanitizeFileName(client.name)}_${ts}.docx`
  const filePath = path.join(docsPath, fileName)

  const buffer = fillTemplate('contrato.docx', buildData(client))
  fs.writeFileSync(filePath, buffer)

  return { fileName, filePath }
}

function generateRequerimento(client, type) {
  const templateMap = {
    prefeitura: 'requerimento_prefeitura.docx',
    condominio:  'requerimento_condominio.docx'
  }

  const templateFile = templateMap[type]
  if (!templateFile) throw new Error(`Tipo de requerimento inválido: ${type}`)

  const docsPath = db.getDocsPath()
  if (!fs.existsSync(docsPath)) fs.mkdirSync(docsPath, { recursive: true })

  const typeLabel = type === 'prefeitura' ? 'Prefeitura' : 'Condominio'
  const ts = Date.now()
  const fileName = `Requerimento_${typeLabel}_${sanitizeFileName(client.name)}_${ts}.docx`
  const filePath = path.join(docsPath, fileName)

  const buffer = fillTemplate(templateFile, buildData(client))
  fs.writeFileSync(filePath, buffer)

  return { fileName, filePath }
}

function listTemplates() {
  const dir = getTemplatesDir()
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir)
    .filter(f => f.toLowerCase().endsWith('.docx'))
    .map(f => ({ file: f, name: f.replace(/\.docx$/i, '') }))
}

function generateFromTemplate(templateFile, client, extra = {}) {
  const safe = path.basename(templateFile) // evita path traversal
  if (!safe.toLowerCase().endsWith('.docx')) throw new Error(`Template inválido: ${templateFile}`)
  const docsPath = db.getDocsPath()
  if (!fs.existsSync(docsPath)) fs.mkdirSync(docsPath, { recursive: true })
  const templateName = safe.replace(/\.docx$/i, '')
  const ts = Date.now()
  const fileName = `${sanitizeFileName(templateName)}_${sanitizeFileName(client.name)}_${ts}.docx`
  const filePath = path.join(docsPath, fileName)
  const buffer = fillTemplate(safe, buildData(client, extra))
  fs.writeFileSync(filePath, buffer)
  return { fileName, filePath, templateName }
}

module.exports = { generateContract, generateRequerimento, generateFromTemplate, listTemplates, getTemplatesDir }
