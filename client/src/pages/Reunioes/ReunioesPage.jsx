import { useState, useEffect, useRef } from 'react'
import api from '../../api'
import { criarFilaLocal } from '../../utils/filaLocal'
import { armazenamentoReunioes } from '../../utils/armazenamentoReunioes'
import { redeReunioes } from '../../utils/redeReunioes'

const filaLocal = criarFilaLocal(armazenamentoReunioes, redeReunioes)
const token = () => localStorage.getItem('esfera_token')
const urlArquivo = (id, tipo) => `/api/reunioes/${id}/${tipo}?token=${encodeURIComponent(token())}`
const relogio = (n) =>
  `${String(Math.floor(n / 3600)).padStart(2, '0')}:${String(Math.floor((n % 3600) / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
export default function ReunioesPage({ currentUser, addToast }) {
  const [lista, setLista] = useState([]),
    [clientes, setClientes] = useState([])
  const [interrompidas, setInterrompidas] = useState([])
  const [recuperando, setRecuperando] = useState(false)
  const [iniciando, setIniciando] = useState(false)
  const [abrir, setAbrir] = useState(false),
    [consentimento, setConsentimento] = useState(false)
  const [titulo, setTitulo] = useState(''),
    [cliente, setCliente] = useState(''),
    [pdf, setPdf] = useState(null)
  const [gravando, setGravando] = useState(false),
    [finalizando, setFinalizando] = useState(false),
    [pendentes, setPendentes] = useState(0),
    [segundos, setSegundos] = useState(0),
    [nivel, setNivel] = useState(0),
    [resumo, setResumo] = useState('')
  const estado = useRef({ fila: [], enviando: false, encerrado: false, parte: 0, ativo: false })
  const admin = ['admin', 'owner'].includes(currentUser?.role)
  const carregar = () =>
    api
      .get('/reunioes')
      .then((r) => setLista(r.data))
      .catch((e) => addToast(e.message, 'error'))
  useEffect(() => {
    carregar()
    verificarInterrompidas()
    api
      .get('/clients')
      .then((r) => setClientes(r.data))
      .catch(() => {})
  }, [])
  useEffect(() => {
    if (!gravando) return
    const timer = setInterval(() => {
      const e = estado.current
      const tempo = Math.floor((Date.now() - e.inicio) / 1000)
      setSegundos(tempo)
      if (tempo >= 14370 && e.recorder?.state === 'recording') {
        setFinalizando(true)
        e.recorder.stop()
        addToast('Limite de quatro horas: finalizando a reunião.', 'info')
      }
    }, 1000)
    const avisar = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    const avisarNavegacao = (e) => {
      const link = e.target.closest('a')
      if (
        link &&
        !window.confirm(
          'A gravação ainda está em andamento. Sair pode perder partes não enviadas. Deseja sair?'
        )
      ) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    document.addEventListener('click', avisarNavegacao, true)
    window.addEventListener('beforeunload', avisar)
    return () => {
      clearInterval(timer)
      document.removeEventListener('click', avisarNavegacao, true)
      window.removeEventListener('beforeunload', avisar)
    }
  }, [gravando])
  useEffect(
    () => () => {
      const e = estado.current
      if (e.ativo) {
        e.ativo = false
        try {
          e.recorder?.stop()
        } catch (_) {}
        e.stream?.getTracks().forEach((t) => t.stop())
        e.wake?.release()
        e.contexto?.close()
      }
    },
    []
  )
  const verificarInterrompidas = async () => {
    try {
      const partes = await armazenamentoReunioes.listar()
      const ids = [...new Set(partes.filter((p) => p.usuarioId === currentUser.id).map((p) => p.reuniaoId))]
      const avisos = []
      for (const id of ids) {
        const reuniao = await redeReunioes.consultar(id)
        if (reuniao.iniciada_por !== currentUser.id) continue
        const pendentes = partes.filter((p) => p.reuniaoId === id && p.parte >= reuniao.proxima_parte)
        if (pendentes.length && ['gravando', 'gravada'].includes(reuniao.status)) {
          avisos.push({ id, quantidade: pendentes.length })
        }
      }
      setInterrompidas(avisos)
    } catch (_) {
      addToast('Não foi possível verificar as gravações guardadas neste aparelho.', 'error')
    }
  }
  const recuperar = async (id) => {
    setRecuperando(true)
    try {
      const resultado = await filaLocal.enviar(id)
      if (resultado.finalizada) {
        addToast('A reunião já foi finalizada. Os pedaços estão guardados; avise um administrador.', 'error')
      } else {
        await api.post(`/reunioes/${id}/finalizar`)
        addToast('Gravação recuperada e enviada.', 'success')
      }
      await verificarInterrompidas()
      carregar()
    } catch (erro) {
      addToast(erro.message, 'error')
    } finally {
      setRecuperando(false)
    }
  }
  const descartar = async (id) => {
    if (!window.confirm('Descartar os pedaços guardados neste aparelho? Esta ação não pode ser desfeita.')) return
    try {
      await filaLocal.descartar(id)
      await verificarInterrompidas()
    } catch (_) {
      addToast('Não foi possível descartar os pedaços.', 'error')
    }
  }
  const enviarFila = async () => {
    const e = estado.current
    if (e.enviando || !e.ativo) return
    e.enviando = true
    try {
      await e.salvando
      const resultado = await filaLocal.enviar(e.id)
      setPendentes((await filaLocal.listar(e.id)).length)
      if (resultado.finalizada) {
        addToast('A reunião já foi finalizada. Os pedaços estão guardados; avise um administrador.', 'error')
        e.ativo = false
        setGravando(false)
        setFinalizando(false)
        await verificarInterrompidas()
        return
      }
      await e.salvando
      if (e.encerrado && (await filaLocal.listar(e.id)).length === 0) {
        await api.post(`/reunioes/${e.id}/finalizar`)
        e.ativo = false
        setGravando(false)
        setFinalizando(false)
        setResumo('Reunião gravada e guardada no servidor.')
        carregar()
      }
    } catch (_) {
      if (e.ativo) setTimeout(enviarFila, 3000)
    } finally {
      e.enviando = false
      if (e.ativo && e.encerrado) setTimeout(enviarFila, 3000)
    }
  }
  const iniciar = async () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      addToast('O microfone exige HTTPS ou localhost. Consulte o guia de gravação.', 'error')
      return
    }
    if (!window.MediaRecorder) {
      addToast('Este navegador não permite gravar áudio.', 'error')
      return
    }
    if (!consentimento) {
      addToast('Confirme que os participantes foram avisados.', 'error')
      return
    }
    if (pdf && (pdf.type !== 'application/pdf' || pdf.size > 30 * 1024 * 1024)) {
      addToast('Escolha um PDF de até 30 MB.', 'error')
      return
    }
    let stream
    setIniciando(true)
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const form = new FormData()
      form.set('consentimento', 'true')
      form.set('titulo', titulo)
      if (cliente) form.set('cliente_id', cliente)
      if (pdf) form.set('pdf', pdf)
      const { data } = await api.post('/reunioes', form)
      const tipo = ['audio/webm;codecs=opus', 'audio/mp4'].find((x) => MediaRecorder.isTypeSupported(x))
      const recorder = tipo ? new MediaRecorder(stream, { mimeType: tipo }) : new MediaRecorder(stream)
      const e = {
        id: data.id,
        recorder,
        stream,
        salvando: Promise.resolve(),
        enviando: false,
        encerrado: false,
        parte: 0,
        ativo: true,
        inicio: Date.now(),
        tipo: recorder.mimeType || tipo || 'audio/webm'
      }
      estado.current = e
      recorder.ondataavailable = (event) => {
        if (event.data.size) {
          const parte = {
            reuniaoId: e.id,
            usuarioId: currentUser.id,
            parte: e.parte++,
            tipo: e.tipo,
            blob: event.data
          }
          e.salvando = e.salvando.then(async () => {
            for (;;) {
              try {
                await filaLocal.guardar(parte)
                break
              } catch (_) {
                addToast('Não foi possível guardar o áudio neste aparelho. Tentando novamente.', 'error')
                await new Promise((resolve) => setTimeout(resolve, 3000))
              }
            }
            setPendentes((await filaLocal.listar(e.id)).length)
          })
          e.salvando.then(enviarFila)
        }
      }
      recorder.onstop = () => {
        e.encerrado = true
        e.stream.getTracks().forEach((t) => t.stop())
        e.wake?.release()
        e.contexto?.close()
        enviarFila()
      }
      recorder.start(5000)
      setAbrir(false)
      setGravando(true)
      setSegundos(0)
      setResumo('')
      if (navigator.wakeLock)
        navigator.wakeLock
          .request('screen')
          .then((w) => {
            if (e.ativo) e.wake = w
            else w.release()
          })
          .catch(() => {})
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (AudioContext) {
        const ctx = new AudioContext()
        e.contexto = ctx
        const source = ctx.createMediaStreamSource(stream),
          analyser = ctx.createAnalyser()
        analyser.fftSize = 256
        source.connect(analyser)
        const buffer = new Uint8Array(analyser.frequencyBinCount)
        const medir = () => {
          if (!e.ativo || e.encerrado) return
          analyser.getByteTimeDomainData(buffer)
          const v = Math.sqrt(buffer.reduce((n, x) => n + ((x - 128) / 128) ** 2, 0) / buffer.length)
          setNivel(Math.min(100, Math.round(v * 400)))
          requestAnimationFrame(medir)
        }
        medir()
      }
    } catch (err) {
      stream?.getTracks().forEach((t) => t.stop())
      addToast(err.message || 'Não foi possível iniciar a gravação.', 'error')
    } finally {
      setIniciando(false)
    }
  }
  const finalizar = () => {
    if (!window.confirm('Deseja finalizar a reunião?')) return
    setFinalizando(true)
    estado.current.recorder.stop()
  }
  const excluir = async (id) => {
    if (!window.confirm('Esta ação apaga o áudio para sempre e fica registrada.')) return
    try {
      await api.delete(`/reunioes/${id}/audio`)
      carregar()
    } catch (e) {
      addToast(e.message, 'error')
    }
  }
  if (gravando)
    return (
      <div className="p-6 max-w-2xl mx-auto text-center space-y-6">
        <h1 className="text-3xl font-bold">Gravação da reunião</h1>
        <p className="text-5xl font-mono">{relogio(segundos)}</p>
        <label className="block">
          Nível do microfone <progress className="w-full" max="100" value={nivel} />
        </label>
        <p>Enviando para o servidor: {pendentes} pedaços pendentes</p>
        <button
          className="bg-red-700 text-white rounded px-8 py-4 text-xl"
          disabled={finalizando}
          onClick={finalizar}
        >
          {finalizando ? 'Finalizando e enviando…' : 'Finalizar reunião'}
        </button>
      </div>
    )
  return (
    <div className="p-6 max-w-4xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Reuniões</h1>
      {resumo && <p>{resumo}</p>}
      {interrompidas.map((r) => (
        <div className="card card-body space-y-2" key={r.id}>
          <p>Há uma gravação interrompida (reunião {r.id}, {r.quantidade} pedaços não enviados). Enviar o que falta?</p>
          <div>
            <button className="btn-primary mr-2" disabled={recuperando} onClick={() => recuperar(r.id)}>
              Enviar agora
            </button>
            <button className="btn-secondary" disabled={recuperando} onClick={() => descartar(r.id)}>
              Descartar
            </button>
          </div>
        </div>
      ))}
      <button className="btn-primary" onClick={() => setAbrir(true)}>
        Iniciar reunião
      </button>
      <div className="space-y-3">
        {lista.map((r) => (
          <div className="card card-body space-y-2" key={r.id}>
            <h2 className="font-bold">
              {r.titulo || 'Reunião sem título'} {r.cliente_nome && `— ${r.cliente_nome}`}
            </h2>
            <p>
              {r.iniciada_nome} · {r.iniciada_em} · {relogio(Math.max(0, r.duracao || 0))} ·{' '}
              {r.audio_bytes || 0} bytes · {r.status}
            </p>
            <p>
              Avisados por {r.consentimento_nome} em {r.consentimento_em}
            </p>
            {r.audio_excluido_em && <p>Áudio excluído em {r.audio_excluido_em}.</p>}
            {r.pdf_arquivo && (admin || currentUser?.id === r.iniciada_por) && (
              <a className="underline" href={urlArquivo(r.id, 'pdf')} target="_blank" rel="noreferrer">
                Abrir PDF
              </a>
            )}
            {admin && r.audio_arquivo && (
              <>
                <audio className="w-full" controls src={urlArquivo(r.id, 'audio')} />
                <button className="btn-secondary" onClick={() => excluir(r.id)}>
                  Excluir gravação
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      {abrir && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white rounded p-6 max-w-xl w-full max-h-[90vh] overflow-auto space-y-4"
          >
            <h2 className="font-bold text-lg">Iniciar reunião</h2>
            <label className="block">
              Cliente (opcional)
              <select className="input" value={cliente} onChange={(e) => setCliente(e.target.value)}>
                <option value="">Sem cliente</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              Título (opcional)
              <input
                className="input"
                maxLength={200}
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
              />
            </label>
            <label className="block">
              PDF do projeto (opcional, até 30 MB)
              <input
                className="input"
                type="file"
                accept="application/pdf"
                onChange={(e) => setPdf(e.target.files[0] || null)}
              />
            </label>
            <p>Os participantes foram avisados de que a reunião será gravada e guardada?</p>
            <label>
              <input
                type="checkbox"
                checked={consentimento}
                onChange={(e) => setConsentimento(e.target.checked)}
              />{' '}
              Sim, os participantes foram avisados.
            </label>
            <div>
              <button className="btn-primary mr-2" disabled={!consentimento || iniciando} onClick={iniciar}>
                Começar gravação
              </button>
              <button className="btn-secondary" onClick={() => setAbrir(false)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
