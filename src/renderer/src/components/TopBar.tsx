import { useShallow } from 'zustand/react/shallow'
import type { ViewMode } from '@shared/types'
import { useStore } from '../state/store'

const MODES: { mode: ViewMode; label: string; hint: string }[] = [
  { mode: 'explorer', label: 'Explorer', hint: 'Um terminal por vez — Ctrl+Tab alterna' },
  { mode: 'matrix', label: 'Matrix', hint: 'Todos lado a lado — Ctrl+Alt+setas navega' }
]

export function TopBar(): React.JSX.Element {
  const mode = useStore((s) => s.mode)
  const setMode = useStore((s) => s.setMode)
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const active = useStore((s) => s.terminals.find((t) => t.id === s.activeId))
  const pending = useStore(useShallow((s) => s.terminals.filter((t) => t.attention)))
  const setActive = useStore((s) => s.setActive)

  return (
    <header className="topbar">
      <button className="icon-button no-drag" title="Mostrar/ocultar barra lateral" onClick={toggleSidebar}>
        ☰
      </button>
      <div className="brand">
        <span className="brand-name">TerManager360</span>
        {active && (
          <span className="brand-context">
            {active.name}
            {active.cwd && <span className="muted"> · {active.cwd}</span>}
          </span>
        )}
      </div>
      <div className="topbar-right no-drag">
        {pending.length > 0 && (
          <button
            className="pending-pill"
            title={pending.map((t) => t.name).join(', ')}
            onClick={() => setActive(pending[0].id)}
          >
            {pending.length} aguardando
          </button>
        )}
        <div className="segmented" role="tablist">
          {MODES.map((m) => (
            <button
              key={m.mode}
              role="tab"
              aria-selected={mode === m.mode}
              className={mode === m.mode ? 'selected' : ''}
              title={m.hint}
              onClick={() => setMode(m.mode)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  )
}
