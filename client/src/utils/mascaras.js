// Máscaras de digitação dos campos de cliente. Aceitam o texto como está
// (já formatado, colado ou só dígitos) e devolvem sempre o formato certo.
const soDigitos = (v, max) => String(v ?? '').replace(/\D/g, '').slice(0, max)

// CEP: 00.000-000
export function formatCep(v) {
  const d = soDigitos(v, 8)
  if (d.length <= 2) return d
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`
  return `${d.slice(0, 2)}.${d.slice(2, 5)}-${d.slice(5)}`
}

// Telefone: (00) 0 0000-0000 (celular, 11 dígitos) ou (00) 0000-0000 (fixo, 10 dígitos)
export function formatTelefone(v) {
  const d = soDigitos(v, 11)
  if (d.length === 0) return ''
  if (d.length <= 2) return `(${d}`
  const ddd = d.slice(0, 2)
  const resto = d.slice(2)
  if (d.length === 11) return `(${ddd}) ${resto.slice(0, 1)} ${resto.slice(1, 5)}-${resto.slice(5)}`
  if (resto.length <= 4) return `(${ddd}) ${resto}`
  return `(${ddd}) ${resto.slice(0, 4)}-${resto.slice(4)}`
}

// CPF: 000.000.000-00. Com mais de 11 dígitos vira CNPJ: 00.000.000/0000-00
export function formatCpfCnpj(v) {
  const d = soDigitos(v, 14)
  if (d.length <= 11) {
    if (d.length <= 3) return d
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  }
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
}

export const digitosDoCep = v => soDigitos(v, 8)

// Ordem alfabética em português (ignora maiúsculas e acentos)
const colador = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })
export const emOrdemAlfabetica = (lista, chave = x => x) =>
  [...lista].sort((a, b) => colador.compare(String(chave(a) ?? ''), String(chave(b) ?? '')))
