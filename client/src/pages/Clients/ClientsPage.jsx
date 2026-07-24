import { useState, useEffect, useCallback } from 'react'
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom'
import api from '../../api'
import ClientList from './ClientList'
import ClientForm from './ClientForm'
import ClientDetail from './ClientDetail'

export default function ClientsPage({ addToast, currentUser }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [clients, setClients] = useState([])
  const [loading, setLoading] = useState(false)
  const [view, setView] = useState('list')   // 'list' | 'form' | 'detail'
  const [selected, setSelected] = useState(null)
  const [saving, setSaving] = useState(false)

  const loadClients = useCallback(async () => {
    setLoading(true)
    try {
      const res = await api.get('/clients')
      setClients(res.data)
    } catch (e) { addToast(e.message, 'error') }
    finally { setLoading(false) }
  }, [addToast])

  useEffect(() => { loadClients() }, [loadClients])

  // Abre perfil do cliente quando navegado via Kanban (state.openClientId)
  useEffect(() => {
    const openId = location.state?.openClientId
    if (!openId || clients.length === 0) return
    const found = clients.find(c => c.id === openId)
    if (found) {
      setSelected(found)
      setView('detail')
      navigate('/clientes', { replace: true, state: {} })
    }
  }, [clients, location.state])

  const handleNew = () => { setSelected(null); setView('form') }
  const handleSelect = (c) => { setSelected(c); setView('detail') }
  const handleEdit = () => setView('form')
  const handleBack = () => { setView('list'); setSelected(null) }

  const handleSave = async (data) => {
    setSaving(true)
    try {
      if (selected) {
        await api.put(`/clients/${selected.id}`, data)
        addToast('Cliente atualizado!', 'success')
      } else {
        const res = await api.post('/clients', data)

        addToast('Cliente cadastrado com sucesso!', 'success')
      }
      await loadClients()
      setView('list')
      setSelected(null)
    } catch (e) { addToast(e.message, 'error') }
    finally { setSaving(false) }
  }

  const handleDelete = async () => {
    try {
      await api.delete(`/clients/${selected.id}`)
      addToast('Cliente excluído.', 'success')
      await loadClients()
      setView('list')
      setSelected(null)
    } catch (e) { addToast(e.message, 'error') }
  }

  const refreshSelected = async () => {
    if (!selected) return
    try {
      const res = await api.get(`/clients/${selected.id}`)
      setSelected(res.data)
      loadClients()
    } catch (e) { addToast(e.message, 'error') }
  }

  if (view === 'form') {
    return <ClientForm client={selected} onSave={handleSave} onCancel={handleBack} onDelete={selected ? handleDelete : undefined} loading={saving} />
  }

  if (view === 'detail' && selected) {
    return (
      <ClientDetail
        client={selected}
        onBack={handleBack}
        onEdit={handleEdit}
        onRefresh={refreshSelected}
        addToast={addToast}
        currentUser={currentUser}
      />
    )
  }

  return <ClientList clients={clients} loading={loading} onNew={handleNew} onSelect={handleSelect} />
}
