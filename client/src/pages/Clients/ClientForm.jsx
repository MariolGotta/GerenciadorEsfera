import { useState } from 'react'
import api from '../../api'
import { formatCep, formatTelefone, formatCpfCnpj, digitosDoCep } from '../../utils/mascaras'

const PROJECT_TYPES = [
  'Residencial',
  'Comercial',
  'Regularização',
  'Design de Interiores',
  'Projeto Arquitetônico',
  'Projeto Estrutural',
  'Reforma',
  'Outros'
]

export default function ClientForm({ client, onSave, onCancel, onDelete, loading }) {
  const [form, setForm] = useState({
    name:            client?.name         || '',
    rg:              client?.rg           || '',
    cpf_cnpj:        formatCpfCnpj(client?.cpf_cnpj),
    email:           client?.email        || '',
    phone:           formatTelefone(client?.phone),
    project_type:    client?.project_type || '',
    notes:           client?.notes        || '',
    birth_date:      client?.birth_date   || '',
    // Endereço residencial
    rua:             client?.rua      || '',
    num:             client?.num      || '',
    bairro:          client?.bairro   || '',
    cidade:          client?.cidade   || '',
    estado:          client?.estado   || '',
    cep:             formatCep(client?.cep),
    loteamento:      client?.loteamento || '',
    // Endereço da obra
    rua_obra:        client?.rua_obra        || '',
    num_obra:        client?.num_obra        || '',
    bairro_obra:     client?.bairro_obra     || '',
    cidade_obra:     client?.cidade_obra     || '',
    estado_obra:     client?.estado_obra     || '',
    cep_obra:        formatCep(client?.cep_obra),
    loteamento_obra: client?.loteamento_obra || '',
    // Dados do lote
    lote:            client?.lote       || '',
    quadra:          client?.quadra     || '',
    quarteirao:      client?.quarteirao || '',
    zona:            client?.zona       || '',
  })

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Aviso da consulta de CEP, por endereço: { residencial: '...', obra: '...' }
  const [cepAviso, setCepAviso] = useState({})

  // Digitou o CEP: formata e, com 8 números, busca rua, bairro, cidade e estado
  const mudarCep = async (campoCep, campos, chave, valor) => {
    const formatado = formatCep(valor)
    set(campoCep, formatado)
    const d = digitosDoCep(formatado)
    if (d.length < 8) { setCepAviso(a => ({ ...a, [chave]: '' })); return }
    setCepAviso(a => ({ ...a, [chave]: 'Buscando endereço...' }))
    try {
      const r = await api.get(`/cep/${d}`)
      setForm(f => ({
        ...f,
        [campos.rua]:    r.data.rua    || f[campos.rua],
        [campos.bairro]: r.data.bairro || f[campos.bairro],
        [campos.cidade]: r.data.cidade || f[campos.cidade],
        [campos.estado]: r.data.estado || f[campos.estado],
      }))
      setCepAviso(a => ({ ...a, [chave]: 'Endereço preenchido pelo CEP. Confira e informe o número.' }))
    } catch (e) {
      setCepAviso(a => ({ ...a, [chave]: e.response?.status === 404 ? 'CEP não encontrado. Preencha o endereço à mão.' : 'Não foi possível consultar o CEP agora. Preencha o endereço à mão.' }))
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!form.name.trim()) return alert('Nome é obrigatório')
    onSave(form)
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <button onClick={onCancel} className="btn-secondary btn-sm">← Voltar</button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {client ? 'Editar Cliente' : 'Novo Cliente'}
          </h1>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Dados pessoais */}
        <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">Dados Pessoais</h2>
          </div>
          <div className="card-body grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="label">Nome Completo *</label>
              <input className="input" value={form.name}
                onChange={e => set('name', e.target.value)} required placeholder="Nome completo do cliente" />
            </div>
            <div>
              <label className="label">RG</label>
              <input className="input" value={form.rg}
                onChange={e => set('rg', e.target.value)} placeholder="00.000.000-0" />
            </div>
            <div>
              <label className="label">CPF / CNPJ</label>
              <input className="input" value={form.cpf_cnpj}
                onChange={e => set('cpf_cnpj', formatCpfCnpj(e.target.value))} placeholder="000.000.000-00" inputMode="numeric" />
            </div>
            <div>
              <label className="label">E-mail</label>
              <input className="input" type="email" value={form.email}
                onChange={e => set('email', e.target.value)} placeholder="cliente@email.com" />
            </div>
            <div>
              <label className="label">Telefone / WhatsApp</label>
              <input className="input" value={form.phone}
                onChange={e => set('phone', formatTelefone(e.target.value))} placeholder="(00) 0 0000-0000" inputMode="tel" />
            </div>
            <div>
              <label className="label">Data de Nascimento</label>
              <input className="input" type="date" value={form.birth_date}
                onChange={e => set('birth_date', e.target.value)} />
            </div>
          </div>
        </div>

        {/* Endereço Residencial */}
        <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">Endereço Residencial</h2>
          </div>
          <div className="card-body grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="label">CEP <span className="text-gray-400 font-normal">(preenche o endereço automaticamente)</span></label>
              <input className="input md:max-w-xs" value={form.cep} inputMode="numeric"
                onChange={e => mudarCep('cep', { rua: 'rua', bairro: 'bairro', cidade: 'cidade', estado: 'estado' }, 'residencial', e.target.value)} placeholder="00.000-000" />
              {cepAviso.residencial && <p className="text-xs text-gray-500 mt-1">{cepAviso.residencial}</p>}
            </div>
            <div className="md:col-span-2 grid grid-cols-3 gap-4">
              <div className="col-span-2">
                <label className="label">Rua / Logradouro</label>
                <input className="input" value={form.rua} onChange={e => set('rua', e.target.value)} placeholder="Rua, Avenida..." />
              </div>
              <div>
                <label className="label">Número</label>
                <input className="input" value={form.num} onChange={e => set('num', e.target.value)} placeholder="123" />
              </div>
            </div>
            <div>
              <label className="label">Bairro</label>
              <input className="input" value={form.bairro} onChange={e => set('bairro', e.target.value)} placeholder="Bairro" />
            </div>
            <div>
              <label className="label">Cidade</label>
              <input className="input" value={form.cidade} onChange={e => set('cidade', e.target.value)} placeholder="Cidade" />
            </div>
            <div>
              <label className="label">Estado</label>
              <input className="input" value={form.estado} onChange={e => set('estado', e.target.value)} placeholder="SP" maxLength={2} />
            </div>
            <div>
              <label className="label">Loteamento <span className="text-gray-400 font-normal">(opcional)</span></label>
              <input className="input" value={form.loteamento} onChange={e => set('loteamento', e.target.value)} placeholder="Nome do loteamento" />
            </div>
          </div>
        </div>

        {/* Endereço da Obra */}
        <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">Endereço da Obra</h2>
          </div>
          <div className="card-body grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="label">CEP <span className="text-gray-400 font-normal">(preenche o endereço automaticamente)</span></label>
              <input className="input md:max-w-xs" value={form.cep_obra} inputMode="numeric"
                onChange={e => mudarCep('cep_obra', { rua: 'rua_obra', bairro: 'bairro_obra', cidade: 'cidade_obra', estado: 'estado_obra' }, 'obra', e.target.value)} placeholder="00.000-000" />
              {cepAviso.obra && <p className="text-xs text-gray-500 mt-1">{cepAviso.obra}</p>}
            </div>
            <div className="md:col-span-2 grid grid-cols-3 gap-4">
              <div className="col-span-2">
                <label className="label">Rua / Logradouro</label>
                <input className="input" value={form.rua_obra} onChange={e => set('rua_obra', e.target.value)} placeholder="Rua, Avenida..." />
              </div>
              <div>
                <label className="label">Número</label>
                <input className="input" value={form.num_obra} onChange={e => set('num_obra', e.target.value)} placeholder="123" />
              </div>
            </div>
            <div>
              <label className="label">Bairro</label>
              <input className="input" value={form.bairro_obra} onChange={e => set('bairro_obra', e.target.value)} placeholder="Bairro" />
            </div>
            <div>
              <label className="label">Cidade</label>
              <input className="input" value={form.cidade_obra} onChange={e => set('cidade_obra', e.target.value)} placeholder="Cidade" />
            </div>
            <div>
              <label className="label">Estado</label>
              <input className="input" value={form.estado_obra} onChange={e => set('estado_obra', e.target.value)} placeholder="SP" maxLength={2} />
            </div>
            <div>
              <label className="label">Loteamento <span className="text-gray-400 font-normal">(opcional)</span></label>
              <input className="input" value={form.loteamento_obra} onChange={e => set('loteamento_obra', e.target.value)} placeholder="Nome do loteamento" />
            </div>
            <div className="md:col-span-2 grid grid-cols-3 gap-3">
              <div>
                <label className="label">Lote</label>
                <input className="input" value={form.lote} onChange={e => set('lote', e.target.value)} placeholder="00" />
              </div>
              <div>
                <label className="label">Quadra</label>
                <input className="input" value={form.quadra} onChange={e => set('quadra', e.target.value)} placeholder="00" />
              </div>
              <div>
                <label className="label">Quarteirão</label>
                <input className="input" value={form.quarteirao} onChange={e => set('quarteirao', e.target.value)} placeholder="00" />
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="label">Zona <span className="text-gray-400 font-normal">(opcional)</span></label>
              <input className="input" value={form.zona} onChange={e => set('zona', e.target.value)} placeholder="Ex: Zona Urbana, ZR2..." />
            </div>
          </div>
        </div>

        {/* Projeto */}
        <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">Projeto</h2>
          </div>
          <div className="card-body space-y-4">
            <div>
              <label className="label">Tipo de Projeto</label>
              <select className="input" value={form.project_type}
                onChange={e => set('project_type', e.target.value)}>
                <option value="">Selecione...</option>
                {PROJECT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Observações</label>
              <textarea className="input resize-none" rows={3} value={form.notes}
                onChange={e => set('notes', e.target.value)}
                placeholder="Informações adicionais sobre o cliente ou projeto" />
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          {client && onDelete && (
            <button
              type="button"
              className="btn-danger"
              disabled={loading}
              onClick={() => {
                if (window.confirm(`Excluir o cliente "${client.name}" permanentemente? Esta ação não pode ser desfeita.`)) {
                  onDelete()
                }
              }}
            >
              Excluir Cliente
            </button>
          )}
          <div className="flex gap-3 ml-auto">
            <button type="button" onClick={onCancel} className="btn-secondary">Cancelar</button>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Salvando...' : (client ? 'Salvar Alterações' : 'Cadastrar Cliente')}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
