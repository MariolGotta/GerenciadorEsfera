const axios = require('axios')
const FormData = require('form-data')
const db = require('./database')

function getApi() {
  const wpUrl   = (db.getSetting('wp_url') || '').replace(/\/$/, '')
  const appPass = db.getSetting('wp_app_password') || ''
  if (!wpUrl || !appPass) throw new Error('WordPress não configurado. Vá em Configurações.')
  return axios.create({
    baseURL: `${wpUrl}/wp-json/arqdrive/v1`,
    headers: { Authorization: `Basic ${appPass}`, 'Content-Type': 'application/json' },
    timeout: 20000
  })
}

async function createFolder(name, parentId = 0) {
  const api = getApi()
  const res = await api.post('/create-folder', { name, parent_id: parentId })
  if (!res.data.success) throw new Error(res.data.data || 'Erro ao criar pasta no ArqDrive')
  return res.data.data // { id, name }
}

async function uploadFile(fileBuffer, fileName, folderId) {
  const wpUrl   = (db.getSetting('wp_url') || '').replace(/\/$/, '')
  const appPass = db.getSetting('wp_app_password') || ''
  const form = new FormData()
  form.append('folder_id', String(folderId))
  form.append('files[]', fileBuffer, { filename: fileName })
  const res = await axios.post(`${wpUrl}/wp-json/arqdrive/v1/upload`, form, {
    headers: { Authorization: `Basic ${appPass}`, ...form.getHeaders() },
    timeout: 60000
  })
  if (!res.data.success) throw new Error(res.data.data || 'Erro no upload ArqDrive')
  return res.data.data
}

async function setPermissions(folderId, userIds) {
  const api = getApi()
  const res = await api.post('/set-permissions', { item_id: folderId, users: userIds })
  if (!res.data.success) throw new Error(res.data.data || 'Erro ao definir permissões')
  return res.data.data
}

async function getItems(parentId) {
  const api = getApi()
  const res = await api.get('/get-items', { params: { parent_id: parentId } })
  if (!res.data.success) throw new Error(res.data.data || 'Erro ao listar itens')
  return res.data.data
}

async function testConnection() {
  const data = await getItems(0)
  return Array.isArray(data) ? data.length : 0
}

module.exports = { createFolder, uploadFile, setPermissions, getItems, testConnection }
