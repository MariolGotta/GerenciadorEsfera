import useGravador from './useGravador'
import TelaGravacao from './TelaGravacao'
import ListaReunioes from './ListaReunioes'
import JanelaIniciarReuniao from './JanelaIniciarReuniao'
import AvisoGravacaoInterrompida from './AvisoGravacaoInterrompida'

export default function ReunioesPage({ currentUser, addToast }) {
  const gravador = useGravador({ currentUser, addToast })
  if (gravador.gravando) return <TelaGravacao {...gravador} />

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold">Reuniões</h1>
      {gravador.resumo && <p>{gravador.resumo}</p>}
      <AvisoGravacaoInterrompida {...gravador} />
      <button className="btn-primary" onClick={() => gravador.setAbrir(true)}>
        Iniciar reunião
      </button>
      <ListaReunioes {...gravador} currentUser={currentUser} />
      {gravador.abrir && <JanelaIniciarReuniao {...gravador} fechar={() => gravador.setAbrir(false)} />}
    </div>
  )
}
