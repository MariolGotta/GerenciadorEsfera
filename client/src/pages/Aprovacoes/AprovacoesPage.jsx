import { useEffect, useState } from 'react'
import api from '../../api'

export default function AprovacoesPage({ addToast }) {
  const [lista, setLista] = useState([])
  const [selecionado, setSelecionado] = useState(null)
  const [permissao, setPermissao] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const carregar = () =>
    api
      .get('/aprovacoes')
      .then((r) => setLista(r.data))
      .catch((e) => addToast(e.message, 'error'))
  useEffect(() => {
    carregar()
    api.get('/aprovacoes/permissao').then((r) => setPermissao(r.data.pode_aprovar))
  }, [])
  const decidir = async (acao, body) => {
    setOcupado(true)
    try {
      await api.post(`/aprovacoes/${selecionado.id}/${acao}`, body)
      setSelecionado(null)
      setConfirmando(false)
      setMotivo('')
      await carregar()
      addToast(acao === 'rejeitar' ? 'Item rejeitado.' : 'E-mail enviado.', 'success')
    } catch (e) {
      addToast(e.message, 'error')
      await carregar()
    } finally {
      setOcupado(false)
    }
  }
  const p = selecionado?.payload
  return (
    <div className="p-6 max-w-4xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Aprovações</h1>
      <div className="card card-body space-y-2">
        {lista.length === 0 ? (
          <p>Nenhum item na fila.</p>
        ) : (
          lista.map((i) => (
            <button
              key={i.id}
              className="block w-full text-left border rounded p-3"
              onClick={() => setSelecionado(i)}
            >
              <strong>{i.titulo}</strong> — {i.status}
            </button>
          ))
        )}
      </div>
      {selecionado && (
        <div className="card card-body space-y-3">
          <h2 className="font-bold text-lg">{selecionado.titulo}</h2>
          <p>
            <strong>Para:</strong> {p.para.join(', ') || 'Nenhum'}
          </p>
          <p>
            <strong>Cópia:</strong> {(p.cc || []).join(', ') || 'Nenhuma'}
          </p>
          <p>
            <strong>Assunto:</strong> {p.assunto}
          </p>
          <p className="whitespace-pre-wrap break-words">{p.corpo_texto}</p>
          {p.corpo_html && (
            <>
              <strong>Conteúdo HTML:</strong>
              <pre className="whitespace-pre-wrap break-words">{p.corpo_html}</pre>
            </>
          )}
          <p>
            <strong>Anexos:</strong> {(p.anexos || []).join(', ') || 'Nenhum'}
          </p>
          {selecionado.erro && <p>{selecionado.erro}</p>}
          {permissao && ['incerto', 'erro'].includes(selecionado.status) && (
            <button className="btn-primary" onClick={() => setConfirmando(true)}>
              Reenviar e-mail
            </button>
          )}
          {permissao && selecionado.status === 'pendente' && (
            <>
              <button className="btn-primary mr-2" onClick={() => setConfirmando(true)}>
                Aprovar e enviar
              </button>
              <input
                className="input my-2"
                placeholder="Motivo da rejeição (opcional)"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
              <button
                className="btn-secondary"
                disabled={ocupado}
                onClick={() => decidir('rejeitar', { motivo })}
              >
                Rejeitar
              </button>
            </>
          )}
        </div>
      )}
      {confirmando && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white rounded p-6 max-w-xl w-full max-h-[85vh] overflow-auto space-y-4"
          >
            <h2 className="font-bold text-lg">
              {selecionado.status === 'incerto'
                ? 'O cliente pode já ter recebido este e-mail. Deseja enviar de novo?'
                : 'Deseja realmente enviar este e-mail?'}
            </h2>
            <p>
              <strong>Para:</strong> {[...p.para, ...(p.cc || [])].join(', ')}
            </p>
            <p>
              <strong>Assunto:</strong> {p.assunto}
            </p>
            <p className="whitespace-pre-wrap break-words">{p.corpo_texto}</p>
            {p.corpo_html && (
              <>
                <strong>Conteúdo HTML:</strong>
                <pre className="whitespace-pre-wrap break-words">{p.corpo_html}</pre>
              </>
            )}
            <p>
              <strong>Anexos:</strong> {(p.anexos || []).join(', ') || 'Nenhum'}
            </p>
            <button
              className="btn-primary mr-2"
              disabled={ocupado}
              onClick={() => decidir(selecionado.status === 'pendente' ? 'aprovar' : 'reenviar', { confirmo: true })}
            >
              Sim, enviar
            </button>
            <button className="btn-secondary" disabled={ocupado} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
