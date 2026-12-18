// A fila só remove uma parte quando o servidor confirma que já a recebeu.
export function criarFilaLocal(armazenamento, rede) {
  async function listar(reuniaoId) {
    const partes = await armazenamento.listar(reuniaoId)
    return partes.sort((a, b) => a.parte - b.parte)
  }

  async function guardar(parte) {
    await armazenamento.guardar(parte)
  }

  async function descartar(reuniaoId) {
    const partes = await listar(reuniaoId)
    for (const parte of partes) await armazenamento.remover(reuniaoId, parte.parte)
  }

  async function enviar(reuniaoId) {
    const reuniao = await rede.consultar(reuniaoId)
    const partes = await listar(reuniaoId)
    for (const parte of partes) {
      if (reuniao.status !== 'gravando') {
        return { finalizada: true, pendentes: (await listar(reuniaoId)).length }
      }
      if (parte.parte > reuniao.proxima_parte) {
        throw new Error('Falta uma parte anterior da gravação. Avise um administrador.')
      }
      const resposta = await rede.enviar(parte)
      const confirmada = resposta.ok ||
        (resposta.status === 409 && resposta.parte_esperada > parte.parte)
      if (!confirmada) {
        if (resposta.status === 409 && resposta.parte_esperada == null) {
          return { finalizada: true, pendentes: (await listar(reuniaoId)).length }
        }
        throw new Error('Não foi possível enviar os pedaços da gravação.')
      }
      await armazenamento.remover(reuniaoId, parte.parte)
      reuniao.proxima_parte = Math.max(reuniao.proxima_parte, resposta.parte_esperada || parte.parte + 1)
    }
    return { finalizada: false, pendentes: 0 }
  }

  return { listar, guardar, descartar, enviar }
}
