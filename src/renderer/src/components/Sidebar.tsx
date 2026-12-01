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

function SidebarItem({ terminal, active, sortable }: { terminal: TerminalState; active: boolean; sortable: boolean }): React.JSX.Element {
  const { setActive, setRenaming, openContextMenu, reorder, closeTerminal } = useStore.getState()
  const editing = useStore((s) => s.renaming?.id === terminal.id && s.renaming.place === 'sidebar')
  const [dragOver, setDragOver] = useState(false)

  const classes = ['sidebar-item', active && 'active', terminal.attention && 'attention', dragOver && 'drag-over', terminal.exitCode !== undefined && 'exited']
    .filter(Boolean)
    .join(' ')

  return (
    <li
      className={classes}
      draggable={!editing && sortable}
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
        if (!sortable || !e.dataTransfer.types.includes('text/x-terminal-id')) return
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        if (sortable) reorder(e.dataTransfer.getData('text/x-terminal-id'), terminal.id)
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
  const newestFirst = useStore((s) => s.newestFirst)
  const mode = useStore((s) => s.mode)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const automatic = mode === 'explorer' && newestFirst
  const visible = (mode === 'explorer' ? [...terminals].sort((a, b) =>
    Number(b.attention) - Number(a.attention) || (newestFirst ? (b.lastResponseAt ?? 0) - (a.lastResponseAt ?? 0) : 0) || terminals.indexOf(a) - terminals.indexOf(b)
  ) : terminals).filter((t) => mode !== 'explorer' || !query ||
    [t.name, t.title, t.cwd].some((value) => value?.toLocaleLowerCase().includes(query.toLocaleLowerCase())))

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus()
  }, [searchOpen])

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span>Terminais</span>
        <div className="sidebar-header-actions">
          {mode === 'explorer' && <button className="icon-button" title="Buscar terminais" aria-label="Buscar terminais" onClick={() => { setSearchOpen(!searchOpen); setQuery('') }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
          </button>}
          <NewTerminalMenu />
        </div>
      </div>
      {mode === 'explorer' && searchOpen && <div className="sidebar-search">
        <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setSearchOpen(false); setQuery('') } }} placeholder="Buscar terminais" aria-label="Buscar terminais" />
        <button className="icon-button small" title="Fechar busca" onClick={() => { setSearchOpen(false); setQuery('') }}>×</button>
      </div>}
      <ul
        className="sidebar-list"
        onDragOver={(e) => { if (!automatic) e.preventDefault() }}
        onDrop={(e) => {
          if (e.target !== e.currentTarget) return
          if (!automatic) reorder(e.dataTransfer.getData('text/x-terminal-id'), null)
        }}
      >
        {visible.map((t) => (
          <SidebarItem key={t.id} terminal={t} active={t.id === activeId} sortable={!automatic && !query} />
        ))}
        {query && visible.length === 0 && <li className="sidebar-empty muted">Nenhum terminal encontrado</li>}
      </ul>
      <div className="sidebar-footer muted">Ctrl+Tab · Ctrl+Shift+Tab</div>
    </aside>
  )
}
