import { NavLink } from 'react-router-dom'

const baseNav = [
  { to: '/clientes',      icon: '👥', label: 'Clientes' },
  { to: '/projetos',      icon: '📋', label: 'Projetos', badge: true },
  { to: '/documentos',    icon: '📄', label: 'Documentos' },
  { to: '/horas',         icon: '⏱️', label: 'Horas' },
  { to: '/aniversarios',  icon: '🎂', label: 'Aniversários' },
]

const adminNav = [
  { to: '/usuarios',      icon: '👤', label: 'Usuários' },
  { to: '/configuracoes', icon: '⚙️', label: 'Configurações' },
]

const employeeNav = [
  { to: '/configuracoes', icon: '⚙️', label: 'Configurações' },
]

const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', employee: 'Funcionário' }

export default function Sidebar({ unreadEvents = 0, onLogout, currentUser }) {
  const role = currentUser?.role
  const extraNav = (role === 'admin' || role === 'owner') ? adminNav : employeeNav
  const nav = [...baseNav, ...extraNav]

  return (
    <aside className="w-56 bg-esfera-900 text-white flex flex-col shrink-0 h-screen">
      {/* Logo */}
      <div className="px-5 py-6 border-b border-esfera-800">
        <div className="text-xs font-semibold text-esfera-400 uppercase tracking-widest mb-1">Sistema de Gestão</div>
        <div className="text-lg font-bold text-white leading-tight">Esfera<br/>Arquitetura</div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 flex flex-col gap-1">
        {nav.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all
              ${isActive
                ? 'bg-esfera-700 text-white'
                : 'text-esfera-300 hover:bg-esfera-800 hover:text-white'
              }`
            }
          >
            <span className="text-base leading-none">{item.icon}</span>
            <span className="flex-1">{item.label}</span>
            {item.badge && unreadEvents > 0 && (
              <span className="bg-amber-400 text-amber-900 text-xs font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center">
                {unreadEvents > 99 ? '99+' : unreadEvents}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-esfera-800 flex flex-col gap-2">
        {currentUser && (
          <div className="text-xs text-esfera-400 truncate mb-1">
            <span className="text-esfera-300 font-medium">{currentUser.name || currentUser.username}</span>
            <span className="ml-1 opacity-60">· {ROLE_LABEL[currentUser.role] || 'Funcionário'}</span>
          </div>
        )}
        {onLogout && (
          <button onClick={onLogout}
            className="flex items-center gap-2 text-xs text-esfera-400 hover:text-white transition-colors w-full text-left">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h6a2 2 0 012 2v1" />
            </svg>
            Sair
          </button>
        )}
        <span className="text-xs text-esfera-500">v1.0.0</span>
      </div>
    </aside>
  )
}
