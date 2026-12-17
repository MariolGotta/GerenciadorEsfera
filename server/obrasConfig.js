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

module.exports = { SEGREDO_MINIMO, segredoDoAmbiente, segredoValido }
