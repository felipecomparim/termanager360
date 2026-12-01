import { useEffect } from 'react'
import { useStore } from './state/store'
import { commandFor } from './lib/keys'
import { playChime, renderBadge } from './lib/alerts'
import { focusTerminal, historySnapshots } from './lib/terminals'
import { TopBar } from './components/TopBar'
import { Sidebar } from './components/Sidebar'
import { Workspace } from './components/Workspace'
import { ContextMenu } from './components/ContextMenu'

function useBootstrap(): void {
  useEffect(() => {
    let cancelled = false
    void Promise.all([window.api.listShells(), window.api.session.load()]).then(([shells, saved]) => {
      if (cancelled) return
      const store = useStore.getState()
      store.init(shells, saved.sessions, saved.activeId, saved.mode, saved.sidebarCollapsed, saved.newestFirst)
      if (saved.sessions.length === 0) store.addTerminal()
    })
    void window.api.editor.available().then((editorAvailable) => useStore.setState({ editorAvailable }))
    return () => {
      cancelled = true
    }
  }, [])

  // Persist layout and terminal list (main process debounces the disk write).
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (!s.ready) return
        if (s.terminals === prev.terminals && s.mode === prev.mode && s.activeId === prev.activeId && s.sidebarCollapsed === prev.sidebarCollapsed && s.newestFirst === prev.newestFirst) return
        if (s.mode === prev.mode && s.activeId === prev.activeId && s.sidebarCollapsed === prev.sidebarCollapsed && s.newestFirst === prev.newestFirst && s.terminals.length === prev.terminals.length && s.terminals.every((t, i) => {
          const old = prev.terminals[i]
          return t.id === old.id && t.name === old.name && t.shellId === old.shellId && t.cwd === old.cwd
        })) return
        window.api.session.save({
          mode: s.mode,
          activeId: s.activeId,
          sidebarCollapsed: s.sidebarCollapsed,
          newestFirst: s.newestFirst,
          sessions: s.terminals.map(({ id, name, shellId, cwd }) => ({ id, name, shellId, cwd }))
        })
      }),
    []
  )
}

function useMainProcessEvents(): void {
  useEffect(() => {
    const { patchTerminal, setActive } = useStore.getState()
    const offs = [
      window.api.attention.onChanged((e) => {
        patchTerminal(e.id, { attention: e.pending, attentionMessage: e.pending ? e.message : undefined })
        if (window.api.platform === 'win32') window.api.attention.setBadge(e.count, renderBadge(e.count))
      }),
      window.api.attention.onSound(playChime),
      window.api.onTerminalFocus((id) => setActive(id)),
      window.api.onTerminalMeta(({ id, title, cwd, agentState }) => {
        const patch: { title?: string; cwd?: string; agentState?: string } = {}
        if (title !== undefined) patch.title = title
        if (cwd) patch.cwd = cwd
        if (agentState) patch.agentState = agentState
        patchTerminal(id, patch)
      })
    ]
    return () => offs.forEach((off) => off())
  }, [])
}

const HISTORY_AUTOSAVE_MS = 30_000

/** Buffers go to plain-text history files: periodically (crash safety) and when the window closes. */
function useHistory(): void {
  useEffect(() => {
    const timer = setInterval(() => {
      const snapshots = historySnapshots(true)
      if (snapshots.length) void window.api.history.save(snapshots)
    }, HISTORY_AUTOSAVE_MS)
    const off = window.api.history.onCollect(() => window.api.history.final(historySnapshots(false)))
    // Closing a terminal is deliberate and it leaves every menu, so its transcript goes too.
    const unsubscribe = useStore.subscribe((s, prev) => {
      if (s.terminals === prev.terminals || !prev.ready) return
      const alive = new Set(s.terminals.map((t) => t.id))
      for (const t of prev.terminals) if (!alive.has(t.id)) window.api.history.remove(t.id)
    })
    return () => {
      clearInterval(timer)
      off()
      unsubscribe()
    }
  }, [])
}

function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const command = commandFor(e, window.api.platform)
      if (!command) return
      e.preventDefault()
      e.stopPropagation()
      const s = useStore.getState()
      switch (command.type) {
        case 'cycle':
          s.cycleActive(command.step)
          break
        case 'move':
          if (s.mode === 'matrix') s.moveActive(command.direction)
          else s.cycleActive(command.direction === 'left' || command.direction === 'up' ? -1 : 1)
          break
        case 'find':
          if (s.activeId) s.setFindOpen(true)
          break
        case 'newTerminal': {
          const active = s.terminals.find((t) => t.id === s.activeId)
          s.addTerminal(active?.shellId)
          break
        }
        case 'duplicate':
          if (s.activeId) s.duplicateTerminal(s.activeId)
          break
        case 'rename':
          if (s.activeId) {
            // Edit in the Matrix tile header when there is one; Explorer only shows names in the sidebar.
            if (s.mode === 'matrix') s.setRenaming(s.activeId, 'tile')
            else {
              if (s.sidebarCollapsed) s.toggleSidebar()
              s.setRenaming(s.activeId, 'sidebar')
            }
          }
          break
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])
}

/** Keeps keyboard focus and the main-process "focused terminal" in sync with the active terminal. */
function useActiveFocus(): void {
  const activeId = useStore((s) => s.activeId)
  const mode = useStore((s) => s.mode)
  useEffect(() => {
    window.api.reportFocus(activeId)
    if (!activeId || useStore.getState().findOpen) return
    const raf = requestAnimationFrame(() => focusTerminal(activeId))
    return () => cancelAnimationFrame(raf)
  }, [activeId, mode])
}

export function App(): React.JSX.Element {
  useBootstrap()
  useMainProcessEvents()
  useKeyboardShortcuts()
  useHistory()
  useActiveFocus()
  const ready = useStore((s) => s.ready)
  const sidebarCollapsed = useStore((s) => s.sidebarCollapsed)

  return (
    <div className={`app platform-${window.api.platform}`}>
      <TopBar />
      <div className="body">
        {!sidebarCollapsed && <Sidebar />}
        {ready ? <Workspace /> : <div className="workspace loading">Carregando…</div>}
      </div>
      <ContextMenu />
    </div>
  )
}
