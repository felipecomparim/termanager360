import { useState } from 'react'
import { useStore } from '../state/store'
import { clearFind, findInTerminal, focusTerminal } from '../lib/terminals'

export function FindBar({ terminalId }: { terminalId: string }): React.JSX.Element {
  const setFindOpen = useStore((s) => s.setFindOpen)
  const [query, setQuery] = useState('')
  const [notFound, setNotFound] = useState(false)

  const close = (): void => {
    clearFind(terminalId)
    setFindOpen(false)
    focusTerminal(terminalId)
  }

  return (
    <div className="find-bar" onMouseDown={(e) => e.stopPropagation()}>
      <input
        autoFocus
        placeholder="Buscar no terminal"
        value={query}
        className={notFound ? 'not-found' : ''}
        onChange={(e) => {
          setQuery(e.target.value)
          setNotFound(e.target.value !== '' && !findInTerminal(terminalId, e.target.value))
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') setNotFound(!findInTerminal(terminalId, query, e.shiftKey))
          if (e.key === 'Escape') close()
        }}
      />
      <button className="icon-button small" title="Anterior (Shift+Enter)" onClick={() => findInTerminal(terminalId, query, true)}>
        ↑
      </button>
      <button className="icon-button small" title="Próximo (Enter)" onClick={() => findInTerminal(terminalId, query)}>
        ↓
      </button>
      <button className="icon-button small" title="Fechar (Esc)" onClick={close}>
        ×
      </button>
    </div>
  )
}
