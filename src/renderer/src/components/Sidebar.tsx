import { useEffect, useRef, useState } from 'react'
import { useStore, type TerminalState } from '../state/store'
import { ShellBadge } from './ShellBadge'
import { CloseButton } from './CloseButton'
import { RenameInput } from './RenameInput'
import { terminalSubtitle } from '../lib/subtitle'

function NewTerminalMenu(): React.JSX.Element {
  const shells = useStore((s) => s.shells)
  const addTerminal = useStore((s) => s.addTerminal)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="new-menu" ref={ref}>
      <button className="icon-button" title={`Novo terminal (${window.api.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+Shift+T)`} onClick={() => setOpen(!open)}>
        +
      </button>
      {open && (
        <ul className="menu">
          {shells.length === 0 && <li className="muted">Nenhum shell encontrado</li>}
          {shells.map((shell) => (
            <li key={shell.id}>
              <button
                onClick={() => {
                  addTerminal(shell.id)
                  setOpen(false)
                }}
              >
                <ShellBadge shellId={shell.id} /> {shell.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SidebarItem({ terminal, active }: { terminal: TerminalState; active: boolean }): React.JSX.Element {
  const { setActive, setRenaming, openContextMenu, reorder, closeTerminal } = useStore.getState()
  const editing = useStore((s) => s.renaming?.id === terminal.id && s.renaming.place === 'sidebar')
  const [dragOver, setDragOver] = useState(false)

  const classes = ['sidebar-item', active && 'active', terminal.attention && 'attention', dragOver && 'drag-over', terminal.exitCode !== undefined && 'exited']
    .filter(Boolean)
    .join(' ')

  return (
    <li
      className={classes}
      draggable={!editing}
      onClick={() => setActive(terminal.id)}
      onDoubleClick={() => setRenaming(terminal.id, 'sidebar')}
      onContextMenu={(e) => {
        e.preventDefault()
        openContextMenu(terminal.id, 'sidebar', e.clientX, e.clientY)
      }}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/x-terminal-id', terminal.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('text/x-terminal-id')) return
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        reorder(e.dataTransfer.getData('text/x-terminal-id'), terminal.id)
      }}
      title={terminal.attentionMessage ?? terminal.cwd}
    >
      <ShellBadge shellId={terminal.shellId} />
      <div className="sidebar-item-text">
        {editing ? (
          <RenameInput id={terminal.id} name={terminal.name} />
        ) : (
          <span className="sidebar-item-name">{terminal.name}</span>
        )}
        <span className="sidebar-item-sub">{terminalSubtitle(terminal) || ' '}</span>
      </div>
      {terminal.attention ? (
        <span className="attention-dot" aria-label="Aguardando" />
      ) : (
        terminal.agentState === 'working' && <span className="working-dot" title="Agente trabalhando" />
      )}
      <CloseButton onConfirm={() => closeTerminal(terminal.id)} />
    </li>
  )
}

export function Sidebar(): React.JSX.Element {
  const terminals = useStore((s) => s.terminals)
  const activeId = useStore((s) => s.activeId)
  const reorder = useStore((s) => s.reorder)

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span>Terminais</span>
        <NewTerminalMenu />
      </div>
      <ul
        className="sidebar-list"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (e.target !== e.currentTarget) return
          reorder(e.dataTransfer.getData('text/x-terminal-id'), null)
        }}
      >
        {terminals.map((t) => (
          <SidebarItem key={t.id} terminal={t} active={t.id === activeId} />
        ))}
      </ul>
      <div className="sidebar-footer muted">Ctrl+Tab · Ctrl+Shift+Tab</div>
    </aside>
  )
}
