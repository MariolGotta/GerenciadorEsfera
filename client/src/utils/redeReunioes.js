import api from '../api'

export const redeReunioes = {
  async consultar(id) {
    const resposta = await api.get(`/reunioes/${id}`)
    return resposta.data
  },
  async enviar(parte) {
    const token = localStorage.getItem('esfera_token')
    const resposta = await fetch(`/api/reunioes/${parte.reuniaoId}/audio?parte=${parte.parte}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': parte.tipo },
      body: parte.blob
    })
    const dados = await resposta.json().catch(() => ({}))
    return { ok: resposta.ok, status: resposta.status, parte_esperada: dados.parte_esperada }
  }
}
