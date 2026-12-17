import { useState, useEffect } from 'react'
import api from '../../api'
import Modal from '../../components/Modal'

const ROLE_LABEL = { owner: 'Owner', admin: 'Administrador', employee: 'Funcionário' }
const ROLE_BADGE = { owner: 'badge-purple', admin: 'badge-blue', employee: 'badge-gray' }

export default function UsersPage({ addToast, currentUser }) {
  const podeEditarObras = currentUser?.role === 'admin' || currentUser?.role === 'owner'
  const [users, setUsers]       = useState([])
  const [loading, setLoading]   = useState(false)
  const [modal, setModal]       = useState(null)     // 'new' | 'edit' | 'password'
  const [selected, setSelected] = useState(null)     // user being edited
  const [tempPass, setTempPass] = useState('')       // senha temporária gerada

  // Form state
  const [form, setForm] = useState({ name: '', username: '', role: 'employee', obras_login: '' })
  const [newPassword, setNewPassword] = useState('')
  const [showNewPass, setShowNewPass] = useState(false)
  const [saving, setSaving] = useState(false)

  function generateRandom() {
    const chars = 'abcdefghijkmnpqrstuvwxyz23456789'
    return Array.from(crypto.getRandomValues(new Uint8Array(8)))
      .map(b => chars[b % chars.length]).join('')
  }

  const load = async () => {
    setLoading(true)
    try {
      const r = await api.get('/users')
      setUsers(r.data)
    } catch (e) { addToast(e.message, 'error') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  function openNew() {
    setForm({ name: '', username: '', role: 'employee', obras_login: '' })
    setTempPass('')
    setModal('new')
  }

  function openEdit(user) {
    setSelected(user)
    setForm({ name: user.name, username: user.username, role: user.role, obras_login: user.obras_login || '' })
    setNewPassword('')
    setShowNewPass(false)
    setModal('edit')
  }

  async function handleCreate() {
    if (!form.name || !form.username) { addToast('Preencha nome e usuário.', 'error'); return }
    setSaving(true)
    try {
      const payload = { name: form.name, username: form.username, role: form.role }
      if (podeEditarObras) payload.obras_login = form.obras_login // sem aparar: o servidor recusa espaços nas pontas
      const r = await api.post('/users', payload)
      setTempPass(r.data.tempPassword)
      setSelected(r.data)
      setModal('password')
      load()
    } catch (e) { addToast(e.message, 'error') }
    finally { setSaving(false) }
  }

  async function handleEdit() {
    if (newPassword && newPassword.length < 4) {
      addToast('Nova senha deve ter pelo menos 4 caracteres.', 'error'); return
    }
    setSaving(true)
    try {
      const payload = { name: form.name, role: form.role }
      if (podeEditarObras) payload.obras_login = form.obras_login // sem aparar: o servidor recusa espaços nas pontas
      if (newPassword) payload.password = newPassword
      await api.put(`/users/${selected.id}`, payload)
      addToast('Usuário atualizado!', 'success')
      if (newPassword) {
        setTempPass(newPassword)
        setModal('password')
      } else {
        setModal(null)
      }
      load()
    } catch (e) { addToast(e.message, 'error') }
    finally { setSaving(false) }
  }

  async function toggleActive(user) {
    try {
      await api.put(`/users/${user.id}`, { active: user.active ? 0 : 1 })
      addToast(`Usuário ${user.active ? 'desativado' : 'ativado'}.`, 'success')
      load()
    } catch (e) { addToast(e.message, 'error') }
  }

  async function resetPassword(user) {
    if (!confirm(`Gerar nova senha temporária para ${user.name}?`)) return
    try {
      const r = await api.post(`/users/${user.id}/reset-password`)
      setSelected(user)
      setTempPass(r.data.tempPassword)
      setModal('password')
    } catch (e) { addToast(e.message, 'error') }
  }

  async function deleteUser(user) {
    if (!confirm(`Excluir o usuário "${user.name}"? Esta ação não pode ser desfeita.`)) return
    try {
      await api.delete(`/users/${user.id}`)
      addToast('Usuário excluído.', 'success')
      load()
    } catch (e) { addToast(e.message, 'error') }
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Usuários</h1>
          <p className="text-sm text-gray-500 mt-1">Funcionários com acesso ao sistema</p>
        </div>
        <button onClick={openNew} className="btn-primary">
          + Novo Usuário
        </button>
      </div>

      {loading ? (
        <div className="card p-10 text-center text-gray-400">Carregando...</div>
      ) : (
        <div className="card">
          <div className="divide-y divide-gray-100">
            {users.map(user => (
              <div key={user.id} className="flex items-center gap-4 px-5 py-4">
                {/* Avatar */}
                <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                  <span className="text-amber-700 font-bold text-sm">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-gray-900">{user.name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      user.role === 'owner'  ? 'bg-purple-100 text-purple-700' :
                      user.role === 'admin'  ? 'bg-amber-100 text-amber-700'  :
                                               'bg-gray-100 text-gray-600'
                    }`}>
                      {ROLE_LABEL[user.role]}
                    </span>
                    {!user.active && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-medium">Inativo</span>
                    )}
                    {currentUser?.id === user.id && (
                      <span className="text-xs text-amber-600 font-medium">(você)</span>
                    )}
                  </div>
                  <p className="text-sm text-gray-400 mt-0.5">@{user.username}</p>
                </div>

                {/* Actions */}
                {currentUser?.id !== user.id && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => openEdit(user)} className="btn-secondary btn-sm">✏️ Editar</button>
                    <button onClick={() => resetPassword(user)} className="btn-secondary btn-sm">🔑 Senha</button>
                    <button
                      onClick={() => toggleActive(user)}
                      className={`btn-sm ${user.active ? 'btn-secondary' : 'btn-success'}`}>
                      {user.active ? 'Desativar' : 'Ativar'}
                    </button>
                    <button onClick={() => deleteUser(user)} className="btn-sm text-red-500 hover:text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors">
                      🗑️
                    </button>
                  </div>
                )}
              </div>
            ))}

            {users.length === 0 && (
              <div className="p-10 text-center text-gray-400">Nenhum usuário cadastrado.</div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Novo usuário */}
      <Modal isOpen={modal === 'new'} onClose={() => setModal(null)} title="Novo Usuário">
        <div className="space-y-4">
          <div>
            <label className="label">Nome completo</label>
            <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="Ex: João da Silva" autoFocus />
          </div>
          <div>
            <label className="label">Usuário (login)</label>
            <input className="input" value={form.username}
              onChange={e => setForm(f => ({ ...f, username: e.target.value.toLowerCase().replace(/\s/g, '') }))}
              placeholder="Ex: joao.silva" autoCapitalize="none" />
            <p className="text-xs text-gray-400 mt-1">Usado para entrar no sistema. Sem espaços.</p>
          </div>
          <div>
            <label className="label">Nível de acesso</label>
            <select className="input" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
              <option value="employee">Funcionário</option>
              <option value="admin">Administrador</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          {podeEditarObras && (
            <div>
              <label className="label">Login no Esfera Obras (vazio = sem acesso)</label>
              <input className="input font-mono" value={form.obras_login} maxLength={64}
                onChange={e => setForm(f => ({ ...f, obras_login: e.target.value }))}
                placeholder="Login do usuário no Esfera Obras" autoCapitalize="none" />
              <p className="text-xs text-gray-400 mt-1">Libera o botão "Obras" do menu para este usuário. O usuário tem que existir e estar ativo no Esfera Obras.</p>
            </div>
          )}
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
            Uma senha temporária será gerada automaticamente. Anote e repasse ao funcionário.
          </p>
          <button onClick={handleCreate} className="btn-primary w-full justify-center" disabled={saving}>
            {saving ? '⏳ Criando...' : 'Criar usuário'}
          </button>
        </div>
      </Modal>

      {/* Modal: Senha temporária */}
      <Modal isOpen={modal === 'password'} onClose={() => setModal(null)} title="Credenciais de Acesso">
        <div className="space-y-4">
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
            ⚠️ Anote agora. Essa senha não será exibida novamente.
          </p>
          <div>
            <label className="label">Usuário</label>
            <div className="flex gap-2">
              <input readOnly className="input bg-gray-50 font-mono" value={selected?.username || ''} />
              <button className="btn-secondary btn-sm shrink-0"
                onClick={() => { navigator.clipboard.writeText(selected?.username || ''); addToast('Copiado!', 'success') }}>
                📋
              </button>
            </div>
          </div>
          <div>
            <label className="label">Senha temporária</label>
            <div className="flex gap-2">
              <input readOnly className="input bg-gray-50 font-mono text-lg tracking-widest" value={tempPass} />
              <button className="btn-secondary btn-sm shrink-0"
                onClick={() => { navigator.clipboard.writeText(tempPass); addToast('Copiado!', 'success') }}>
                📋
              </button>
            </div>
          </div>
          <p className="text-xs text-gray-500">O funcionário poderá alterar a senha nas Configurações após o primeiro acesso.</p>
          <button onClick={() => setModal(null)} className="btn-primary w-full justify-center">Entendi</button>
        </div>
      </Modal>

      {/* Modal: Editar usuário */}
      <Modal isOpen={modal === 'edit'} onClose={() => setModal(null)} title="Editar Usuário">
        <div className="space-y-4">
          <div>
            <label className="label">Nome completo</label>
            <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} autoFocus />
          </div>
          <div>
            <label className="label">Usuário (login)</label>
            <input readOnly className="input bg-gray-50 font-mono" value={form.username} />
            <p className="text-xs text-gray-400 mt-1">O nome de usuário não pode ser alterado.</p>
          </div>
          <div>
            <label className="label">Nível de acesso</label>
            <select className="input" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
              <option value="employee">Funcionário</option>
              <option value="admin">Administrador</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          {podeEditarObras && (
            <div>
              <label className="label">Login no Esfera Obras (vazio = sem acesso)</label>
              <input className="input font-mono" value={form.obras_login} maxLength={64}
                onChange={e => setForm(f => ({ ...f, obras_login: e.target.value }))}
                placeholder="Login do usuário no Esfera Obras" autoCapitalize="none" />
              <p className="text-xs text-gray-400 mt-1">Libera o botão "Obras" do menu para este usuário. O usuário tem que existir e estar ativo no Esfera Obras.</p>
            </div>
          )}

          {/* Alterar senha */}
          <div className="border-t pt-4">
            <label className="label">Nova senha <span className="text-gray-400 font-normal">(opcional — deixe em branco para não alterar)</span></label>
            <div className="flex gap-2">
              <input
                className="input font-mono"
                type={showNewPass ? 'text' : 'password'}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="Digite ou gere uma senha..."
              />
              <button type="button" className="btn-secondary btn-sm shrink-0"
                onClick={() => setShowNewPass(s => !s)}>
                {showNewPass ? '🙈' : '👁️'}
              </button>
              <button type="button" className="btn-secondary btn-sm shrink-0"
                onClick={() => { const p = generateRandom(); setNewPassword(p); setShowNewPass(true) }}>
                🎲 Gerar
              </button>
            </div>
            {newPassword && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2 mt-2">
                Anote a senha antes de salvar — ela será exibida novamente na próxima tela.
              </p>
            )}
          </div>

          <button onClick={handleEdit} className="btn-primary w-full justify-center" disabled={saving}>
            {saving ? '⏳ Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
