export default function ClientList({ clients, loading, onNew, onSelect }) {
  if (loading) return (
    <div className="flex items-center justify-center h-64 text-gray-400">
      <div className="text-center">
        <div className="text-4xl mb-2">⏳</div>
        <p>Carregando clientes...</p>
      </div>
    </div>
  )

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Clientes</h1>
          <p className="text-sm text-gray-500 mt-1">{clients.length} cliente{clients.length !== 1 ? 's' : ''} cadastrado{clients.length !== 1 ? 's' : ''}</p>
        </div>
        <button className="btn-primary" onClick={onNew}>
          + Novo Cliente
        </button>
      </div>

      {clients.length === 0 ? (
        <div className="card p-12 text-center text-gray-400">
          <div className="text-5xl mb-3">👥</div>
          <p className="text-lg font-medium text-gray-500">Nenhum cliente cadastrado</p>
          <p className="text-sm mt-1">Clique em "Novo Cliente" para começar</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <table className="table-auto w-full">
            <thead className="bg-gray-50">
              <tr>
                <th>Nome</th>
                <th>Telefone</th>
                <th>Tipo de Projeto</th>
                <th>Contrato</th>
                <th>WordPress</th>
                <th>Cadastro</th>
              </tr>
            </thead>
            <tbody>
              {clients.map(c => (
                <tr key={c.id} onClick={() => onSelect(c)} className="cursor-pointer">
                  <td>
                    <div className="font-medium text-gray-900">{c.name}</div>
                    <div className="text-xs text-gray-400">{c.email}</div>
                  </td>
                  <td>{c.phone || <span className="text-gray-300">—</span>}</td>
                  <td>{c.project_type || <span className="text-gray-300">—</span>}</td>
                  <td>
                    {c.contract_signed
                      ? <span className="badge-green">✓ Assinado</span>
                      : <span className="badge-yellow">Pendente</span>
                    }
                  </td>
                  <td>
                    {c.wp_username
                      ? <span className="badge-blue">✓ Ativo</span>
                      : <span className="badge-gray">Não criado</span>
                    }
                  </td>
                  <td className="text-gray-400 text-xs">{c.created_at?.substring(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
