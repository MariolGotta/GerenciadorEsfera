export function formatarTempo(segundos) {
  const horas = String(Math.floor(segundos / 3600)).padStart(2, '0')
  const minutos = String(Math.floor((segundos % 3600) / 60)).padStart(2, '0')
  const resto = String(segundos % 60).padStart(2, '0')
  return `${horas}:${minutos}:${resto}`
}
