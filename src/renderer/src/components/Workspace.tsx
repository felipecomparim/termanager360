import { useEffect, useMemo, useRef } from 'react'
import { useStore, type TerminalState } from '../state/store'
import { gridShape } from '../lib/matrixNav'
import { attachTerminal, disposeTerminal } from '../lib/terminals'
import { ShellBadge } from './ShellBadge'
import { CloseButton } from './CloseButton'
import { RenameInput } from './RenameInput'
import { FindBar } from './FindBar'
import { terminalSubtitle } from '../lib/subtitle'

function TerminalTile({ terminal, order }: { terminal: TerminalState; order: number }): React.JSX.Element {
  const mode = useStore((s) => s.mode)
  const active = useStore((s) => s.activeId === terminal.id)
  const findOpen = useStore((s) => s.findOpen)
  const renaming = useStore((s) => s.renaming?.id === terminal.id && s.renaming.place === 'tile')
  const { setActive, setMode, closeTerminal, setRenaming, openContextMenu } = useStore.getState()
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    attachTerminal(terminal.id, hostRef.current!)
    return () => disposeTerminal(terminal.id)
  }, [terminal.id])

  const hidden = mode === 'explorer' && !active
  const classes = ['tile', active && 'active', terminal.attention && 'attention', hidden && 'hidden'].filter(Boolean).join(' ')

  return (
    <section className={classes} style={{ order }} onMouseDown={() => setActive(terminal.id)}>
      {mode === 'matrix' && (
        <header
          className="tile-header"
          onContextMenu={(e) => {
            e.preventDefault()
            openContextMenu(terminal.id, 'tile', e.clientX, e.clientY)
          }}
        >
          <ShellBadge shellId={terminal.shellId} />
          {renaming ? (
            <RenameInput id={terminal.id} name={terminal.name} />
          ) : (
            <span className="tile-name" onDoubleClick={() => setRenaming(terminal.id, 'tile')}>
              {terminal.name}
            </span>
          )}
          {!terminal.attention && terminal.agentState === 'working' && <span className="working-dot" title="Agente trabalhando" />}
          <span className="tile-title muted">{terminalSubtitle(terminal)}</span>
          <button
            className="icon-button small"
            title="Abrir no modo Explorer"
            onClick={(e) => {
              e.stopPropagation()
              setActive(terminal.id)
              setMode('explorer')
            }}
          >
            ⤢
          </button>
          <CloseButton onConfirm={() => closeTerminal(terminal.id)} />
        </header>
      )}
      {active && findOpen && <FindBar terminalId={terminal.id} />}
      <div className="terminal-host" ref={hostRef} />
    </section>
  )
}

export function Workspace(): React.JSX.Element {
  const terminals = useStore((s) => s.terminals)
  const mode = useStore((s) => s.mode)
  const addTerminal = useStore((s) => s.addTerminal)

  // Render in creation order so DOM nodes (and their xterm canvases) never move;
  // visual order follows the sidebar through CSS `order`.
  const stable = useMemo(() => [...terminals].sort((a, b) => a.seq - b.seq), [terminals])
  const orderOf = useMemo(() => new Map(terminals.map((t, i) => [t.id, i])), [terminals])
  const { cols, rows } = gridShape(terminals.length)

  if (terminals.length === 0) {
    return (
      <main className="workspace empty">
        <p>Nenhum terminal aberto.</p>
        <button className="primary" onClick={() => addTerminal()}>
          Novo terminal
        </button>
      </main>
    )
  }

  return (
    <main
      className={`workspace mode-${mode}`}
      style={mode === 'matrix' ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` } : undefined}
    >
      {stable.map((t) => (
        <TerminalTile key={t.id} terminal={t} order={orderOf.get(t.id) ?? 0} />
      ))}
    </main>
  )
}
