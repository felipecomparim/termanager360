import { create } from 'zustand'
import type { SessionInfo, ShellId, ShellInfo, ViewMode } from '@shared/types'
import { cycle, moveInGrid, type Direction } from '../lib/matrixNav'

export interface TerminalState extends SessionInfo {
  /** Stable creation sequence: DOM order never changes, so xterm instances are never re-parented. */
  seq: number
  title?: string
  /** Last OSC 7501 state reported by an agent (idle | working | blocked | done | error). */
  agentState?: string
  exitCode?: number
  attention: boolean
  attentionMessage?: string
  lastResponseAt?: number
}

/** Where a terminal's name is shown: the sidebar list or the Matrix tile header. */
export type NamePlace = 'sidebar' | 'tile'

interface AppState {
  ready: boolean
  shells: ShellInfo[]
  /** VS Code was found, so "Abrir com Code" can be offered. */
  editorAvailable: boolean
  terminals: TerminalState[]
  activeId: string | null
  mode: ViewMode
  sidebarCollapsed: boolean
  newestFirst: boolean
  findOpen: boolean
  /** Terminal whose name is being edited inline, and where (only one editor may exist, or they fight over focus). */
  renaming: { id: string; place: NamePlace } | null
  contextMenu: { id: string; place: NamePlace; x: number; y: number } | null

  init(shells: ShellInfo[], terminals: SessionInfo[], activeId: string | null, mode: ViewMode, sidebarCollapsed: boolean, newestFirst?: boolean): void
  addTerminal(shellId?: ShellId): string | null
  duplicateTerminal(id: string): string | null
  closeTerminal(id: string): void
  setActive(id: string): void
  cycleActive(step: 1 | -1): void
  moveActive(direction: Direction): void
  rename(id: string, name: string): void
  reorder(id: string, beforeId: string | null): void
  setMode(mode: ViewMode): void
  toggleSidebar(): void
  setNewestFirst(enabled: boolean): void
  markResponse(id: string): void
  setFindOpen(open: boolean): void
  setRenaming(id: string | null, place?: NamePlace): void
  openContextMenu(id: string, place: NamePlace, x: number, y: number): void
  closeContextMenu(): void
  patchTerminal(id: string, patch: Partial<TerminalState>): void
}

let seq = 0

function newId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 8)
}

function defaultName(shell: ShellInfo, terminals: TerminalState[]): string {
  const base = shell.label
  const taken = new Set(terminals.map((t) => t.name))
  let n = 1
  while (taken.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/** "Claude" -> "Claude 2", "Git Bash 1" -> "Git Bash 2" (first free number). */
export function duplicateName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const match = /^(.*?) (\d+)$/.exec(name)
  const base = match ? match[1] : name
  let n = match ? Number(match[2]) + 1 : 2
  while (used.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

export const useStore = create<AppState>((set, get) => ({
  ready: false,
  shells: [],
  editorAvailable: false,
  terminals: [],
  activeId: null,
  mode: 'explorer',
  sidebarCollapsed: false,
  newestFirst: true,
  findOpen: false,
  renaming: null,
  contextMenu: null,

  init(shells, sessions, activeId, mode, sidebarCollapsed, newestFirst) {
    const terminals = sessions.map<TerminalState>((s) => ({ ...s, seq: seq++, attention: false }))
    set({
      ready: true,
      shells,
      terminals,
      mode,
      sidebarCollapsed,
      newestFirst: newestFirst ?? true,
      activeId: terminals.some((t) => t.id === activeId) ? activeId : (terminals[0]?.id ?? null)
    })
  },

  addTerminal(shellId) {
    const { shells, terminals } = get()
    const shell = shells.find((s) => s.id === shellId) ?? shells[0]
    if (!shell) return null
    const id = newId()
    const terminal: TerminalState = {
      id,
      name: defaultName(shell, terminals),
      shellId: shell.id,
      cwd: '',
      seq: seq++,
      attention: false
    }
    set({ terminals: [...terminals, terminal], activeId: id })
    return id
  },

  duplicateTerminal(id) {
    const { terminals } = get()
    const index = terminals.findIndex((t) => t.id === id)
    if (index === -1) return null
    const source = terminals[index]
    const copy: TerminalState = {
      id: newId(),
      name: duplicateName(source.name, terminals.map((t) => t.name)),
      shellId: source.shellId,
      cwd: source.cwd,
      seq: seq++,
      attention: false
    }
    set({ terminals: [...terminals.slice(0, index + 1), copy, ...terminals.slice(index + 1)], activeId: copy.id })
    return copy.id
  },

  closeTerminal(id) {
    const { terminals, activeId } = get()
    const index = terminals.findIndex((t) => t.id === id)
    if (index === -1) return
    const rest = terminals.filter((t) => t.id !== id)
    let nextActive = activeId
    if (activeId === id) nextActive = rest[Math.min(index, rest.length - 1)]?.id ?? null
    const { renaming } = get()
    set({ terminals: rest, activeId: nextActive, renaming: renaming?.id === id ? null : renaming })
  },

  setActive(id) {
    if (get().activeId !== id && get().terminals.some((t) => t.id === id)) set({ activeId: id })
  },

  cycleActive(step) {
    const { terminals, activeId } = get()
    const next = terminals[cycle(terminals.length, terminals.findIndex((t) => t.id === activeId), step)]
    if (next) set({ activeId: next.id })
  },

  moveActive(direction) {
    const { terminals, activeId } = get()
    const next = terminals[moveInGrid(terminals.length, terminals.findIndex((t) => t.id === activeId), direction)]
    if (next) set({ activeId: next.id })
  },

  rename(id, name) {
    const trimmed = name.trim()
    if (trimmed) get().patchTerminal(id, { name: trimmed })
  },

  reorder(id, beforeId) {
    if (id === beforeId) return
    const terminals = [...get().terminals]
    const from = terminals.findIndex((t) => t.id === id)
    if (from === -1) return
    const [moved] = terminals.splice(from, 1)
    const to = beforeId ? terminals.findIndex((t) => t.id === beforeId) : terminals.length
    terminals.splice(to === -1 ? terminals.length : to, 0, moved)
    set({ terminals })
  },

  setMode(mode) {
    set({ mode })
  },

  toggleSidebar() {
    set({ sidebarCollapsed: !get().sidebarCollapsed })
  },

  setNewestFirst(enabled) {
    set({ newestFirst: enabled })
  },

  markResponse(id) {
    const terminals = get().terminals
    if (terminals.some((t) => t.id === id)) {
      set({ terminals: terminals.map((t) => t.id === id ? { ...t, lastResponseAt: Date.now() } : t) })
    }
  },

  setFindOpen(open) {
    set({ findOpen: open })
  },

  setRenaming(id, place = 'sidebar') {
    set({ renaming: id ? { id, place } : null })
  },

  openContextMenu(id, place, x, y) {
    set({ contextMenu: { id, place, x, y } })
  },

  closeContextMenu() {
    if (get().contextMenu) set({ contextMenu: null })
  },

  patchTerminal(id, patch) {
    set({ terminals: get().terminals.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
  }
}))
