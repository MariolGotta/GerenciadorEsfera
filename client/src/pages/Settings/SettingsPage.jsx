import { useState, useEffect } from 'react'
import api from '../../api'

export default function SettingsPage({ addToast, currentUser }) {
  const isOwner = currentUser?.role === 'owner'
  const isAdmin = isOwner || currentUser?.role === 'admin'
  const [settings, setSettings] = useState({
    trello_api_key: '',
    trello_token: '',
    trello_board_id: '',
    trello_new_client_list_id: '',
    wp_url: '',
    wp_app_password: '',
    wp_admin_user: '',
    db_path: '',
    docs_path: '',
    obras_url: '',
    obras_sso_secret: '',
    smtp_secure: 'false'
  })
  const [emailTeste, setEmailTeste] = useState('')
  const salvarSmtp = async () => {
    try {
      const campos = [
        'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_pass', 'smtp_from',
        'smtp_copia_para_remetente', 'aprovacao_quem'
      ]
      const data = Object.fromEntries(campos.filter(k => settings[k] !== undefined).map(k => [k, settings[k]]))
      await api.put('/settings', data)
      setSettings(s => ({ ...s, smtp_pass:'', smtp_pass_set:!!(s.smtp_pass || s.smtp_pass_set) }))
      addToast('Configurações de e-mail salvas.', 'success')
    } catch (e) { addToast(e.message, 'error') }
  }
  const [wpUser, setWpUser] = useState('')
  const [wpPass, setWpPass] = useState('')
  const [trelloLists, setTrelloLists] = useState([])
  const [paths, setPaths] = useState({ db_path: '', docs_path: '' })
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState('')
  const [showWpPass, setShowWpPass] = useState(false)
  const [showToken, setShowToken] = useState(false)
  const [showObrasSecret, setShowObrasSecret] = useState(false)

  useEffect(() => {
    if (!isAdmin) return
    api.get('/settings').then(r => {
      setSettings(s => ({ ...s, ...r.data, wp_app_password: '', obras_sso_secret: '', smtp_pass: '' }))
    }).catch(() => {})
    api.get('/settings/paths').then(r => setPaths(r.data)).catch(() => {})
  }, [isAdmin])

  const handleSave = async () => {
    setSaving(true)
    try {
      const payload = { ...settings }
      if (!payload.wp_app_password) delete payload.wp_app_password // don't overwrite if blank
      if (!payload.db_path) delete payload.db_path
      if (!payload.docs_path) delete payload.docs_path
      await api.put('/settings', payload)
      if (payload.obras_sso_secret) setSettings(s => ({ ...s, obras_sso_secret: '', obras_sso_secret_set: true }))
      addToast('Configurações salvas!', 'success')
    } catch (e) { addToast(e.message, 'error') }
    finally { setSaving(false) }
  }

  const applyWpCredentials = () => {
    if (!wpUser || !wpPass) {
      addToast('Preencha usuário e senha de aplicativo', 'error')
      return
    }
    const b64 = btoa(`${wpUser}:${wpPass}`)
    set('wp_app_password', b64)
    addToast('Credenciais WordPress aplicadas! Clique em Salvar.', 'success')
  }

  const testArqDrive = async () => {
    setTesting('arqdrive')
    try {
      const payload = { ...settings }
      if (!payload.wp_app_password) delete payload.wp_app_password
      if (!payload.db_path) delete payload.db_path
      if (!payload.docs_path) delete payload.docs_path
      await api.put('/settings', payload)
      const r = await api.get('/wp/arqdrive/test')
      addToast(`ArqDrive OK! ${r.data.folders} pasta(s) na raiz.`, 'success')
    } catch (e) { addToast(`ArqDrive ERRO: ${e.message}`, 'error') }
    finally { setTesting('') }
  }

  const testWordPress = async () => {
    setTesting('wp')
    try {
      // Salva antes de testar
      const payload = { ...settings }
      if (!payload.wp_app_password) delete payload.wp_app_password
      if (!payload.db_path) delete payload.db_path
      if (!payload.docs_path) delete payload.docs_path
      await api.put('/settings', payload)

      const r = await api.get('/wp/test')
      addToast(`WordPress OK! Conectado como: ${r.data.user || 'admin'}`, 'success')
    } catch (e) { addToast(`WordPress ERRO: ${e.message}`, 'error') }
    finally { setTesting('') }
  }

  const testTrello = async () => {
    // Save first, then test
    setTesting('trello')
    try {
      const payload = { ...settings }
      if (!payload.wp_app_password) delete payload.wp_app_password
      if (!payload.db_path) delete payload.db_path
      if (!payload.docs_path) delete payload.docs_path
      await api.put('/settings', payload)

      const r = await api.get('/trello/cards')
      setTrelloLists(r.data.lists || [])
      addToast(`Trello OK! ${r.data.cards?.length || 0} cartões encontrados.`, 'success')
    } catch (e) { addToast(`Trello ERRO: ${e.message}`, 'error') }
    finally { setTesting('') }
  }

  const set = (k, v) => setSettings(s => ({ ...s, [k]: v }))

  // ── Trocar senha ──────────────────────────────────────────────────────────
  const [pwCurrent, setPwCurrent]   = useState('')
  const [pwNew, setPwNew]           = useState('')
  const [pwConfirm, setPwConfirm]   = useState('')
  const [pwSaving, setPwSaving]     = useState(false)

  // ── Google Authenticator (TOTP) ───────────────────────────────────────────
  const [totpConfigured, setTotpConfigured] = useState(false)
  const [totpStep, setTotpStep]             = useState('idle') // 'idle' | 'qr' | 'confirm'
  const [totpQR, setTotpQR]                 = useState('')
  const [totpSecret, setTotpSecret]         = useState('')
  const [totpCode, setTotpCode]             = useState('')
  const [totpLoading, setTotpLoading]       = useState(false)
  const [totpError, setTotpError]           = useState('')

  useEffect(() => {
    if (!isAdmin) return
    api.get('/auth/totp-status').then(r => setTotpConfigured(r.data.configured)).catch(() => {})
  }, [isAdmin])

  const startTOTP = async () => {
    setTotpLoading(true); setTotpError('')
    try {
      const r = await api.post('/auth/setup-totp')
      setTotpQR(r.data.qrDataUrl)
      setTotpSecret(r.data.secret)
      setTotpStep('qr')
    } catch (e) { setTotpError(e.message) }
    finally { setTotpLoading(false) }
  }

  const confirmTOTP = async () => {
    setTotpLoading(true); setTotpError('')
    try {
      await api.post('/auth/confirm-totp', { code: totpCode })
      setTotpConfigured(true)
      setTotpStep('idle')
      setTotpCode('')
      addToast('Google Authenticator configurado!', 'success')
    } catch (e) { setTotpError(e.message) }
    finally { setTotpLoading(false) }
  }

  const removeTOTP = async () => {
    if (!confirm('Remover o Google Authenticator como recuperação de senha?')) return
    try {
      await api.delete('/auth/remove-totp')
      setTotpConfigured(false)
      setTotpStep('idle')
      addToast('Google Authenticator removido.', 'success')
    } catch (e) { addToast(e.message, 'error') }
  }

  const handleChangePassword = async () => {
    if (!pwCurrent) { addToast('Informe a senha atual', 'error'); return }
    if (pwNew.length < 4) { addToast('Nova senha deve ter pelo menos 4 caracteres', 'error'); return }
    if (pwNew !== pwConfirm) { addToast('As novas senhas não coincidem', 'error'); return }
    setPwSaving(true)
    try {
      const res = await api.post('/auth/change-password', { currentPassword: pwCurrent, newPassword: pwNew })
      localStorage.setItem('esfera_token', res.data.token)
      setPwCurrent(''); setPwNew(''); setPwConfirm('')
      addToast('Senha alterada com sucesso!', 'success')
    } catch (e) { addToast(e.message, 'error') }
    finally { setPwSaving(false) }
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Configurações</h1>
        <p className="text-sm text-gray-500 mt-1">
          {isOwner ? 'Integração com Trello e WordPress' : 'Segurança da sua conta'}
        </p>
      </div>

      <div className="space-y-6">

        {isAdmin && <div className="card"><div className="card-header"><h2 className="font-semibold">E-mail de envio (SMTP)</h2></div><div className="card-body space-y-3">
          {[['smtp_host','Servidor'],['smtp_port','Porta'],['smtp_user','Usuário'],['smtp_pass','Senha'],['smtp_from','E-mail remetente']].map(([k,label]) => <div key={k}><label className="label">{label}</label><input className="input" type={k === 'smtp_pass' ? 'password' : 'text'} value={settings[k] || ''} placeholder={k === 'smtp_pass' && settings.smtp_pass_set ? 'Configurada — deixe em branco para manter' : ''} onChange={e => set(k,e.target.value)} /></div>)}
          <label className="block"><input type="checkbox" checked={settings.smtp_secure === 'true'} onChange={e => set('smtp_secure', String(e.target.checked))} /> Conexão segura</label>
          <label className="block">
            <input
              type="checkbox"
              checked={settings.smtp_copia_para_remetente !== 'false'}
              onChange={e => set('smtp_copia_para_remetente', String(e.target.checked))}
            />{' '}
            Enviar cópia oculta para o remetente
          </label>
          <label className="label">Quem pode aprovar</label><select className="input" value={settings.aprovacao_quem || 'administradores'} onChange={e => set('aprovacao_quem',e.target.value)}><option value="administradores">Administradores</option><option value="todos">Todos os funcionários</option></select>
          <button className="btn-primary" onClick={salvarSmtp}>Salvar e-mail</button>
          <label className="label">Endereço para teste</label><input className="input" type="email" value={emailTeste} onChange={e => setEmailTeste(e.target.value)} /><button className="btn-secondary" onClick={async () => { try { await api.post('/aprovacoes/teste', { para:emailTeste }); addToast('E-mail de teste enviado.', 'success') } catch(e) { addToast(e.message, 'error') } }}>Enviar e-mail de teste</button>
        </div></div>}

        {/* Trello — apenas owner */}
        {isOwner && <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">🟦 Trello</h2>
            <button onClick={testTrello} className="btn-secondary btn-sm" disabled={testing === 'trello'}>
              {testing === 'trello' ? '⏳ Testando...' : '🔌 Testar conexão'}
            </button>
          </div>
          <div className="card-body space-y-4">
            <div>
              <label className="label">API Key</label>
              <input className="input font-mono text-sm" value={settings.trello_api_key}
                onChange={e => set('trello_api_key', e.target.value)}
                placeholder="Obtida em trello.com/power-ups/admin" />
            </div>
            <div>
              <label className="label">Token</label>
              <div className="flex gap-2">
                <input className="input font-mono text-sm" type={showToken ? 'text' : 'password'}
                  value={settings.trello_token}
                  onChange={e => set('trello_token', e.target.value)}
                  placeholder={settings.trello_token_set ? 'Configurado — deixe em branco para manter' : 'Token de autorização'} />
                <button type="button" className="btn-secondary btn-sm shrink-0"
                  onClick={() => setShowToken(s => !s)}>
                  {showToken ? '🙈' : '👁️'}
                </button>
              </div>
            </div>
            <div>
              <label className="label">Board ID</label>
              <input className="input font-mono text-sm" value={settings.trello_board_id}
                onChange={e => set('trello_board_id', e.target.value)}
                placeholder="ID do quadro (na URL do Trello)" />
              <p className="text-xs text-gray-400 mt-1">
                Copie da URL: trello.com/b/<strong>BOARD_ID</strong>/nome-do-quadro
              </p>
            </div>
            <div>
              <label className="label">Lista para novos clientes</label>
              {trelloLists.length > 0 ? (
                <select className="input" value={settings.trello_new_client_list_id}
                  onChange={e => set('trello_new_client_list_id', e.target.value)}>
                  <option value="">Detectar automaticamente ("CLIENTE/CONTRATO")</option>
                  {trelloLists.map(l => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              ) : (
                <input className="input font-mono text-sm" value={settings.trello_new_client_list_id}
                  onChange={e => set('trello_new_client_list_id', e.target.value)}
                  placeholder='Deixe em branco para usar "CLIENTE/CONTRATO" automaticamente' />
              )}
              <p className="text-xs text-gray-400 mt-1">
                Cartão será criado aqui ao cadastrar um novo cliente. Teste a conexão para ver as listas disponíveis.
              </p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700 space-y-2">
              <p><strong>Como obter as credenciais:</strong></p>
              <p>1. Acesse <a href="https://trello.com/power-ups/admin" target="_blank" className="underline">trello.com/power-ups/admin</a> → copie a <strong>API Key</strong></p>
              <p>2. Cole a API Key acima e clique no botão abaixo para gerar o Token vinculado a ela:</p>
              {settings.trello_api_key ? (
                <a
                  href={`https://trello.com/1/authorize?expiration=never&name=GerenciamentoEsfera&scope=read,write&response_type=token&key=${settings.trello_api_key}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block bg-blue-600 text-white px-3 py-1.5 rounded-lg font-medium hover:bg-blue-700 transition-colors"
                >
                  🔑 Gerar Token para esta API Key
                </a>
              ) : (
                <p className="text-gray-500 italic">Preencha a API Key acima para ver o link de geração do Token.</p>
              )}
              <p>3. Clique em <strong>"Allow"</strong> na página do Trello → copie o token gerado e cole no campo acima.</p>
            </div>
          </div>
        </div>}

        {/* WordPress — apenas owner */}
        {isOwner && <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">🌐 WordPress</h2>
            <div className="flex gap-2">
              <button onClick={testWordPress} className="btn-secondary btn-sm" disabled={testing === 'wp'}>
                {testing === 'wp' ? '⏳ Testando...' : '🔌 Testar WP'}
              </button>
              <button onClick={testArqDrive} className="btn-secondary btn-sm" disabled={testing === 'arqdrive'}>
                {testing === 'arqdrive' ? '⏳ Testando...' : '📁 Testar ArqDrive'}
              </button>
            </div>
          </div>
          <div className="card-body space-y-4">
            <div>
              <label className="label">URL do Site</label>
              <input className="input" value={settings.wp_url}
                onChange={e => set('wp_url', e.target.value)}
                placeholder="https://esferarquitetura.com.br" />
            </div>

            <div>
              <label className="label">Usuário admin (login)</label>
              <input className="input" value={settings.wp_admin_user}
                onChange={e => set('wp_admin_user', e.target.value)}
                placeholder="admin" />
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-700 space-y-1">
              <p><strong>Como configurar:</strong></p>
              <p>1. No WP Admin → <strong>Usuários → Perfil</strong> → role até <strong>"Senhas de aplicativos"</strong></p>
              <p>2. Crie uma senha com o nome <strong>"Gestao Esfera"</strong> → copie a senha gerada (xxxx xxxx xxxx xxxx)</p>
              <p>3. Preencha os campos abaixo e clique em <strong>"Aplicar credenciais"</strong></p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Usuário admin do WordPress</label>
                <input className="input" value={wpUser}
                  onChange={e => setWpUser(e.target.value)}
                  placeholder="admin" />
              </div>
              <div>
                <label className="label">Senha de aplicativo</label>
                <div className="flex gap-2">
                  <input className="input font-mono text-sm"
                    type={showWpPass ? 'text' : 'password'}
                    value={wpPass}
                    onChange={e => setWpPass(e.target.value)}
                    placeholder="xxxx xxxx xxxx xxxx" />
                  <button type="button" className="btn-secondary btn-sm shrink-0"
                    onClick={() => setShowWpPass(s => !s)}>
                    {showWpPass ? '🙈' : '👁️'}
                  </button>
                </div>
              </div>
            </div>

            <button onClick={applyWpCredentials} className="btn-primary w-full justify-center">
              🔐 Aplicar credenciais
            </button>

            {settings.wp_app_password && (
              <p className="text-xs text-green-600 text-center">
                ✓ Credenciais salvas. Clique em "Salvar Configurações" para confirmar.
              </p>
            )}
          </div>
        </div>}

        {/* Esfera Obras (login único) — apenas owner */}
        {isOwner && <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">🏗️ Esfera Obras</h2>
          </div>
          <div className="card-body space-y-4">
            <div>
              <label className="label">Endereço do Esfera Obras</label>
              <input className="input font-mono text-sm" value={settings.obras_url || ''}
                onChange={e => set('obras_url', e.target.value)}
                placeholder="Ex: http://servidor:8765" />
            </div>
            <div>
              <label className="label">Segredo do login único</label>
              {settings.obras_sso_secret_env_set ? (
                <input className="input font-mono text-sm bg-gray-50" readOnly disabled
                  value="Definido no servidor (variável OBRAS_SSO_SECRET)" />
              ) : (
              <div className="flex gap-2">
                <input className="input font-mono text-sm" type={showObrasSecret ? 'text' : 'password'}
                  value={settings.obras_sso_secret}
                  onChange={e => set('obras_sso_secret', e.target.value)}
                  placeholder={settings.obras_sso_secret_set ? 'Configurado — deixe em branco para manter' : 'Texto gerado pelo comando do guia (o mesmo do Esfera Obras)'} />
                <button type="button" className="btn-secondary btn-sm shrink-0"
                  onClick={() => setShowObrasSecret(s => !s)}>
                  {showObrasSecret ? '🙈' : '👁️'}
                </button>
              </div>
              )}
              <p className="text-xs text-gray-400 mt-1">
                Veja como gerar e configurar em docs/login-unico.md.
              </p>
            </div>
          </div>
        </div>}

        {/* Paths — apenas owner */}
        {isOwner && <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">📁 Armazenamento</h2>
          </div>
          <div className="card-body space-y-4">
            <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-500 space-y-1">
              <p><strong>Banco de dados atual:</strong> {paths.db_path || '—'}</p>
              <p><strong>Documentos atual:</strong> {paths.docs_path || '—'}</p>
            </div>
            <div>
              <label className="label">Novo caminho do Banco de Dados</label>
              <input className="input font-mono text-sm" value={settings.db_path}
                onChange={e => set('db_path', e.target.value)}
                placeholder="Ex: D:\EsferaArquitetura\esfera.db" />
              <p className="text-xs text-gray-400 mt-1">
                ⚠️ Alterar requer reiniciar o servidor. O banco antigo não é movido automaticamente.
              </p>
            </div>
            <div>
              <label className="label">Nova pasta de Documentos</label>
              <input className="input font-mono text-sm" value={settings.docs_path}
                onChange={e => set('docs_path', e.target.value)}
                placeholder="Ex: D:\EsferaArquitetura\documentos" />
            </div>
          </div>
        </div>}

        {/* Segurança — trocar senha (todos) + TOTP (admin) */}
        <div className="card">
          <div className="card-header">
            <h2 className="font-semibold text-gray-700">🔒 Segurança</h2>
          </div>
          <div className="card-body space-y-6">

            {/* Trocar senha */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-gray-600 border-b pb-1">Alterar senha de acesso</h3>
              <div>
                <label className="label">Senha atual</label>
                <input type="password" className="input" value={pwCurrent}
                  onChange={e => setPwCurrent(e.target.value)} placeholder="••••••••" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Nova senha</label>
                  <input type="password" className="input" value={pwNew}
                    onChange={e => setPwNew(e.target.value)} placeholder="••••••••" />
                </div>
                <div>
                  <label className="label">Confirmar nova senha</label>
                  <input type="password" className="input" value={pwConfirm}
                    onChange={e => setPwConfirm(e.target.value)} placeholder="••••••••" />
                </div>
              </div>
              <button onClick={handleChangePassword} className="btn-secondary" disabled={pwSaving}>
                {pwSaving ? '⏳ Alterando...' : '🔑 Alterar senha'}
              </button>
            </div>

            {/* Google Authenticator — apenas owner */}
            {isOwner && <div className="space-y-4">
              <h3 className="text-sm font-semibold text-gray-600 border-b pb-1">
                Recuperação de senha — Google Authenticator
              </h3>

              {totpConfigured && totpStep === 'idle' && (
                <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg p-3">
                  <div className="flex items-center gap-2 text-sm text-green-700">
                    <span>✅</span>
                    <span>Google Authenticator configurado</span>
                  </div>
                  <button onClick={removeTOTP} className="text-xs text-red-500 hover:text-red-700">
                    Remover
                  </button>
                </div>
              )}

              {!totpConfigured && totpStep === 'idle' && (
                <div className="space-y-2">
                  <p className="text-xs text-gray-500">
                    Configure o Google Authenticator para poder recuperar sua senha caso a esqueça.
                  </p>
                  <button onClick={startTOTP} className="btn-secondary" disabled={totpLoading}>
                    {totpLoading ? '⏳ Gerando...' : '📱 Configurar Google Authenticator'}
                  </button>
                </div>
              )}

              {totpStep === 'qr' && (
                <div className="space-y-4">
                  <p className="text-sm text-gray-700">
                    <strong>1.</strong> Abra o <strong>Google Authenticator</strong> no celular<br />
                    <strong>2.</strong> Toque em <strong>"+"</strong> → <strong>"Escanear QR code"</strong><br />
                    <strong>3.</strong> Escaneie o código abaixo:
                  </p>
                  {totpQR && (
                    <div className="flex justify-center">
                      <img src={totpQR} alt="QR Code" className="w-48 h-48 border rounded-lg p-2 bg-white" />
                    </div>
                  )}
                  <p className="text-xs text-gray-400 text-center">
                    Não consegue escanear? Insira manualmente:<br />
                    <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs font-mono break-all">{totpSecret}</code>
                  </p>
                  <p className="text-sm text-gray-700 font-medium">
                    <strong>4.</strong> Agora insira o código de 6 dígitos gerado:
                  </p>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={e => setTotpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="input font-mono text-center text-lg tracking-widest"
                  />
                  {totpError && (
                    <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {totpError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button onClick={() => { setTotpStep('idle'); setTotpError('') }}
                      className="btn-secondary flex-1">Cancelar</button>
                    <button onClick={confirmTOTP} className="btn-primary flex-1" disabled={totpLoading || totpCode.length !== 6}>
                      {totpLoading ? '⏳ Verificando...' : '✅ Confirmar'}
                    </button>
                  </div>
                </div>
              )}
            </div>}
          </div>
        </div>

        {isOwner && (
          <div className="flex justify-end">
            <button onClick={handleSave} className="btn-primary" disabled={saving}>
              {saving ? '⏳ Salvando...' : '💾 Salvar Configurações'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
