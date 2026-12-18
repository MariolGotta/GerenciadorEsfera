// Consulta de CEP (preenche rua, bairro, cidade e estado no cadastro de cliente).
// Usa o serviço público ViaCEP a partir do SERVIDOR (o navegador do funcionário não precisa
// de internet). Só sai o CEP (8 dígitos), nada do cadastro do cliente. Atrás do authMiddleware.
const express = require('express')
const axios   = require('axios')

const router = express.Router()

const VALIDADE_MS = 24 * 60 * 60 * 1000
const MAX_CACHE   = 500
const cache = new Map() // cep -> { em, dados }

// Cliente HTTP em objeto próprio, para o teste poder trocá-lo por um falso
const http = { get: (url, opts) => axios.get(url, opts) }

router.get('/:cep', async (req, res) => {
  const cep = req.params.cep
  if (!/^\d{8}$/.test(cep)) return res.status(400).json({ error: 'CEP inválido. Use 8 números.' })

  const guardado = cache.get(cep)
  if (guardado && Date.now() - guardado.em < VALIDADE_MS) return res.json(guardado.dados)

  try {
    const r = await http.get(`https://viacep.com.br/ws/${cep}/json/`, { timeout: 5000, validateStatus: s => s === 200 })
    const d = r.data || {}
    if (d.erro) return res.status(404).json({ error: 'CEP não encontrado.' })
    const dados = {
      cep,
      rua:    String(d.logradouro || ''),
      bairro: String(d.bairro || ''),
      cidade: String(d.localidade || ''),
      estado: String(d.uf || '').toUpperCase().slice(0, 2)
    }
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value)
    cache.set(cep, { em: Date.now(), dados })
    res.json(dados)
  } catch {
    res.status(502).json({ error: 'Não foi possível consultar o CEP agora. Preencha o endereço à mão.' })
  }
})

module.exports = router
module.exports._http = http
module.exports._cache = cache
