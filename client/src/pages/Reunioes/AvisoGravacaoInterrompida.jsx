export default function AvisoGravacaoInterrompida({ interrompidas, recuperando, recuperar, descartar }) {
  return interrompidas.map((reuniao) => (
    <div className="card card-body space-y-2" key={reuniao.id}>
      <p>
        Há uma gravação interrompida (reunião {reuniao.id}, {reuniao.quantidade} pedaços não enviados).
        Enviar o que falta?
      </p>
      <div>
        <button className="btn-primary mr-2" disabled={recuperando} onClick={() => recuperar(reuniao.id)}>
          Enviar agora
        </button>
        <button className="btn-secondary" disabled={recuperando} onClick={() => descartar(reuniao.id)}>
          Descartar
        </button>
      </div>
    </div>
  ))
}
