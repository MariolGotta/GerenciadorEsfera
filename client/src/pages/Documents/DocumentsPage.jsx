import { useState, useEffect } from 'react'
import api from '../../api'

const PROJECT_TYPES = [
  'Residencial', 'Comercial', 'Regularização', 'Design de Interiores',
  'Projeto Arquitetônico', 'Projeto Estrutural', 'Reforma', 'Outros'
]

const TYPE_LABELS = {
  contract: { icon: '📝', label: 'Contrato' },
  requirement_prefeitura: { icon: '🏛️', label: 'Req. Prefeitura' },
  requirement_condominio: { icon: '🏢', label: 'Req. Condomínio' },
  upload: { icon: '📎', label: 'Arquivo' },
  photo: { icon: '📷', label: 'Foto' }
}

const EMPTY_FORM = {
  name: '', rg: '', cpf_cnpj: '', email: '', phone: '', project_type: '', notes: '',
  rua: '', num: '', bairro: '', cidade: '', estado: '', cep: '', loteamento: '',
  rua_obra: '', num_obra: '', bairro_obra: '', cidade_obra: '', estado_obra: '',
  cep_obra: '', loteamento_obra: '', lote: '', quadra: '', quarteirao: '', zona: ''
}

export default function DocumentsPage({ addToast }) {
  const [clients, setClients] = useState([])
  const [selectedClientId, setSelectedClientId] = useState('')
  const [docs, setDocs] = useState([])
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [savingClient, setSavingClient] = useState(false)
  const [templates, setTemplates] = useState([])
  const [editForm, setEditForm] = useState(EMPTY_FORM)
  const [genExtra, setGenExtra] = useState({ art: '', telha: '', via: '' })

  useEffect(() => {
    api.get('/clients').then(r => setClients(r.data)).catch(() => {})
    api.get('/docs/templates').then(r => setTemplates(r.data)).catch(() => {})
  }, [])

  useEffect(() => {
    if (!selectedClientId) { setDocs([]); setEditForm(EMPTY_FORM); return }
    loadDocs()
    api.get(`/clients/${selectedClientId}`)
      .then(r => setEditForm({ ...EMPTY_FORM, ...r.data }))
      .catch(() => {})
  }, [selectedClientId])

  const loadDocs = async () => {
    setLoading(true)
    try {
      const r = await api.get(`/clients/${selectedClientId}/documents`)
      setDocs(r.data)
    } catch (e) { addToast(e.message, 'error') }
    finally { setLoading(false) }
  }

  const saveClient = async () => {
    setSavingClient(true)
    try {
      await api.put(`/clients/${selectedClientId}`, editForm)
      setClients(prev => prev.map(c => String(c.id) === String(selectedClientId) ? { ...c, ...editForm } : c))
      addToast('Dados do cliente atualizados!', 'success')
    } catch (e) { addToast(e.message, 'error') }
    finally { setSavingClient(false) }
  }

  const toggleContractSigned = async () => {
    const newVal = editForm.contract_signed ? 0 : 1
    try {
      await api.put(`/clients/${selectedClientId}`, { ...editForm, contract_signed: newVal })
      setEditForm(f => ({ ...f, contract_signed: newVal }))
      setClients(prev => prev.map(c => String(c.id) === String(selectedClientId) ? { ...c, contract_signed: newVal } : c))
      addToast(newVal ? 'Contrato marcado como assinado!' : 'Contrato marcado como pendente.', 'success')
    } catch (e) { addToast(e.message, 'error') }
  }

  const deleteDoc = async (doc) => {
    if (!window.confirm(`Excluir "${doc.file_name}"? Esta ação não pode ser desfeita.`)) return
    try {
      await api.delete(`/docs/${doc.id}`)
      setDocs(prev => prev.filter(d => d.id !== doc.id))
      addToast('Documento excluído.', 'success')
    } catch (e) { addToast(e.message, 'error') }
  }

  const generateDoc = async (templateFile, templateName) => {
    setGenerating(true)
    try {
      const r = await api.post(`/docs/generate/${selectedClientId}`, {
        templateFile,
        ...genExtra
      })
      addToast(`${templateName} gerado!`, 'success')
      window.open(`/api/docs/download/${encodeURIComponent(r.data.fileName)}?token=${encodeURIComponent(localStorage.getItem('esfera_token') || '')}`, '_blank')
      loadDocs()
    } catch (e) { addToast(e.message, 'error') }
    finally { setGenerating(false) }
  }

  const uploadFiles = async (e, type) => {
    const files = e.target.files
    if (!files.length) return
    setUploading(true)
    try {
      const fd = new FormData()
      Array.from(files).forEach(f => fd.append('files', f))
      fd.append('type', type)
      await api.post(`/wp/upload/${selectedClientId}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      addToast(`${files.length} arquivo(s) enviado(s) para o WordPress!`, 'success')
      loadDocs()
    } catch (e) { addToast(e.message, 'error') }
    finally { setUploading(false); e.target.value = '' }
  }

  const set = (k, v) => setEditForm(f => ({ ...f, [k]: v }))
  const photos = docs.filter(d => d.type === 'photo')
  const otherDocs = docs.filter(d => d.type !== 'photo')

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Documentos</h1>
        <p className="text-sm text-gray-500 mt-1">Gere contratos, requerimentos e gerencie arquivos por cliente</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* ── Coluna esquerda ── */}
        <div className="lg:col-span-1 space-y-4">
          {/* Seletor de cliente */}
          <div className="card">
            <div className="card-header"><h2 className="font-semibold text-gray-700">Selecionar Cliente</h2></div>
            <div className="card-body">
              <select className="input" value={selectedClientId}
                onChange={e => setSelectedClientId(e.target.value)}>
                <option value="">Escolha um cliente...</option>
                {clients
                  .slice().sort((a, b) => a.name.localeCompare(b.name))
                  .map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {selectedClientId && (<>
            {/* Gerar documentos */}
            <div className="card">
              <div className="card-header"><h2 className="font-semibold text-gray-700">Gerar Documento</h2></div>
              <div className="card-body flex flex-col gap-2">
                {templates.length === 0
                  ? <p className="text-xs text-gray-400">Nenhum template .docx em templates/</p>
                  : templates.map(t => (
                      <button key={t.file} className="btn-secondary w-full justify-center"
                        onClick={() => generateDoc(t.file, t.name)} disabled={generating}>
                        {generating ? '⏳' : '📄'} {t.name}
                      </button>
                    ))
                }
              </div>
            </div>

            {/* Enviar para WordPress */}
            <div className="card">
              <div className="card-header"><h2 className="font-semibold text-gray-700">Enviar para WordPress</h2></div>
              <div className="card-body flex flex-col gap-2">
                <label className="btn-secondary w-full justify-center cursor-pointer">
                  📎 Enviar Arquivo
                  <input type="file" multiple className="hidden"
                    onChange={e => uploadFiles(e, 'upload')} disabled={uploading} />
                </label>
                <label className="btn-secondary w-full justify-center cursor-pointer">
                  📷 Enviar Fotos
                  <input type="file" multiple accept="image/*" className="hidden"
                    onChange={e => uploadFiles(e, 'photo')} disabled={uploading} />
                </label>
                {uploading && <p className="text-xs text-gray-400 text-center">⏳ Enviando...</p>}
              </div>
            </div>
          </>)}
        </div>

        {/* ── Coluna direita ── */}
        <div className="lg:col-span-3 space-y-4">
          {!selectedClientId ? (
            <div className="card p-12 text-center text-gray-400">
              <div className="text-5xl mb-3">📁</div>
              <p className="font-medium text-gray-500">Selecione um cliente para ver e editar seus dados</p>
            </div>
          ) : (
            <>
              {/* Dados do cliente — editável */}
              <div className="card">
                <div className="card-header">
                  <h2 className="font-semibold text-gray-700">Dados do Cliente</h2>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={toggleContractSigned}
                      className={`btn-sm px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        editForm.contract_signed
                          ? 'bg-green-100 text-green-700 hover:bg-green-200'
                          : 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200'
                      }`}
                    >
                      {editForm.contract_signed ? '✓ Contrato assinado' : '⏳ Contrato pendente'}
                    </button>
                    <button onClick={saveClient} className="btn-primary btn-sm" disabled={savingClient}>
                      {savingClient ? '⏳ Salvando...' : '💾 Salvar'}
                    </button>
                  </div>
                </div>
                <div className="card-body space-y-6">

                  {/* Dados pessoais */}
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Dados Pessoais</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="md:col-span-2">
                        <label className="label">Nome Completo</label>
                        <input className="input" value={editForm.name}
                          onChange={e => set('name', e.target.value)} placeholder="Nome completo" />
                      </div>
                      <div>
                        <label className="label">RG</label>
                        <input className="input" value={editForm.rg}
                          onChange={e => set('rg', e.target.value)} placeholder="00.000.000-0" />
                      </div>
                      <div>
                        <label className="label">CPF / CNPJ</label>
                        <input className="input" value={editForm.cpf_cnpj}
                          onChange={e => set('cpf_cnpj', e.target.value)} placeholder="000.000.000-00" />
                      </div>
                      <div>
                        <label className="label">E-mail</label>
                        <input className="input" type="email" value={editForm.email}
                          onChange={e => set('email', e.target.value)} placeholder="cliente@email.com" />
                      </div>
                      <div>
                        <label className="label">Telefone / WhatsApp</label>
                        <input className="input" value={editForm.phone}
                          onChange={e => set('phone', e.target.value)} placeholder="(11) 99999-9999" />
                      </div>
                    </div>
                  </div>

                  {/* Projeto */}
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Projeto</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="label">Tipo de Projeto</label>
                        <select className="input" value={editForm.project_type}
                          onChange={e => set('project_type', e.target.value)}>
                          <option value="">Selecione...</option>
                          {PROJECT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="label">Observações</label>
                        <textarea className="input resize-none" rows={2} value={editForm.notes}
                          onChange={e => set('notes', e.target.value)}
                          placeholder="Informações adicionais" />
                      </div>
                    </div>
                  </div>

                  {/* Endereço residencial */}
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Endereço Residencial</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2">
                        <label className="label">Rua / Logradouro</label>
                        <input className="input" value={editForm.rua}
                          onChange={e => set('rua', e.target.value)} placeholder="Rua, Avenida..." />
                      </div>
                      <div>
                        <label className="label">Número</label>
                        <input className="input" value={editForm.num}
                          onChange={e => set('num', e.target.value)} placeholder="123" />
                      </div>
                      <div>
                        <label className="label">Bairro</label>
                        <input className="input" value={editForm.bairro}
                          onChange={e => set('bairro', e.target.value)} placeholder="Bairro" />
                      </div>
                      <div>
                        <label className="label">CEP</label>
                        <input className="input" value={editForm.cep}
                          onChange={e => set('cep', e.target.value)} placeholder="00000-000" />
                      </div>
                      <div>
                        <label className="label">Cidade</label>
                        <input className="input" value={editForm.cidade}
                          onChange={e => set('cidade', e.target.value)} placeholder="Cidade" />
                      </div>
                      <div>
                        <label className="label">Estado</label>
                        <input className="input" value={editForm.estado}
                          onChange={e => set('estado', e.target.value)} placeholder="SP" maxLength={2} />
                      </div>
                      <div>
                        <label className="label">Loteamento</label>
                        <input className="input" value={editForm.loteamento}
                          onChange={e => set('loteamento', e.target.value)} placeholder="Nome do loteamento" />
                      </div>
                    </div>
                  </div>

                  {/* Endereço da obra */}
                  <div>
                    <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Endereço da Obra</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2">
                        <label className="label">Rua / Logradouro</label>
                        <input className="input" value={editForm.rua_obra}
                          onChange={e => set('rua_obra', e.target.value)} placeholder="Rua, Avenida..." />
                      </div>
                      <div>
                        <label className="label">Número</label>
                        <input className="input" value={editForm.num_obra}
                          onChange={e => set('num_obra', e.target.value)} placeholder="123" />
                      </div>
                      <div>
                        <label className="label">Bairro</label>
                        <input className="input" value={editForm.bairro_obra}
                          onChange={e => set('bairro_obra', e.target.value)} placeholder="Bairro" />
                      </div>
                      <div>
                        <label className="label">CEP</label>
                        <input className="input" value={editForm.cep_obra}
                          onChange={e => set('cep_obra', e.target.value)} placeholder="00000-000" />
                      </div>
                      <div>
                        <label className="label">Cidade</label>
                        <input className="input" value={editForm.cidade_obra}
                          onChange={e => set('cidade_obra', e.target.value)} placeholder="Cidade" />
                      </div>
                      <div>
                        <label className="label">Estado</label>
                        <input className="input" value={editForm.estado_obra}
                          onChange={e => set('estado_obra', e.target.value)} placeholder="SP" maxLength={2} />
                      </div>
                      <div>
                        <label className="label">Loteamento</label>
                        <input className="input" value={editForm.loteamento_obra}
                          onChange={e => set('loteamento_obra', e.target.value)} placeholder="Nome do loteamento" />
                      </div>
                      <div>
                        <label className="label">Lote</label>
                        <input className="input" value={editForm.lote}
                          onChange={e => set('lote', e.target.value)} placeholder="00" />
                      </div>
                      <div>
                        <label className="label">Quadra</label>
                        <input className="input" value={editForm.quadra}
                          onChange={e => set('quadra', e.target.value)} placeholder="00" />
                      </div>
                      <div>
                        <label className="label">Quarteirão</label>
                        <input className="input" value={editForm.quarteirao}
                          onChange={e => set('quarteirao', e.target.value)} placeholder="00" />
                      </div>
                      <div>
                        <label className="label">Zona</label>
                        <input className="input" value={editForm.zona}
                          onChange={e => set('zona', e.target.value)} placeholder="Ex: ZR2, Zona Urbana..." />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-t">
                    <button onClick={saveClient} className="btn-primary" disabled={savingClient}>
                      {savingClient ? '⏳ Salvando...' : '💾 Salvar Alterações'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Campos extras do documento */}
              <div className="card">
                <div className="card-header">
                  <h2 className="font-semibold text-gray-700">Campos do Documento</h2>
                  <span className="text-xs text-gray-400">Inseridos automaticamente ao gerar</span>
                </div>
                <div className="card-body">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="label">ART</label>
                      <input className="input" value={genExtra.art}
                        onChange={e => setGenExtra(p => ({ ...p, art: e.target.value }))}
                        placeholder="Número da ART" />
                    </div>
                    <div>
                      <label className="label">Tipo de Telha</label>
                      <input className="input" value={genExtra.telha}
                        onChange={e => setGenExtra(p => ({ ...p, telha: e.target.value }))}
                        placeholder="Ex: Cerâmica, Metálica..." />
                    </div>
                    <div>
                      <label className="label">Via</label>
                      <input className="input" value={genExtra.via}
                        onChange={e => setGenExtra(p => ({ ...p, via: e.target.value }))}
                        placeholder="1ª via, 2ª via..." />
                    </div>
                  </div>
                </div>
              </div>

              {/* Lista de documentos */}
              {loading ? (
                <div className="card p-8 text-center text-gray-400">⏳ Carregando documentos...</div>
              ) : (<>
                {otherDocs.length > 0 && (
                  <div className="card">
                    <div className="card-header">
                      <h2 className="font-semibold text-gray-700">Documentos ({otherDocs.length})</h2>
                    </div>
                    <div className="card-body space-y-2">
                      {otherDocs.map(d => {
                        const meta = TYPE_LABELS[d.type] || { icon: '📄', label: d.type }
                        return (
                          <div key={d.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                            <span>{meta.icon}</span>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-800 truncate">{d.file_name}</p>
                              <p className="text-xs text-gray-400">{meta.label} · {d.uploaded_at?.substring(0, 16)}</p>
                            </div>
                            <div className="flex gap-2 shrink-0">
                              {d.wp_url && (
                                <a href={d.wp_url} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                                  🔗 Site
                                </a>
                              )}
                              {d.file_path && (
                                <a href={`/api/docs/download/${encodeURIComponent(d.file_name)}?token=${encodeURIComponent(localStorage.getItem('esfera_token') || '')}`} download className="btn-secondary btn-sm">
                                  ⬇️ Baixar
                                </a>
                              )}
                              <button onClick={() => deleteDoc(d)} className="btn-sm px-2 py-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Excluir documento">
                                🗑️
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {photos.length > 0 && (
                  <div className="card">
                    <div className="card-header">
                      <h2 className="font-semibold text-gray-700">Fotos do Projeto ({photos.length})</h2>
                    </div>
                    <div className="card-body">
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {photos.map(p => (
                          <a key={p.id} href={p.wp_url || '#'} target="_blank" rel="noopener noreferrer"
                            className="aspect-square rounded-lg overflow-hidden bg-gray-100 hover:opacity-90 transition-opacity">
                            {p.wp_url
                              ? <img src={p.wp_url} alt={p.file_name} className="w-full h-full object-cover" loading="lazy" />
                              : <div className="w-full h-full flex items-center justify-center text-gray-400 text-2xl">📷</div>
                            }
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {docs.length === 0 && (
                  <div className="card p-10 text-center text-gray-400">
                    <div className="text-4xl mb-2">📭</div>
                    <p className="font-medium text-gray-500">Nenhum documento gerado ainda.</p>
                    <p className="text-sm mt-1">Use os botões à esquerda para gerar ou enviar arquivos.</p>
                  </div>
                )}
              </>)}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
