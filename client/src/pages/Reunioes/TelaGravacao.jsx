import { formatarTempo } from './formatarTempo'

export default function TelaGravacao({ segundos, nivel, pendentes, finalizando, finalizar }) {
  return (
    <div className="p-6 max-w-2xl mx-auto text-center space-y-6">
      <h1 className="text-3xl font-bold">Gravação da reunião</h1>
      <p className="text-5xl font-mono">{formatarTempo(segundos)}</p>
      <label className="block">
        Nível do microfone <progress className="w-full" max="100" value={nivel} />
      </label>
      <p>Enviando para o servidor: {pendentes} pedaços pendentes</p>
      <button
        className="bg-red-700 text-white rounded px-8 py-4 text-xl"
        disabled={finalizando}
        onClick={finalizar}
      >
        {finalizando ? 'Finalizando e enviando…' : 'Finalizar reunião'}
      </button>
    </div>
  )
}
