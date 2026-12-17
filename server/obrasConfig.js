// Login único com o Esfera Obras: regras de configuração usadas pelas rotas
// de Configurações (gravar) e do ticket (ler).

const SEGREDO_MINIMO = 32

// Segredo vindo da variável de ambiente OBRAS_SSO_SECRET (pontas sem espaços,
// quebras de linha nem BOM). Texto vazio = variável não definida.
function segredoDoAmbiente() {
  return String(process.env.OBRAS_SSO_SECRET || '').replace(/^[\s﻿]+|[\s﻿]+$/g, '')
}

// Formato aceito para o segredo
function segredoValido(s) {
  return typeof s === 'string' && s.length >= SEGREDO_MINIMO
}

// Endereço do Esfera Obras na forma canônica (origin + caminho, sem barra no fim),
// ou null se não for aceito. Exige "http://" ou "https://" logo no começo e recusa
// ?, #, espaços, aspas, <, >, \, caracteres de controle e usuário:senha.
function canonicalizarObrasUrl(entrada) {
  if (typeof entrada !== 'string' || !entrada) return null
  if (/[\s"'<>\\?#]/.test(entrada) || /[\p{Cc}\p{Cf}]/u.test(entrada)) return null
  if (!/^https?:\/\//i.test(entrada)) return null
  let u
  try { u = new URL(entrada) } catch { return null }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (!u.hostname || u.username || u.password) return null
  return (u.origin + u.pathname).replace(/\/+$/, '')
}

module.exports = { SEGREDO_MINIMO, segredoDoAmbiente, segredoValido, canonicalizarObrasUrl }
