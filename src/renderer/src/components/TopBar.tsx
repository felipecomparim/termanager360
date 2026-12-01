import { useEffect, useState } from 'react'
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
  const newestFirst = useStore((s) => s.newestFirst)
  const setNewestFirst = useStore((s) => s.setNewestFirst)
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    if (!settingsOpen) return
    const onKeyDown = (e: KeyboardEvent): void => { if (e.key === 'Escape') setSettingsOpen(false) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [settingsOpen])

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
        <button className="icon-button settings-button" title="Configurações" aria-label="Configurações" onClick={() => setSettingsOpen(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.7 2.8h4.6l.6 2.2a7.5 7.5 0 0 1 1.7 1l2.1-.8 2.3 4-1.7 1.5a7.8 7.8 0 0 1 0 2l1.7 1.5-2.3 4-2.1-.8a7.5 7.5 0 0 1-1.7 1l-.6 2.2H9.7l-.6-2.2a7.5 7.5 0 0 1-1.7-1l-2.1.8-2.3-4 1.7-1.5a7.8 7.8 0 0 1 0-2L3 9.2l2.3-4 2.1.8a7.5 7.5 0 0 1 1.7-1z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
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
      {settingsOpen && <div className="settings-backdrop" onMouseDown={() => setSettingsOpen(false)}>
        <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onMouseDown={(e) => e.stopPropagation()}>
          <div className="settings-title"><h2 id="settings-title">Configurações</h2><button className="icon-button" title="Fechar" onClick={() => setSettingsOpen(false)}>×</button></div>
          <label className="settings-option">Mais novo no topo <input type="checkbox" checked={newestFirst} onChange={(e) => setNewestFirst(e.target.checked)} /></label>
        </section>
      </div>}
    </header>
  )
}
