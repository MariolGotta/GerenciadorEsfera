const styles = {
  info:    'bg-white border-blue-400 text-gray-800',
  success: 'bg-white border-green-400 text-gray-800',
  error:   'bg-white border-red-400 text-gray-800',
  trello:  'bg-white border-amber-400 text-gray-800'
}

const icons = {
  info:    'ℹ️',
  success: '✅',
  error:   '❌',
  trello:  '🔔'
}

export default function Toast({ message, type = 'info', onClose }) {
  return (
    <div className={`flex items-start gap-3 p-4 rounded-xl border-l-4 shadow-lg w-80 ${styles[type]} animate-slide-in`}>
      <span className="text-xl leading-none shrink-0">{icons[type]}</span>
      <p className="text-sm flex-1">{message}</p>
      <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xs shrink-0">✕</button>
    </div>
  )
}
