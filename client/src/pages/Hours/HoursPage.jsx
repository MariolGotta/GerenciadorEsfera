import { useState, useEffect, useCallback } from 'react'
import api from '../../api'
import { emOrdemAlfabetica } from '../../utils/mascaras'

const ETAPAS_LISTA = [
  'Anteprojeto',
  'Projeto Arquitetônico',
  'Projeto Estrutural',
  'Projeto Hidrossanitário',
  'Projeto Elétrico',
  'Compatibilização',
  'Regularização',
  'Visita Técnica',
  'Reunião',
  'Administrativo',
  'Projeto de Condomínio',
  'Projeto de Prefeitura',
  'Projeto de Obra',
  'Placa de Obra',
  'Correção Projeto de Condomínio',
  'Correção Projeto de Prefeitura',
  'Levantamento de Projeto',
  'Memorial Descritivo de Design de Interiores',
  'Projeto de Design de Interiores',
  'Outros'
]

const DEPARTAMENTOS_LISTA = [
  'Departamento de Arquitetura',
  'Departamento de Design de Interiores',
  'Departamento de Ambientação',
  'Departamento de Projetos e Obras'
]

// Listas dos campos Etapa/atividade e Departamento em ordem alfabética
const ETAPAS = emOrdemAlfabetica(ETAPAS_LISTA)
const DEPARTAMENTOS = emOrdemAlfabetica(DEPARTAMENTOS_LISTA)

function calcHours(start, end) {
  if (!start || !end) return null
  const toMins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  let s = toMins(start), e = toMins(end)
  if (e <= s) e += 24 * 60
  return Math.round((e - s) / 60 * 100) / 100
}

const todayStr = () => new Date().toISOString().slice(0, 10)
const fmtDate  = d => d ? d.split('-').reverse().join('/') : '—'
const fmtH     = h => (h != null && h !== undefined) ? Number(h).toFixed(2) : '—'

const emptyForm = () => ({
  date: todayStr(), client_id: '', etapa: '', department: '', description: '', start_time: '', end_time: ''
})

