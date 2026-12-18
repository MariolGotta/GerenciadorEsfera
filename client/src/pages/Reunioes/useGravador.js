import { useState, useEffect, useRef } from 'react'
import api from '../../api'
import { criarFilaLocal } from '../../utils/filaLocal'
import { armazenamentoReunioes } from '../../utils/armazenamentoReunioes'
import { redeReunioes } from '../../utils/redeReunioes'

const filaLocal = criarFilaLocal(armazenamentoReunioes, redeReunioes)

export default function useGravador({ currentUser, addToast }) {
  const [lista, setLista] = useState([])
  const [clientes, setClientes] = useState([])
  const [interrompidas, setInterrompidas] = useState([])
  const [recuperando, setRecuperando] = useState(false)
  const [iniciando, setIniciando] = useState(false)
  const [abrir, setAbrir] = useState(false)
  const [consentimento, setConsentimento] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [cliente, setCliente] = useState('')
  const [pdf, setPdf] = useState(null)
  const [gravando, setGravando] = useState(false)
  const [finalizando, setFinalizando] = useState(false)
  const [pendentes, setPendentes] = useState(0)
  const [segundos, setSegundos] = useState(0)
  const [nivel, setNivel] = useState(0)
  const [resumo, setResumo] = useState('')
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
        addToast('A reunião já foi finalizada. Os pedaços estão guardados; avise um administrador.',
          'error')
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
    const pergunta = 'Descartar os pedaços guardados neste aparelho? Esta ação não pode ser desfeita.'
    if (!window.confirm(pergunta)) return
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
        addToast('A reunião já foi finalizada. Os pedaços estão guardados; avise um administrador.',
          'error')
        e.ativo = false
        if (e.recorder.state === 'recording') e.recorder.stop()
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
        e.salvando.then(() => {
          if (!e.ativo) verificarInterrompidas()
        })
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
        const source = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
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
  return {
    lista, clientes, interrompidas, recuperando, iniciando, abrir, setAbrir,
    consentimento, setConsentimento, titulo, setTitulo, cliente, setCliente, setPdf,
    gravando, finalizando, pendentes, segundos, nivel, resumo, admin,
    recuperar, descartar, iniciar, finalizar, excluir
  }
}
