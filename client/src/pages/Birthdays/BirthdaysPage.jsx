import { useState, useEffect } from 'react'
import api from '../../api'

function openWhatsApp(phone, name) {
  const clean = phone.replace(/\D/g, '')
  const number = clean.startsWith('55') ? clean : `55${clean}`
  const msg = `Olá ${name}! 🎂 A equipe da Esfera Arquitetura deseja um feliz aniversário! Que seja um dia muito especial.`
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(msg)}`, '_blank')
}

export default function BirthdaysPage() {
  const [birthdays, setBirthdays] = useState([])
  const [loading, setLoading]     = useState(true)

  useEffect(() => {
    api.get('/clients/birthdays')
      .then(r => setBirthdays(r.data))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const today     = birthdays.filter(c => c.days_until === 0)
  const upcoming  = birthdays.filter(c => c.days_until > 0)

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">🎂 Aniversários</h1>
        <p className="text-sm text-gray-500 mt-1">Clientes aniversariantes nos próximos 7 dias</p>
      </div>

      {loading ? (
        <div className="card p-10 text-center text-gray-400">⏳ Carregando...</div>
      ) : birthdays.length === 0 ? (
        <div className="card p-12 text-center text-gray-400">
          <div className="text-5xl mb-3">🎈</div>
          <p className="font-medium text-gray-500">Nenhum aniversariante nos próximos 7 dias.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {today.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h2 className="font-semibold text-gray-700">🎉 Hoje</h2>
              </div>
              <div className="divide-y divide-gray-100">
                {today.map(c => (
                  <BirthdayRow key={c.id} client={c} highlight />
                ))}
              </div>
            </div>
          )}

          {upcoming.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h2 className="font-semibold text-gray-700">Próximos dias</h2>
              </div>
              <div className="divide-y divide-gray-100">
                {upcoming.map(c => (
                  <BirthdayRow key={c.id} client={c} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function BirthdayRow({ client, highlight }) {
  return (
    <div className={`flex items-center gap-4 px-5 py-4 ${highlight ? 'bg-amber-50' : ''}`}>
      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg
        ${highlight ? 'bg-amber-200' : 'bg-gray-100'}`}>
        🎂
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-gray-900">{client.name}</p>
        <p className="text-sm text-gray-400">
          {client.birthday_fmt}
          {client.days_until === 0
            ? ' · Hoje!'
            : ` · em ${client.days_until} dia${client.days_until > 1 ? 's' : ''}`}
        </p>
      </div>
      {client.phone ? (
        <button
          onClick={() => openWhatsApp(client.phone, client.name)}
          className="btn-sm bg-green-500 hover:bg-green-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0"
        >
          📱 WhatsApp
        </button>
      ) : (
        <span className="text-xs text-gray-400 shrink-0">Sem telefone</span>
      )}
    </div>
  )
}