export default function HoursPage({ addToast, currentUser }) {
  const [tab,        setTab]        = useState('apontamentos')
  const [entries,    setEntries]    = useState([])
  const [clients,    setClients]    = useState([])
  const [summary,    setSummary]    = useState(null)
  const [form,       setForm]       = useState(emptyForm())
  const [editId,     setEditId]     = useState(null)
  const [loading,    setLoading]    = useState(false)
  const [saving,     setSaving]     = useState(false)
  const [qEdit,      setQEdit]      = useState(null)
  const [qForm,      setQForm]      = useState({ etapa: '', department: '' })
  const [qSaving,    setQSaving]    = useState(false)

  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'owner'
  const preview = calcHours(form.start_time, form.end_time)

  const loadEntries = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api.get('/time')
      setEntries(r.data)
    } catch (e) { addToast(e.message, 'error') }
    finally { setLoading(false) }
  }, [addToast])

  const loadReport = useCallback(async () => {
    if (!isAdmin) return
    try {
      const r = await api.get('/time/summary')
      setSummary(r.data)
    } catch (e) { addToast(e.message, 'error') }
  }, [isAdmin, addToast])

  useEffect(() => {
    api.get('/clients').then(r => setClients(r.data)).catch(() => {})
    loadEntries()
  }, [loadEntries])

  useEffect(() => {
    if (tab === 'relatorio' && isAdmin && !summary) loadReport()
  }, [tab, isAdmin, summary, loadReport])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      if (editId) {
        await api.put(`/time/${editId}`, form)
        addToast('Apontamento atualizado!', 'success')
        setEditId(null)
      } else {
        await api.post('/time', form)
        addToast('Horas registradas!', 'success')
      }
      setForm(emptyForm())
      await loadEntries()
      if (summary) { setSummary(null); if (tab === 'relatorio') loadReport() }
    } catch (err) { addToast(err.message, 'error') }
    finally { setSaving(false) }
  }

  const handleEdit = (entry) => {
    setEditId(entry.id)
    setForm({
      date:        entry.date        || todayStr(),
      client_id:   entry.client_id   || '',
      etapa:       entry.etapa       || '',
      department:  entry.department  || '',
      description: entry.description || '',
      start_time:  entry.start_time  || '',
      end_time:    entry.end_time    || ''
    })
    setTab('apontamentos')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleDelete = async (id) => {
    if (!confirm('Excluir este apontamento?')) return
    try {
      await api.delete(`/time/${id}`)
      addToast('Apontamento excluído.', 'success')
      await loadEntries()
      if (summary) { setSummary(null); if (tab === 'relatorio') loadReport() }
    } catch (err) { addToast(err.message, 'error') }
  }

  const cancelEdit = () => { setEditId(null); setForm(emptyForm()) }

  const openQuickEdit = (entry) => {
    setQEdit(entry)
    setQForm({ etapa: entry.etapa || '', department: entry.department || '' })
  }

  const saveQuickEdit = async () => {
    setQSaving(true)
    try {
      await api.put(`/time/${qEdit.id}`, {
        date:        qEdit.date,
        client_id:   qEdit.client_id,
        etapa:       qForm.etapa,
        department:  qForm.department,
        description: qEdit.description,
        start_time:  qEdit.start_time,
        end_time:    qEdit.end_time,
      })
      addToast('Etapa/Departamento corrigidos!', 'success')
      setQEdit(null)
      await loadEntries()
      if (summary) { setSummary(null); if (tab === 'relatorio') loadReport() }
    } catch (err) { addToast(err.message, 'error') }
    finally { setQSaving(false) }
  }

  const totalOwn = entries.reduce((s, e) => s + (e.hours || 0), 0)

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Horas Trabalhadas</h1>
        <p className="text-sm text-gray-500 mt-1">Registre as horas dedicadas a cada projeto e atividade</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 bg-gray-100 rounded-lg p-1 w-fit">
        <button onClick={() => setTab('apontamentos')}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-all
            ${tab === 'apontamentos' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}>
          ⏱️ Apontamentos
        </button>
        {isAdmin && (
          <button onClick={() => setTab('relatorio')}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-all
              ${tab === 'relatorio' ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'}`}>
            📊 Relatório
          </button>
        )}
      </div>

      {/* ── APONTAMENTOS ── */}
      {tab === 'apontamentos' && (
        <div className="space-y-6">

          {/* Formulário */}
          <div className="card">
            <div className="card-header">
              <h2 className="font-semibold text-gray-700">
                {isAdmin && editId ? '✏️ Editar Apontamento' : '+ Novo Apontamento'}
              </h2>
              {isAdmin && editId && (
                <button onClick={cancelEdit} className="btn-secondary btn-sm">Cancelar edição</button>
              )}
            </div>
            <form onSubmit={handleSubmit} className="card-body">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className="label">Data *</label>
                  <input type="date" className="input" value={form.date}
                    onChange={e => set('date', e.target.value)} required />
                </div>
                <div>
                  <label className="label">Projeto / Cliente</label>
                  <select className="input" value={form.client_id}
                    onChange={e => set('client_id', e.target.value)}>
                    <option value="">Selecione um cliente...</option>
                    {emOrdemAlfabetica(clients, c => c.name).map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Etapa / Atividade</label>
                  <select className="input" value={form.etapa}
                    onChange={e => set('etapa', e.target.value)}>
                    <option value="">Selecione...</option>
                    {ETAPAS.map(et => <option key={et} value={et}>{et}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Departamento</label>
                  <select className="input" value={form.department}
                    onChange={e => set('department', e.target.value)}>
                    <option value="">Selecione...</option>
                    {DEPARTAMENTOS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label className="label">Descrição da Atividade</label>
                  <input className="input" value={form.description}
                    onChange={e => set('description', e.target.value)}
                    placeholder="Descreva o que foi feito..." />
                </div>
                <div>
                  <label className="label">Hora Início *</label>
                  <input type="time" className="input" value={form.start_time}
                    onChange={e => set('start_time', e.target.value)} required />
                </div>
                <div>
                  <label className="label">Hora Fim *</label>
                  <input type="time" className="input" value={form.end_time}
                    onChange={e => set('end_time', e.target.value)} required />
                </div>
                <div>
                  <label className="label">Horas Calculadas</label>
                  <div className={`input bg-gray-50 font-mono font-semibold
                    ${preview != null ? 'text-esfera-700' : 'text-gray-400'}`}>
                    {preview != null ? `${fmtH(preview)}h` : '—'}
                  </div>
                </div>
              </div>
              <div className="flex justify-end mt-4">
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Salvando...' : (editId ? 'Salvar Alterações' : 'Registrar Horas')}
                </button>
              </div>
            </form>
          </div>

          {/* Tabela de apontamentos */}
          <div className="card">
            <div className="card-header">
              <h2 className="font-semibold text-gray-700">
                {isAdmin ? 'Todos os Apontamentos' : 'Meus Apontamentos'}
              </h2>
              <button onClick={loadEntries} className="btn-secondary btn-sm">🔄</button>
            </div>
            <div className="overflow-x-auto">
              {loading ? (
                <div className="p-8 text-center text-gray-400">Carregando...</div>
              ) : entries.length === 0 ? (
                <div className="p-8 text-center text-gray-400">Nenhum apontamento registrado.</div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide border-b border-gray-200">
                      <th className="px-4 py-3 text-left">Data</th>
                      {isAdmin && <th className="px-4 py-3 text-left">Colaborador</th>}
                      <th className="px-4 py-3 text-left">Projeto</th>
                      <th className="px-4 py-3 text-left">Etapa</th>
                      <th className="px-4 py-3 text-left">Departamento</th>
                      <th className="px-4 py-3 text-left">Descrição</th>
                      <th className="px-4 py-3 text-center">Início</th>
                      <th className="px-4 py-3 text-center">Fim</th>
                      <th className="px-4 py-3 text-right">Horas</th>
                      {isAdmin && <th className="px-4 py-3 w-20"></th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {entries.map(e => (
                      <tr key={e.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">{fmtDate(e.date)}</td>
                        {isAdmin && <td className="px-4 py-3 whitespace-nowrap font-medium">{e.user_name}</td>}
                        <td className="px-4 py-3 max-w-[160px] truncate">{e.client_name || <span className="text-gray-400">—</span>}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{e.etapa || <span className="text-gray-400">—</span>}</td>
                        <td className="px-4 py-3 max-w-[160px] truncate">{e.department || <span className="text-gray-400">—</span>}</td>
                        <td className="px-4 py-3 max-w-[200px] truncate text-gray-600">{e.description || <span className="text-gray-400">—</span>}</td>
                        <td className="px-4 py-3 text-center font-mono">{e.start_time || '—'}</td>
                        <td className="px-4 py-3 text-center font-mono">{e.end_time   || '—'}</td>
                        <td className="px-4 py-3 text-right font-semibold font-mono text-esfera-700">{fmtH(e.hours)}</td>
                        <td className="px-4 py-3">
                          {isAdmin && (
                            <div className="flex gap-1 justify-end">
                              <button
                                onClick={() => openQuickEdit(e)}
                                title="Corrigir etapa e departamento"
                                className="btn-secondary btn-sm px-2 text-xs">
                                📋 Corrigir
                              </button>
                              <button onClick={() => handleEdit(e)}
                                title="Editar apontamento completo"
                                className="btn-secondary btn-sm px-2">✏️</button>
                              <button onClick={() => handleDelete(e.id)}
                                className="btn-danger btn-sm px-2">🗑️</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gray-50 border-t-2 border-gray-200 font-semibold text-sm">
                      <td colSpan={isAdmin ? 8 : 7} className="px-4 py-3 text-right">Total</td>
                      <td className="px-4 py-3 text-right font-mono text-esfera-700">{fmtH(totalOwn)}</td>
                      {isAdmin && <td></td>}
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── RELATÓRIO (admin) ── */}
      {tab === 'relatorio' && isAdmin && (
        <div className="space-y-6">
          {!summary ? (
            <div className="card p-8 text-center text-gray-400">⏳ Carregando relatório...</div>
          ) : (
            <>
              {/* Sumários lado a lado */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

                {/* Por colaborador */}
                <div className="card overflow-hidden">
                  <div className="px-4 py-3 font-semibold text-white text-sm"
                    style={{ background: '#1f3864' }}>
                    Resumo de Horas por Colaborador
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-white uppercase"
                        style={{ background: '#2e4a7a' }}>
                        <th className="px-4 py-2 text-left">Colaborador</th>
                        <th className="px-4 py-2 text-right">Total de Horas</th>
                        <th className="px-4 py-2 text-right">% do Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {summary.byCollaborator.map((row, i) => {
                        const pct = summary.total > 0 ? (row.total_hours / summary.total * 100) : 0
                        return (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="px-4 py-2">{row.user_name}</td>
                            <td className="px-4 py-2 text-right font-mono">{fmtH(row.total_hours)}</td>
                            <td className="px-4 py-2 text-right font-mono">{pct.toFixed(1)}%</td>
                          </tr>
                        )
                      })}
                      {summary.byCollaborator.length === 0 && (
                        <tr><td colSpan={3} className="px-4 py-4 text-center text-gray-400">Nenhum dado</td></tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-100 font-bold text-sm border-t-2 border-gray-300">
                        <td className="px-4 py-3">TOTAL GERAL</td>
                        <td className="px-4 py-3 text-right font-mono">{fmtH(summary.total)}</td>
                        <td className="px-4 py-3 text-right">100,0%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Por projeto */}
                <div className="card overflow-hidden">
                  <div className="px-4 py-3 font-semibold text-white text-sm"
                    style={{ background: '#1f3864' }}>
                    Resumo de Horas por Projeto
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-white uppercase"
                        style={{ background: '#2e4a7a' }}>
                        <th className="px-4 py-2 text-left">Projeto</th>
                        <th className="px-4 py-2 text-right">Total de Horas</th>
                        <th className="px-4 py-2 text-right">% do Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {summary.byProject.map((row, i) => {
                        const pct = summary.total > 0 ? (row.total_hours / summary.total * 100) : 0
                        return (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="px-4 py-2">{row.project_name}</td>
                            <td className="px-4 py-2 text-right font-mono">{fmtH(row.total_hours)}</td>
                            <td className="px-4 py-2 text-right font-mono">{pct.toFixed(1)}%</td>
                          </tr>
                        )
                      })}
                      {summary.byProject.length === 0 && (
                        <tr><td colSpan={3} className="px-4 py-4 text-center text-gray-400">Nenhum dado</td></tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-100 font-bold text-sm border-t-2 border-gray-300">
                        <td className="px-4 py-3">TOTAL GERAL</td>
                        <td className="px-4 py-3 text-right font-mono">{fmtH(summary.total)}</td>
                        <td className="px-4 py-3 text-right">100,0%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Por departamento */}
                <div className="card overflow-hidden">
                  <div className="px-4 py-3 font-semibold text-white text-sm"
                    style={{ background: '#1f3864' }}>
                    Resumo de Horas por Departamento
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-white uppercase"
                        style={{ background: '#2e4a7a' }}>
                        <th className="px-4 py-2 text-left">Departamento</th>
                        <th className="px-4 py-2 text-right">Total de Horas</th>
                        <th className="px-4 py-2 text-right">% do Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(summary.byDepartment || []).map((row, i) => {
                        const pct = summary.total > 0 ? (row.total_hours / summary.total * 100) : 0
                        return (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="px-4 py-2">{row.department}</td>
                            <td className="px-4 py-2 text-right font-mono">{fmtH(row.total_hours)}</td>
                            <td className="px-4 py-2 text-right font-mono">{pct.toFixed(1)}%</td>
                          </tr>
                        )
                      })}
                      {(!summary.byDepartment || summary.byDepartment.length === 0) && (
                        <tr><td colSpan={3} className="px-4 py-4 text-center text-gray-400">Nenhum dado</td></tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-100 font-bold text-sm border-t-2 border-gray-300">
                        <td className="px-4 py-3">TOTAL GERAL</td>
                        <td className="px-4 py-3 text-right font-mono">{fmtH(summary.total)}</td>
                        <td className="px-4 py-3 text-right">100,0%</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Tabela completa */}
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3"
                  style={{ background: '#1f3864' }}>
                  <span className="font-semibold text-white text-sm">
                    Apontamento de Horas Trabalhadas — Equipe de Arquitetura
                  </span>
                  <button onClick={loadReport} className="btn-secondary btn-sm text-xs">🔄 Atualizar</button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-white uppercase"
                        style={{ background: '#2e4a7a' }}>
                        <th className="px-4 py-2 text-left">Data</th>
                        <th className="px-4 py-2 text-left">Colaborador</th>
                        <th className="px-4 py-2 text-left">Projeto</th>
                        <th className="px-4 py-2 text-left">Etapa</th>
                        <th className="px-4 py-2 text-left">Departamento</th>
                        <th className="px-4 py-2 text-left">Descrição</th>
                        <th className="px-4 py-2 text-center">Início</th>
                        <th className="px-4 py-2 text-center">Fim</th>
                        <th className="px-4 py-2 text-right">Horas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {entries.map(e => (
                        <tr key={e.id} className="hover:bg-gray-50">
                          <td className="px-4 py-2 whitespace-nowrap">{fmtDate(e.date)}</td>
                          <td className="px-4 py-2 font-medium whitespace-nowrap">{e.user_name}</td>
                          <td className="px-4 py-2 max-w-[140px] truncate">{e.client_name || '—'}</td>
                          <td className="px-4 py-2 whitespace-nowrap">{e.etapa || '—'}</td>
                          <td className="px-4 py-2 max-w-[140px] truncate">{e.department || '—'}</td>
                          <td className="px-4 py-2 max-w-[180px] truncate text-gray-600">{e.description || '—'}</td>
                          <td className="px-4 py-2 text-center font-mono">{e.start_time || '—'}</td>
                          <td className="px-4 py-2 text-center font-mono">{e.end_time   || '—'}</td>
                          <td className="px-4 py-2 text-right font-semibold font-mono">{fmtH(e.hours)}</td>
                        </tr>
                      ))}
                      {entries.length === 0 && (
                        <tr><td colSpan={9} className="px-4 py-8 text-center text-gray-400">Nenhum apontamento registrado.</td></tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-gray-100 font-bold text-sm border-t-2 border-gray-300">
                        <td colSpan={8} className="px-4 py-3 text-right">TOTAL GERAL</td>
                        <td className="px-4 py-3 text-right font-mono">{fmtH(summary.total)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
      {/* Modal: corrigir etapa / departamento */}
      {qEdit && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-1">Corrigir Etapa / Departamento</h2>
            <p className="text-sm text-gray-500 mb-4">
              <strong>{qEdit.user_name}</strong> — {fmtDate(qEdit.date)}
              {qEdit.client_name ? ` — ${qEdit.client_name}` : ''}
            </p>
            <div className="space-y-4">
              <div>
                <label className="label">Etapa / Atividade</label>
                <select className="input" value={qForm.etapa} autoFocus
                  onChange={e => setQForm(f => ({ ...f, etapa: e.target.value }))}>
                  <option value="">Selecione...</option>
                  {ETAPAS.map(et => <option key={et} value={et}>{et}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Departamento</label>
                <select className="input" value={qForm.department}
                  onChange={e => setQForm(f => ({ ...f, department: e.target.value }))}>
                  <option value="">Selecione...</option>
                  {DEPARTAMENTOS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>
            <div className="flex gap-3 justify-end mt-6">
              <button onClick={() => setQEdit(null)} className="btn-secondary">Cancelar</button>
              <button onClick={saveQuickEdit} className="btn-primary" disabled={qSaving}>
                {qSaving ? '⏳ Salvando...' : 'Salvar correção'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
