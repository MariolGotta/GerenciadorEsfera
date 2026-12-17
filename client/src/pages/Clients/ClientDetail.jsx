import { useState, useEffect } from 'react'
import api from '../../api'
import Modal from '../../components/Modal'

function openWhatsApp(phone, msg = '') {
  const clean = phone.replace(/\D/g, '')
  const number = clean.startsWith('55') ? clean : `55${clean}`
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(msg)}`, '_blank')
}

function InfoRow({ label, value }) {
  if (!value) return null
  return (
    <div>
      <dt className="text-xs font-medium text-gray-400 uppercase tracking-wider">{label}</dt>
      <dd className="mt-0.5 text-sm text-gray-800">{value}</dd>
    </div>
  )
}

export default function ClientDetail({ client, onBack, onEdit, onRefresh, addToast, currentUser }) {
  const [docs, setDocs] = useState([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [arqFiles, setArqFiles] = useState([])
  const [loadingArq, setLoadingArq] = useState(false)
  const [hoursSummary,   setHoursSummary]   = useState(null)
  const [linkedCards,    setLinkedCards]    = useState([])
  const [linkModal,      setLinkModal]      = useState(false)
  const [allCards,       setAllCards]       = useState([])
  const [loadingCards,   setLoadingCards]   = useState(false)
  const [selectedCardId, setSelectedCardId] = useState('')

  const [wpModal, setWpModal] = useState(null)       // { username, tempPassword }
  const [resetModal, setResetModal] = useState(null) // { newPassword, phone, username }
  const [loadingWp, setLoadingWp] = useState(false)
  const [uploadingFiles, setUploadingFiles] = useState(false)
  const [docsModal, setDocsModal] = useState(false)

  const DOCS_REQUEST = [
    { key: 'sondagem',   label: 'Sondagem' },
    { key: 'topografico', label: 'Topográfico' },
    { key: 'rg',         label: 'RG' },
    { key: 'matricula',  label: 'Matrícula do Imóvel' },
    { key: 'escritura',  label: 'Escritura' },
    { key: 'iptu',       label: 'IPTU' },
  ]
  const [docChecks, setDocChecks] = useState(() =>
    Object.fromEntries(DOCS_REQUEST.map(d => [d.key, true]))
  )

  function toggleDoc(key) {
    setDocChecks(prev => ({ ...prev, [key]: !prev[key] }))
  }

  function sendDocsRequest() {
    const selected = DOCS_REQUEST.filter(d => docChecks[d.key])
    if (!selected.length) return
    const list = selected.map(d => `• ${d.label}`).join('\n')
    const msg = `Olá ${client.name}! Para darmos continuidade ao seu projeto, precisamos dos seguintes documentos:\n\n${list}\n\nPor favor, nos envie assim que possível. Qualquer dúvida, estamos à disposição! 😊`
    openWhatsApp(client.phone, msg)
    setDocsModal(false)
  }


  const loadDocs = async () => {
    setLoadingDocs(true)
    try {
      const res = await api.get(`/clients/${client.id}/documents`)
      setDocs(res.data)
    } catch (e) { addToast(e.message, 'error') }
    finally { setLoadingDocs(false) }
  }

  const loadArqFiles = async () => {
    setLoadingArq(true)
    try {
      const res = await api.get(`/wp/arqdrive/files/${client.id}`)
      setArqFiles(res.data)
    } catch (e) { /* silent — ArqDrive pode não estar configurado */ }
    finally { setLoadingArq(false) }
  }

  const loadHours = async () => {
    try {
      const r = await api.get(`/time/client/${client.id}`)
      setHoursSummary(r.data)
    } catch (_) {}
  }

  const loadLinkedCards = async () => {
    try {
      const r = await api.get(`/trello/clients/${client.id}/cards`)
      setLinkedCards(r.data)
    } catch (_) {}
  }

  const openLinkModal = async () => {
    setSelectedCardId('')
    setLinkModal(true)
    setLoadingCards(true)
    try {
      const r = await api.get('/trello/cards')
      // mostra apenas cards ainda não vinculados a nenhum cliente
      setAllCards(r.data.cards.filter(c => !c.client_id))
    } catch (_) { setAllCards([]) }
    finally { setLoadingCards(false) }
  }

  const confirmLink = async () => {
    if (!selectedCardId) return
    const card = allCards.find(c => c.id === selectedCardId)
    if (!card) return
    try {
      await api.post('/trello/link', {
        cardId:    card.id,
        cardName:  card.name,
        listId:    card.listId,
        listName:  card.listName,
        clientId:  client.id
      })
      addToast('Card vinculado!', 'success')
      setLinkModal(false)
      loadLinkedCards()
    } catch (e) { addToast(e.message, 'error') }
  }

  const handleUnlink = async (cardId) => {
    if (!confirm('Desvincular este card do cliente?')) return
    try {
      await api.delete(`/trello/link/${cardId}`)
      addToast('Card desvinculado.', 'success')
      loadLinkedCards()
    } catch (e) { addToast(e.message, 'error') }
  }

  useEffect(() => { loadDocs(); loadArqFiles(); loadHours(); loadLinkedCards() }, [client.id])

  const signContract = async () => {
    if (!confirm('Confirmar que o contrato foi assinado pelo cliente?')) return
    try {
      await api.post(`/clients/${client.id}/sign-contract`)
      addToast('Contrato marcado como assinado!', 'success')
      onRefresh()
    } catch (e) { addToast(e.message, 'error') }
  }

  const createWpUser = async () => {
    if (!client.email) return addToast('Cliente precisa ter e-mail cadastrado.', 'error')
    setLoadingWp(true)
    try {
      const res = await api.post(`/wp/create-user/${client.id}`)
      setWpModal({
        username: res.data.username,
        tempPassword: res.data.tempPassword,
        loginUrl: res.data.loginUrl,
        wpUrl: res.data.wpUrl
      })
      addToast('Usuário WordPress criado!', 'success')
      onRefresh()
    } catch (e) { addToast(e.message, 'error') }
    finally { setLoadingWp(false) }
  }

  const resetPassword = async () => {
    if (!confirm('Gerar nova senha para este cliente no WordPress?')) return
    setLoadingWp(true)
    try {
      const res = await api.post(`/wp/reset-password/${client.id}`)
      setResetModal({
        newPassword: res.data.newPassword,
        phone: client.phone,
        username: client.wp_username,
        loginUrl: res.data.loginUrl
      })
      addToast('Senha resetada!', 'success')
    } catch (e) { addToast(e.message, 'error') }
    finally { setLoadingWp(false) }
  }

  const uploadFiles = async (e, type = 'upload') => {
    const files = e.target.files
    if (!files.length) return
    setUploadingFiles(true)
    try {
      const fd = new FormData()
      Array.from(files).forEach(f => fd.append('files', f))
      fd.append('type', type)
      await api.post(`/wp/upload/${client.id}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      addToast(`${files.length} arquivo(s) enviado(s) para o site!`, 'success')
      loadDocs()
    } catch (e) { addToast(e.message, 'error') }
    finally { setUploadingFiles(false); e.target.value = '' }
  }

  const typeLabel = {
    contract: '📝 Contrato',
    requirement_prefeitura: '🏛️ Req. Prefeitura',
    requirement_condominio: '🏢 Req. Condomínio',
    upload: '📎 Arquivo',
    photo: '📷 Foto'
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <button onClick={onBack} className="btn-secondary btn-sm">← Voltar</button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{client.name}</h1>
          <p className="text-sm text-gray-500">{client.project_type || 'Sem tipo definido'}</p>
        </div>
        <button onClick={onEdit} className="btn-secondary btn-sm">✏️ Editar</button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left col — info */}
        <div className="lg:col-span-2 space-y-4">

          {/* Dados */}
          <div className="card">
            <div className="card-header"><h2 className="font-semibold text-gray-700">Dados do Cliente</h2></div>
            <div className="card-body">
              <dl className="grid grid-cols-2 gap-4">
                <InfoRow label="RG" value={client.rg} />
                <InfoRow label="CPF / CNPJ" value={client.cpf_cnpj} />
                <InfoRow label="E-mail" value={client.email} />
                <InfoRow label="Telefone" value={client.phone} />
                <InfoRow label="Endereço" value={client.address} />
                <InfoRow label="Endereço da Obra" value={client.work_address} />
                {client.notes && <div className="col-span-2"><InfoRow label="Observações" value={client.notes} /></div>}
              </dl>
            </div>
          </div>

          {/* Cards Trello vinculados */}
          <div className="card">
            <div className="card-header">
              <h2 className="font-semibold text-gray-700">📋 Cards Trello</h2>
              <button onClick={openLinkModal} className="btn-secondary btn-sm">+ Vincular Card</button>
            </div>
            <div className="card-body">
              {linkedCards.length === 0 ? (
                <p className="text-sm text-gray-400">Nenhum card vinculado. Clique em "Vincular Card" para associar um card do Trello.</p>
              ) : (
                <div className="space-y-2">
                  {linkedCards.map(p => (
                    <div key={p.trello_card_id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                      <span className="text-base">🃏</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{p.trello_card_name}</p>
                        {p.current_list_name && (
                          <p className="text-xs text-gray-400 mt-0.5">{p.current_list_name}</p>
                        )}
                      </div>
                      <button
                        onClick={() => handleUnlink(p.trello_card_id)}
                        className="btn-secondary btn-sm text-xs shrink-0"
                        title="Desvincular card">
                        Desvincular
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Horas trabalhadas */}
          {hoursSummary && hoursSummary.total > 0 && (
            <div className="card">
              <div className="card-header">
                <h2 className="font-semibold text-gray-700">⏱️ Horas Trabalhadas</h2>
                <span className="text-sm font-semibold text-esfera-700">
                  Total: {Number(hoursSummary.total).toFixed(2)}h
                </span>
              </div>
              <div className="card-body">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Por etapa */}
                  {hoursSummary.byEtapa.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Por Etapa</p>
                      <div className="space-y-1">
                        {hoursSummary.byEtapa.map((row, i) => (
                          <div key={i} className="flex justify-between text-sm py-1 border-b border-gray-100 last:border-0">
                            <span className="text-gray-700">{row.etapa}</span>
                            <span className="font-mono font-semibold text-gray-800">{Number(row.total_hours).toFixed(2)}h</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Por colaborador */}
                  {hoursSummary.byUser.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Por Colaborador</p>
                      <div className="space-y-1">
                        {hoursSummary.byUser.map((row, i) => (
                          <div key={i} className="flex justify-between text-sm py-1 border-b border-gray-100 last:border-0">
                            <span className="text-gray-700">{row.user_name}</span>
                            <span className="font-mono font-semibold text-gray-800">{Number(row.total_hours).toFixed(2)}h</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Documentos */}
          <div className="card">
            <div className="card-header">
              <h2 className="font-semibold text-gray-700">Documentos e Arquivos</h2>
              <div className="flex gap-2">
                <label className="btn-secondary btn-sm cursor-pointer">
                  📎 Enviar Arquivo
                  <input type="file" multiple className="hidden" onChange={e => uploadFiles(e, 'upload')} disabled={uploadingFiles} />
                </label>
                <label className="btn-secondary btn-sm cursor-pointer">
                  📷 Enviar Fotos
                  <input type="file" multiple accept="image/*" className="hidden" onChange={e => uploadFiles(e, 'photo')} disabled={uploadingFiles} />
                </label>
              </div>
            </div>
            <div className="card-body">
              {uploadingFiles && <p className="text-sm text-gray-500 mb-3">⏳ Enviando arquivos...</p>}
              {loadingDocs ? (
                <p className="text-sm text-gray-400">Carregando...</p>
              ) : docs.length === 0 ? (
                <p className="text-sm text-gray-400">Nenhum documento encontrado.</p>
              ) : (
                <div className="space-y-2">
                  {docs.map(d => (
                    <div key={d.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                      <span className="text-sm">{typeLabel[d.type] || '📄 Arquivo'}</span>
                      <span className="text-sm text-gray-700 flex-1 truncate">{d.file_name}</span>
                      <div className="flex gap-2 shrink-0">
                        {d.wp_url && client.phone && (
                          <button className="btn-whatsapp btn-sm"
                            onClick={() => {
                              const msg = `Olá ${client.name}! Segue o link do seu arquivo:\n${d.file_name}\n🔗 ${d.wp_url}`
                              openWhatsApp(client.phone, msg)
                            }}>
                            📱
                          </button>
                        )}
                        {d.wp_url && (
                          <a href={d.wp_url} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                            🔗 Ver
                          </a>
                        )}
                        {d.file_path && (
                          <a href={`/api/docs/download/${encodeURIComponent(d.file_name)}?token=${encodeURIComponent(localStorage.getItem('esfera_token') || '')}`} download className="btn-secondary btn-sm">
                            ⬇️ Baixar
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right col — actions */}
        <div className="space-y-4">

          {/* Status */}
          <div className="card">
            <div className="card-header"><h2 className="font-semibold text-gray-700">Status</h2></div>
            <div className="card-body space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Contrato</span>
                {client.contract_signed
                  ? <span className="badge-green">✓ Assinado</span>
                  : <span className="badge-yellow">Pendente</span>}
              </div>
              {client.contract_date && (
                <p className="text-xs text-gray-400">Assinado em: {client.contract_date}</p>
              )}
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">WordPress</span>
                {client.wp_username
                  ? <span className="badge-blue">✓ {client.wp_username}</span>
                  : <span className="badge-gray">Não criado</span>}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="card">
            <div className="card-header"><h2 className="font-semibold text-gray-700">Ações</h2></div>
            <div className="card-body flex flex-col gap-2">

              {/* WhatsApp */}
              {client.phone && (
                <button className="btn-whatsapp w-full justify-center"
                  onClick={() => openWhatsApp(client.phone)}>
                  📱 Abrir WhatsApp
                </button>
              )}

              {!client.contract_signed && (
                <button className="btn-success w-full justify-center" onClick={signContract}>
                  ✓ Marcar Contrato Assinado
                </button>
              )}

              {client.contract_signed && client.phone && (
                <button className="btn-secondary w-full justify-center" onClick={() => setDocsModal(true)}>
                  📋 Solicitar Documentos
                </button>
              )}

              {/* WordPress */}
              {client.contract_signed && !client.wp_user_id && (
                <button className="btn-primary w-full justify-center" onClick={createWpUser} disabled={loadingWp}>
                  🌐 {loadingWp ? 'Criando...' : 'Criar Usuário WordPress'}
                </button>
              )}

              {client.wp_user_id && (
                <button className="btn-secondary w-full justify-center" onClick={resetPassword} disabled={loadingWp}>
                  🔑 {loadingWp ? 'Resetando...' : 'Resetar Senha WordPress'}
                </button>
              )}

            </div>
          </div>

          {/* ArqDrive */}
          <div className="card">
            <div className="card-header">
              <h2 className="font-semibold text-gray-700">📁 ArqDrive</h2>
              <button onClick={loadArqFiles} className="btn-secondary btn-sm" disabled={loadingArq}>
                🔄
              </button>
            </div>
            <div className="card-body space-y-2">
              {!client.arqdrive_folder_id ? (
                <p className="text-xs text-gray-400">Pasta não criada. Ocorreu ao cadastrar — verifique as configurações do ArqDrive.</p>
              ) : loadingArq ? (
                <p className="text-xs text-gray-400">Carregando...</p>
              ) : arqFiles.length === 0 ? (
                <p className="text-xs text-gray-400">Nenhum arquivo na pasta do cliente.</p>
              ) : (
                <ul className="space-y-1">
                  {arqFiles.map(f => (
                    <li key={f.id} className="flex items-center gap-2 text-sm py-1 border-b border-gray-100 last:border-0">
                      <span>{f.type === 'folder' ? '📁' : '📄'}</span>
                      <span className="text-gray-700 flex-1 truncate">{f.name}</span>
                    </li>
                  ))}
                </ul>
              )}
              {client.wp_user_id && client.arqdrive_folder_id && (
                <p className="text-xs text-green-600">✓ Cliente tem acesso à pasta</p>
              )}
            </div>
          </div>

        </div>
      </div>

      {/* Modal: Vincular card Trello */}
      <Modal isOpen={linkModal} onClose={() => setLinkModal(false)} title="Vincular Card do Trello">
        <div className="space-y-4">
          {loadingCards ? (
            <p className="text-sm text-gray-400 text-center py-4">Buscando cards no Trello...</p>
          ) : allCards.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">
              Nenhum card disponível. Todos os cards já estão vinculados a um cliente, ou o Trello não está configurado.
            </p>
          ) : (
            <>
              <p className="text-sm text-gray-500">Selecione um card para vincular a <strong>{client.name}</strong>:</p>
              <select className="input" value={selectedCardId}
                onChange={e => setSelectedCardId(e.target.value)}>
                <option value="">Escolha um card...</option>
                {allCards.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.listName ? ` — ${c.listName}` : ''}
                  </option>
                ))}
              </select>
              <button
                className="btn-primary w-full justify-center"
                onClick={confirmLink}
                disabled={!selectedCardId}>
                Vincular Card
              </button>
            </>
          )}
        </div>
      </Modal>

      {/* Modal: WP credentials (shown once) */}
      <Modal isOpen={!!wpModal} onClose={() => setWpModal(null)} title="Usuário WordPress Criado">
        {wpModal && (
          <div className="space-y-4">
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
              ⚠️ Anote a senha agora. Ela não será exibida novamente.
            </p>
            <div>
              <label className="label">Usuário</label>
              <div className="flex gap-2">
                <input readOnly className="input bg-gray-50" value={wpModal.username} />
                <button className="btn-secondary btn-sm shrink-0"
                  onClick={() => { navigator.clipboard.writeText(wpModal.username); addToast('Copiado!', 'success') }}>
                  📋
                </button>
              </div>
            </div>
            <div>
              <label className="label">Senha Temporária</label>
              <div className="flex gap-2">
                <input readOnly className="input bg-gray-50 font-mono" value={wpModal.tempPassword} />
                <button className="btn-secondary btn-sm shrink-0"
                  onClick={() => { navigator.clipboard.writeText(wpModal.tempPassword); addToast('Copiado!', 'success') }}>
                  📋
                </button>
              </div>
            </div>
            {client.phone && (
              <button className="btn-whatsapp w-full justify-center"
                onClick={() => {
                  const loginLine = wpModal.loginUrl ? `\n🔗 Acesse: ${wpModal.loginUrl}` : ''
                  const msg = `Olá ${client.name}! Seu acesso ao portal da Esfera Arquitetura foi criado.${loginLine}\n\nUsuário: ${wpModal.username}\nSenha: ${wpModal.tempPassword}`
                  openWhatsApp(client.phone, msg)
                }}>
                📱 Enviar por WhatsApp
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* Modal: Solicitar documentos */}
      <Modal isOpen={docsModal} onClose={() => setDocsModal(false)} title="Solicitar Documentos ao Cliente">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Selecione os documentos que serão solicitados via WhatsApp:
          </p>
          <div className="space-y-2">
            {DOCS_REQUEST.map(d => (
              <label key={d.key} className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-gray-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={docChecks[d.key]}
                  onChange={() => toggleDoc(d.key)}
                  className="rounded text-amber-600 w-4 h-4"
                />
                <span className="text-sm text-gray-700">{d.label}</span>
              </label>
            ))}
          </div>
          <button
            onClick={sendDocsRequest}
            disabled={!Object.values(docChecks).some(Boolean)}
            className="btn-whatsapp w-full justify-center"
          >
            📱 Enviar pelo WhatsApp
          </button>
        </div>
      </Modal>

      {/* Modal: Reset password */}
      <Modal isOpen={!!resetModal} onClose={() => setResetModal(null)} title="Nova Senha WordPress">
        {resetModal && (
          <div className="space-y-4">
            <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
              ⚠️ Anote a nova senha agora. Ela não será exibida novamente.
            </p>
            <div>
              <label className="label">Usuário</label>
              <input readOnly className="input bg-gray-50" value={resetModal.username} />
            </div>
            <div>
              <label className="label">Nova Senha</label>
              <div className="flex gap-2">
                <input readOnly className="input bg-gray-50 font-mono" value={resetModal.newPassword} />
                <button className="btn-secondary btn-sm shrink-0"
                  onClick={() => { navigator.clipboard.writeText(resetModal.newPassword); addToast('Copiado!', 'success') }}>
                  📋
                </button>
              </div>
            </div>
            {resetModal.phone && (
              <button className="btn-whatsapp w-full justify-center"
                onClick={() => {
                  const loginLine = resetModal.loginUrl ? `\n🔗 Acesse: ${resetModal.loginUrl}` : ''
                  const msg = `Olá ${client.name}! Sua senha no portal da Esfera Arquitetura foi redefinida.${loginLine}\n\nUsuário: ${resetModal.username}\nNova senha: ${resetModal.newPassword}`
                  openWhatsApp(resetModal.phone, msg)
                }}>
                📱 Enviar por WhatsApp
              </button>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
