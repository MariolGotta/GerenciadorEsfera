import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../api'

function openWhatsApp(phone, msg = '') {
  const clean = phone.replace(/\D/g, '')
  const number = clean.startsWith('55') ? clean : `55${clean}`
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(msg)}`, '_blank')
}

const LIST_COLORS = {
  'CLIENTE/CONTRATO': 'bg-purple-100 text-purple-800',
  'TRABALHOS FINALIZADOS': 'bg-green-100 text-green-800',
  'AGUARDANDO': 'bg-yellow-100 text-yellow-800',
  'CORREÇÕES': 'bg-red-100 text-red-800',
  'EM APROVAÇÃO': 'bg-blue-100 text-blue-800',
  'PREPARAR': 'bg-indigo-100 text-indigo-800'
}

function getListColor(listName) {
  for (const [k, v] of Object.entries(LIST_COLORS)) {
    if (listName.toUpperCase().includes(k)) return v
  }
  return 'bg-gray-100 text-gray-700'
}

export default function ProjectsPage({ addToast, liveEvents, onViewEvents }) {
  const navigate = useNavigate()
  const [tab, setTab] = useState('kanban')
  const [boards, setBoards] = useState({ cards: [], lists: [] })
  const [events, setEvents] = useState([])
  const [clients, setClients] = useState([])
  const [loading, setLoading] = useState(false)
  const [sendingFile, setSendingFile] = useState(null)
  const [filterText, setFilterText] = useState('')
  const [showTreated, setShowTreated] = useState(false)
  const [linkModal, setLinkModal] = useState(null) // card object to link
  const [linkClientId, setLinkClientId] = useState('')
  const [linking, setLinking] = useState(false)

  useEffect(() => {
    loadClients()
    if (tab === 'kanban') loadCards()
    if (tab === 'eventos') loadEvents()
  }, [tab])

  // Merge live events into local list
  useEffect(() => {
    if (liveEvents.length > 0 && tab === 'eventos') {
      loadEvents()
    }
  }, [liveEvents])

  useEffect(() => {
    if (tab === 'eventos') onViewEvents?.()
  }, [tab])

  const loadClients = async () => {
    try { const r = await api.get('/clients'); setClients(r.data) } catch (_) {}
  }

  const loadCards = async () => {
    setLoading(true)
    try {
      const r = await api.get('/trello/cards')
      setBoards(r.data)
    } catch (e) {
      addToast(e.message, 'error')
    } finally { setLoading(false) }
  }

  const loadEvents = async () => {
    try {
      const r = await api.get('/trello/events')
      setEvents(r.data)
    } catch (e) { addToast(e.message, 'error') }
  }

  const markActed = async (id) => {
    try {
      await api.put(`/trello/events/${id}/act`)
      setEvents(prev => prev.map(e => e.id === id ? { ...e, acted_on: 1 } : e))
      addToast('Marcado como tratado', 'success')
    } catch (e) { addToast(e.message, 'error') }
  }

  const openLinkModal = (card) => {
    setLinkModal(card)
    setLinkClientId('')
  }

  const confirmLink = async () => {
    if (!linkClientId) return
    setLinking(true)
    try {
      await api.post('/trello/link', {
        cardId:    linkModal.id,
        cardName:  linkModal.name,
        listId:    linkModal.listId,
        listName:  linkModal.listName,
        clientId:  Number(linkClientId)
      })
      addToast('Card vinculado ao cliente!', 'success')
      setLinkModal(null)
      loadCards()
    } catch (e) { addToast(e.message, 'error') }
    finally { setLinking(false) }
  }

  const forcePoll = async () => {
    try {
      await api.post('/trello/poll')
      addToast('Verificação forçada! Aguarde...', 'info')
      setTimeout(loadEvents, 3000)
    } catch (e) { addToast(e.message, 'error') }
  }

  const uploadForClient = async (eventId, clientId, e) => {
    const files = e.target.files
    if (!files.length) return
    setSendingFile(eventId)
    try {
      const fd = new FormData()
      Array.from(files).forEach(f => fd.append('files', f))
      fd.append('type', 'upload')
      await api.post(`/wp/upload/${clientId}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      addToast('Arquivo enviado para o site!', 'success')
    } catch (err) { addToast(err.message, 'error') }
    finally { setSendingFile(null); e.target.value = '' }
  }

  // Group cards by list
  const grouped = {}
  boards.lists.forEach(l => { grouped[l.id] = { name: l.name, cards: [] } })
  boards.cards.forEach(c => {
    if (grouped[c.listId]) grouped[c.listId].cards.push(c)
  })

  const pendingEvents = events.filter(e => !e.acted_on)

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Projetos / Trello</h1>
          <p className="text-sm text-gray-500 mt-1">Monitoramento em tempo real do quadro Trello</p>
        </div>
        <div className="flex gap-2">
          <button onClick={forcePoll} className="btn-secondary btn-sm">🔄 Verificar agora</button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-gray-100 rounded-lg p-1 w-fit">
        <button onClick={() => setTab('kanban')}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-all
            ${tab === 'kanban' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}>
          📋 Kanban
        </button>
        <button onClick={() => setTab('eventos')}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-all flex items-center gap-2
            ${tab === 'eventos' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}>
          🔔 Histórico
          {pendingEvents.length > 0 && (
            <span className="bg-amber-400 text-amber-900 text-xs font-bold px-1.5 py-0.5 rounded-full">
              {pendingEvents.length}
            </span>
          )}
        </button>
      </div>

      {/* KANBAN */}
      {tab === 'kanban' && (
        <>
          {loading ? (
            <div className="text-center py-16 text-gray-400">⏳ Carregando quadro...</div>
          ) : boards.lists.length === 0 ? (
            <div className="card p-12 text-center text-gray-400">
              <div className="text-5xl mb-3">📋</div>
              <p className="font-medium text-gray-500">Configure o Trello nas Configurações para ver os cartões aqui.</p>
            </div>
          ) : (
            <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 220px)' }}>
              <div className="flex gap-4 pb-4" style={{ minWidth: 'max-content' }}>
              {boards.lists.map(list => {
                const col = grouped[list.id]
                const cards = col?.cards || []
                return (
                  <div key={list.id} className="shrink-0 w-64 flex flex-col" style={{ maxHeight: 'calc(100vh - 240px)' }}>
                    <div className={`text-xs font-semibold px-3 py-1.5 rounded-t-lg shrink-0 ${getListColor(list.name)}`}>
                      {list.name} <span className="opacity-60 ml-1">({cards.length})</span>
                    </div>
                    <div className="bg-gray-100 rounded-b-lg p-2 space-y-2 overflow-y-auto flex-1">
                      {cards.map(card => (
                        <div key={card.id} className="bg-white rounded-lg p-3 shadow-sm text-sm">
                          {card.client_id ? (
                            <button
                              onClick={() => navigate('/clientes', { state: { openClientId: card.client_id } })}
                              className="font-medium text-esfera-700 hover:underline text-left leading-tight w-full"
                            >
                              {card.name}
                            </button>
                          ) : (
                            <button
                              onClick={() => openLinkModal(card)}
                              className="font-medium text-gray-700 hover:text-esfera-700 text-left leading-tight w-full group"
                            >
                              {card.name}
                              <span className="block text-xs text-gray-400 group-hover:text-esfera-500 mt-0.5">
                                + Vincular cliente
                              </span>
                            </button>
                          )}
                          {card.due && (
                            <p className="text-xs text-red-500 mt-1">
                              📅 {new Date(card.due).toLocaleDateString('pt-BR')}
                            </p>
                          )}
                        </div>
                      ))}
                      {cards.length === 0 && (
                        <div className="text-xs text-gray-400 text-center py-2">Vazio</div>
                      )}
                    </div>
                  </div>
                )
              })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal vincular card a cliente */}
      {linkModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-1">Vincular card a cliente</h2>
            <p className="text-sm text-gray-500 mb-4">
              Card: <strong>{linkModal.name}</strong>
            </p>
            <div className="mb-4">
              <label className="label">Selecione o cliente</label>
              <select
                className="input"
                value={linkClientId}
                onChange={e => setLinkClientId(e.target.value)}
                autoFocus
              >
                <option value="">Escolha um cliente...</option>
                {clients
                  .slice()
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))
                }
              </select>
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setLinkModal(null)} className="btn-secondary">Cancelar</button>
              <button
                onClick={confirmLink}
                className="btn-primary"
                disabled={!linkClientId || linking}
              >
                {linking ? '⏳ Vinculando...' : '🔗 Vincular'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EVENTS */}
      {tab === 'eventos' && (
        <>
          {/* Filtros */}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <input
              type="text"
              className="input max-w-xs"
              placeholder="Buscar por card ou lista..."
              value={filterText}
              onChange={e => setFilterText(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showTreated}
                onChange={e => setShowTreated(e.target.checked)}
                className="rounded text-esfera-600 w-4 h-4"
              />
              Mostrar tratados
            </label>
            {filterText && (
              <button onClick={() => setFilterText('')}
                className="text-xs text-gray-400 hover:text-gray-600">
                ✕ Limpar
              </button>
            )}
          </div>

          {(() => {
            const q = filterText.toLowerCase()
            const filtered = events.filter(ev => {
              if (!showTreated && ev.acted_on) return false
              if (!q) return true
              return (
                ev.card_name?.toLowerCase().includes(q) ||
                ev.from_list?.toLowerCase().includes(q) ||
                ev.to_list?.toLowerCase().includes(q)
              )
            })

            if (events.length === 0) return (
              <div className="card p-12 text-center text-gray-400">
                <div className="text-5xl mb-3">🔔</div>
                <p className="font-medium text-gray-500">Nenhuma movimentação registrada ainda.</p>
                <p className="text-sm mt-1">As movimentações de cartões do Trello aparecerão aqui.</p>
              </div>
            )

            if (filtered.length === 0) return (
              <div className="card p-8 text-center text-gray-400">
                <p className="font-medium text-gray-500">Nenhum resultado para os filtros aplicados.</p>
              </div>
            )

            return (
              <div className="space-y-3">
                {filtered.map(ev => {
                  const match = clients.find(c =>
                    ev.card_name?.toLowerCase().includes(c.name.split(' ')[0].toLowerCase())
                  )
                  return (
                    <div key={ev.id} className={`card p-4 ${ev.acted_on ? 'opacity-50' : ''}`}>
                      <div className="flex items-start gap-4">
                        <div className="text-2xl">🃏</div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900">{ev.card_name}</p>
                          <p className="text-sm text-gray-500 mt-0.5">
                            <span className="text-gray-400">{ev.from_list}</span>
                            {' → '}
                            <span className="font-medium text-esfera-700">{ev.to_list}</span>
                          </p>
                          <p className="text-xs text-gray-400 mt-1">
                            {ev.timestamp?.substring(0, 16).replace('T', ' ')}
                          </p>
                        </div>

                        {!ev.acted_on && (
                          <div className="flex flex-col gap-2 shrink-0">
                            {match?.phone && (
                              <button className="btn-whatsapp btn-sm"
                                onClick={() => openWhatsApp(match.phone,
                                  `Olá ${match.name}! Seu projeto avançou para: ${ev.to_list}`)}>
                                📱 WhatsApp
                              </button>
                            )}
                            {match && (
                              <label className="btn-secondary btn-sm cursor-pointer text-center">
                                {sendingFile === ev.id ? '⏳' : '📎 Enviar Arquivo'}
                                <input type="file" multiple className="hidden"
                                  onChange={e => uploadForClient(ev.id, match.id, e)}
                                  disabled={sendingFile === ev.id} />
                              </label>
                            )}
                            <button onClick={() => markActed(ev.id)} className="btn-secondary btn-sm">
                              ✓ Tratado
                            </button>
                          </div>
                        )}

                        {ev.acted_on && (
                          <span className="badge-green shrink-0">✓ Tratado</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </>
      )}
    </div>
  )
}
