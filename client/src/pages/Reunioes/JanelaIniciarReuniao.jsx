export default function JanelaIniciarReuniao({
  clientes, cliente, setCliente, titulo, setTitulo, setPdf,
  consentimento, setConsentimento, iniciando, iniciar, fechar
}) {
  return (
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
            {clientes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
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
          <button className="btn-secondary" onClick={fechar}>Cancelar</button>
        </div>
      </div>
    </div>
  )
}
