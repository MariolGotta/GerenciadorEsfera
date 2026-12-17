// Login único com o Esfera Obras: regras de configuração usadas pelas rotas
// de Configurações (gravar) e do ticket (ler).

// Segredo vindo da variável de ambiente OBRAS_SSO_SECRET (pontas sem espaços,
// quebras de linha nem BOM). Texto vazio = variável não definida.
function segredoDoAmbiente() {
  return String(process.env.OBRAS_SSO_SECRET || '').replace(/^[\s﻿]+|[\s﻿]+$/g, '')
}

// Formato aceito para o segredo: 32 a 256 letras, números, - ou _ (o hex de 64
// caracteres gerado pelo comando do guia serve), com pelo menos 10 caracteres distintos.
const SEGREDO_FORMATO = /^[A-Za-z0-9_-]{32,256}$/
function segredoValido(s) {
  return typeof s === 'string' && SEGREDO_FORMATO.test(s) && new Set(s).size >= 10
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

module.exports = { segredoDoAmbiente, segredoValido, canonicalizarObrasUrl }
