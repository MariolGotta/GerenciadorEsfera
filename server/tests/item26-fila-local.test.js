const { test } = require('node:test')
const assert = require('node:assert/strict')

async function preparar() {
  const { criarFilaLocal } = await import('../../client/src/utils/filaLocal.js')
  const dados = new Map()
  const enviados = []
  const estado = { proxima_parte: 0, status: 'gravando' }
  const armazenamento = {
    async guardar(p) {
      dados.set(`${p.reuniaoId}:${p.parte}`, p)
    },
    async remover(id, parte) {
      dados.delete(`${id}:${parte}`)
    },
    async listar(id) {
      return [...dados.values()].filter((p) => p.reuniaoId === id)
    }
  }
  const rede = {
    async consultar() {
      return { ...estado }
    },
    async enviar(p) {
      enviados.push(p.parte)
      estado.proxima_parte = p.parte + 1
      return { ok: true }
    }
  }
  return { criarFilaLocal, armazenamento, rede, dados, enviados, estado }
}

test('fila local guarda e envia as partes em ordem', async () => {
  const { criarFilaLocal, armazenamento, rede, enviados, dados } = await preparar()
  const fila = criarFilaLocal(armazenamento, rede)
  await fila.guardar({ reuniaoId: 1, parte: 1 })
  await fila.guardar({ reuniaoId: 1, parte: 0 })
  await fila.enviar(1)
  assert.deepEqual(enviados, [0, 1])
  assert.equal(dados.size, 0)
})

test('falha preserva dados e nova página pode reenviar', async () => {
  const ctx = await preparar()
  const fila = ctx.criarFilaLocal(ctx.armazenamento, ctx.rede)
  await fila.guardar({ reuniaoId: 1, parte: 0 })
  const enviar = ctx.rede.enviar
  ctx.rede.enviar = async () => {
    throw new Error('rede indisponível')
  }
  await assert.rejects(fila.enviar(1))
  assert.equal(ctx.dados.size, 1)
  ctx.rede.enviar = enviar
  const novaPagina = ctx.criarFilaLocal(ctx.armazenamento, ctx.rede)
  await novaPagina.enviar(1)
  assert.equal(ctx.dados.size, 0)
})

test('409 confirma apenas parte já recebida; finalização preserva o resto', async () => {
  const ctx = await preparar()
  const fila = ctx.criarFilaLocal(ctx.armazenamento, ctx.rede)
  await fila.guardar({ reuniaoId: 1, parte: 0 })
  await fila.guardar({ reuniaoId: 1, parte: 1 })
  ctx.rede.enviar = async (p) => p.parte === 0
    ? { status: 409, parte_esperada: 1 }
    : { status: 409 }
  const resultado = await fila.enviar(1)
  assert.equal(resultado.finalizada, true)
  assert.deepEqual((await fila.listar(1)).map((p) => p.parte), [1])
  await fila.descartar(1)
  assert.equal(ctx.dados.size, 0)
})

test('não envia uma parte se falta a anterior', async () => {
  const ctx = await preparar()
  const fila = ctx.criarFilaLocal(ctx.armazenamento, ctx.rede)
  await fila.guardar({ reuniaoId: 1, parte: 1 })
  await assert.rejects(fila.enviar(1), /parte anterior/)
  assert.equal(ctx.dados.size, 1)
})
