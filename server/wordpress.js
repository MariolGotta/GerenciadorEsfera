const axios = require('axios')
const fs = require('fs')
const path = require('path')
const db = require('./database')

function getApi() {
  const wpUrl    = db.getSetting('wp_url') || ''
  const appPass  = db.getSetting('wp_app_password') || ''

  if (!wpUrl || !appPass) {
    throw new Error('WordPress não configurado. Vá em Configurações.')
  }

  return axios.create({
    baseURL: wpUrl.replace(/\/$/, ''),
    headers: {
      Authorization: `Basic ${appPass}`,
      'Content-Type': 'application/json'
    },
    timeout: 20000
  })
}

function buildUsername(name) {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9.]/g, '')
    .substring(0, 30)
}

async function createUser({ name, email, password }) {
  const api = getApi()
  const username = buildUsername(name)

  const res = await api.post('/wp-json/wp/v2/users', {
    username,
    name,
    email,
    password,
    roles: ['subscriber']
  })

  return { userId: res.data.id, username: res.data.username }
}

async function updateUserPassword(userId, newPassword) {
  const api = getApi()
  await api.post(`/wp-json/wp/v2/users/${userId}`, { password: newPassword })
}

async function uploadMedia(fileBuffer, fileName, mimeType, authorId) {
  const api = getApi()

  const res = await api.post('/wp-json/wp/v2/media', fileBuffer, {
    headers: {
      Authorization: api.defaults.headers.Authorization,
      'Content-Type': mimeType,
      'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
      ...(authorId ? { 'X-WP-Author': String(authorId) } : {})
    },
    timeout: 60000
  })

  return {
    id:       res.data.id,
    url:      res.data.source_url,
    fileName: res.data.slug || fileName
  }
}

async function listUserMedia(wpUserId) {
  const api = getApi()
  const res = await api.get('/wp-json/wp/v2/media', {
    params: { author: wpUserId, per_page: 100 }
  })
  return res.data.map(m => ({
    id:       m.id,
    url:      m.source_url,
    fileName: m.title?.rendered || m.slug,
    type:     m.mime_type,
    date:     m.date
  }))
}

function getMimeType(fileName) {
  const ext = path.extname(fileName).toLowerCase()
  const map = {
    '.pdf':  'application/pdf',
    '.jpg':  'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png':  'image/png',
    '.webp': 'image/webp',
    '.gif':  'image/gif',
    '.dwg':  'application/octet-stream',
    '.dxf':  'application/octet-stream',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.zip':  'application/zip',
    '.rar':  'application/x-rar-compressed'
  }
  return map[ext] || 'application/octet-stream'
}

async function testConnection() {
  const api = getApi()
  const res = await api.get('/wp-json/wp/v2/users/me')
  return res.data
}

function generatePagePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

async function createOrUpdateClientPage(client, documents) {
  const api = getApi()
  const wpUrl = (db.getSetting('wp_url') || '').replace(/\/$/, '')

  // Gera senha única para o cliente se ainda não tiver
  const pagePassword = client.wp_page_password || generatePagePassword()

  // Monta conteúdo HTML da página com os arquivos
  const fileItems = documents
    .filter(d => d.wp_url)
    .map(d => {
      const icon = d.type === 'photo' ? '🖼️' : '📄'
      const date = d.uploaded_at ? d.uploaded_at.substring(0, 10) : ''
      return `<li style="margin-bottom:12px">${icon} <a href="${d.wp_url}" target="_blank" rel="noopener noreferrer" style="color:#1a73e8;font-weight:bold">${d.file_name}</a><br><small style="color:#888">${date}</small></li>`
    })

  const content = fileItems.length > 0
    ? `<ul style="list-style:none;padding:0">${fileItems.join('')}</ul>`
    : '<p>Nenhum arquivo disponível ainda.</p>'

  const pageTitle = `Portal do Cliente — ${client.name}`
  const pageSlug  = `cliente-${client.id}`

  let pageId   = client.wp_page_id
  let pageUrl  = client.wp_page_url

  if (pageId) {
    // Atualiza página existente
    const res = await api.post(`/wp-json/wp/v2/pages/${pageId}`, {
      title:    pageTitle,
      content:  content,
      password: pagePassword,
      status:   'publish'
    })
    pageUrl = res.data.link
  } else {
    // Cria nova página
    const res = await api.post('/wp-json/wp/v2/pages', {
      title:    pageTitle,
      content:  content,
      password: pagePassword,
      status:   'publish',
      slug:     pageSlug
    })
    pageId  = res.data.id
    pageUrl = res.data.link
  }

  return { pageId, pagePassword, pageUrl, wpUrl }
}

module.exports = { createUser, updateUserPassword, uploadMedia, listUserMedia, getMimeType, testConnection, createOrUpdateClientPage }
