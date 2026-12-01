export type ShellId = 'pwsh' | 'powershell' | 'cmd' | 'gitbash' | 'zsh' | 'bash'

export interface ShellInfo {
  id: ShellId
  label: string
  path: string
  args: string[]
}

export type ViewMode = 'explorer' | 'matrix'

export interface SessionInfo {
  id: string
  name: string
  shellId: ShellId
  cwd: string
}

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

export interface PersistedState {
  version: 1
  mode: ViewMode
  activeId: string | null
  sidebarCollapsed: boolean
  newestFirst?: boolean
  window?: WindowBounds
  sessions: SessionInfo[]
}

/** Plain-text contents of a terminal's buffer, saved to its history file. */
export interface HistorySnapshot {
  id: string
  name: string
  shell: string
  cwd: string
  /** When this terminal was opened in the current app run (ms epoch). */
  startedAt: number
  text: string
}

export interface SpawnRequest {
  id: string
  shellId: ShellId
  cwd?: string
  cols: number
  rows: number
}

export interface AttentionEvent {
  id: string
  pending: boolean
  message?: string
}

/** Events the main process reports about each terminal's stream. */
export interface TerminalMetaEvent {
  id: string
  title?: string
  cwd?: string
  /** OSC 7501 state: idle | working | blocked | done | error */
  agentState?: string
}

export interface PtyExitEvent {
  id: string
  exitCode: number
}

export const IPC = {
  shellsList: 'shells:list',
  ptySpawn: 'pty:spawn',
  ptyWrite: 'pty:write',
  ptyResize: 'pty:resize',
  ptyKill: 'pty:kill',
  ptyData: 'pty:data',
  ptyExit: 'pty:exit',
  terminalMeta: 'terminal:meta',
  terminalFocus: 'terminal:focus',
  focusChanged: 'focus:changed',
  attentionChanged: 'attention:changed',
  attentionSound: 'attention:sound',
  badgeImage: 'badge:image',
  sessionLoad: 'session:load',
  sessionSave: 'session:save',
  openFolder: 'shell:open-folder',
  editorAvailable: 'editor:available',
  openInEditor: 'editor:open',
  historySave: 'history:save',
  historyOpen: 'history:open',
  historyRemove: 'history:remove',
  /** main -> renderer: send every buffer now (window closing). */
  historyCollect: 'history:collect',
  historyFinal: 'history:final'
} as const
