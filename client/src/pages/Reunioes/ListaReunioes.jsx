import { formatarTempo } from './formatarTempo'

function urlArquivo(id, tipo) {
  const token = localStorage.getItem('esfera_token')
  return `/api/reunioes/${id}/${tipo}?token=${encodeURIComponent(token)}`
}

export default function ListaReunioes({ lista, admin, currentUser, excluir }) {
  return (
    <div className="space-y-3">
      {lista.map((reuniao) => (
        <div className="card card-body space-y-2" key={reuniao.id}>
          <h2 className="font-bold">
            {reuniao.titulo || 'Reunião sem título'} {reuniao.cliente_nome && `— ${reuniao.cliente_nome}`}
          </h2>
          <p>
            {reuniao.iniciada_nome} · {reuniao.iniciada_em} ·{' '}
            {formatarTempo(Math.max(0, reuniao.duracao || 0))} · {reuniao.audio_bytes || 0} bytes ·{' '}
            {reuniao.status}
          </p>
          <p>Avisados por {reuniao.consentimento_nome} em {reuniao.consentimento_em}</p>
          {reuniao.audio_excluido_em && <p>Áudio excluído em {reuniao.audio_excluido_em}.</p>}
          {reuniao.pdf_arquivo && (admin || currentUser?.id === reuniao.iniciada_por) && (
            <a className="underline" href={urlArquivo(reuniao.id, 'pdf')} target="_blank" rel="noreferrer">
              Abrir PDF
            </a>
          )}
          {admin && reuniao.audio_arquivo && (
            <>
              <audio className="w-full" controls src={urlArquivo(reuniao.id, 'audio')} />
              <button className="btn-secondary" onClick={() => excluir(reuniao.id)}>
                Excluir gravação
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
