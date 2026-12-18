const NOME = 'esfera-reunioes'
const ARMAZEM = 'partes'

function abrir() {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(NOME, 1)
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore(ARMAZEM, { keyPath: ['reuniaoId', 'parte'] })
    }
    pedido.onsuccess = () => resolve(pedido.result)
    pedido.onerror = () => reject(pedido.error)
  })
}

async function transacao(modo, acao) {
  const banco = await abrir()
  return new Promise((resolve, reject) => {
    const tx = banco.transaction(ARMAZEM, modo)
    const pedido = acao(tx.objectStore(ARMAZEM))
    tx.oncomplete = () => {
      banco.close()
      resolve(pedido.result)
    }
    tx.onerror = () => {
      banco.close()
      reject(tx.error)
    }
    tx.onabort = () => {
      banco.close()
      reject(tx.error || new Error('Não foi possível guardar a gravação.'))
    }
  })
}

export const armazenamentoReunioes = {
  guardar: (parte) => transacao('readwrite', (loja) => loja.put(parte)),
  remover: (id, parte) => transacao('readwrite', (loja) => loja.delete([id, parte])),
  async listar(id) {
    const partes = await transacao('readonly', (loja) => loja.getAll())
    return id == null ? partes : partes.filter((parte) => parte.reuniaoId === id)
  }
}
