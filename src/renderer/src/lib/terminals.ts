import { Terminal, type IBuffer, type ITheme } from '@xterm/xterm'
import type { HistorySnapshot } from '@shared/types'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { useStore } from '../state/store'
import { commandFor } from './keys'

/**
 * xterm.js instances live outside React: they are created once per terminal
 * and survive every layout change (Explorer <-> Matrix, reordering).
 */

export const theme: ITheme = {
  background: '#0b0f0d',
  foreground: '#d7e4dc',
  cursor: '#5ef2a0',
  cursorAccent: '#0b0f0d',
  selectionBackground: '#2c5a43aa',
  black: '#1b2420',
  red: '#ff6b6b',
  green: '#5ef2a0',
  yellow: '#f5d76e',
  blue: '#6cb6ff',
  magenta: '#d38cff',
  cyan: '#56d4dd',
  white: '#d7e4dc',
  brightBlack: '#56675e',
  brightRed: '#ff8f8f',
  brightGreen: '#8bffc0',
  brightYellow: '#ffe79a',
  brightBlue: '#9ccfff',
  brightMagenta: '#e5b3ff',
  brightCyan: '#8eeaf0',
  brightWhite: '#ffffff'
}

interface Handle {
  term: Terminal
  fit: FitAddon
  search: SearchAddon
  container: HTMLElement
  exited: boolean
  resizeObserver: ResizeObserver
  /** Opened at (this app run), for the history file header. */
  startedAt: number
  /** Output arrived since the last history save. */
  dirty: boolean
}

const handles = new Map<string, Handle>()
const lastResponseUpdate = new Map<string, number>()
let listenersReady = false

function ensureGlobalListeners(): void {
  if (listenersReady) return
  listenersReady = true
  window.api.pty.onData((id, data) => {
    const handle = handles.get(id)
    if (!handle) return
    handle.term.write(data)
    handle.dirty = true
    const now = Date.now()
    if (useStore.getState().newestFirst && now - (lastResponseUpdate.get(id) ?? 0) > 500) {
      lastResponseUpdate.set(id, now)
      useStore.getState().markResponse(id)
    }
  })
  window.api.pty.onExit(({ id, exitCode }) => {
    const handle = handles.get(id)
    if (!handle) return
    handle.exited = true
    handle.term.write(`\r\n\x1b[90m[processo encerrado com código ${exitCode} — Enter para reiniciar]\x1b[0m\r\n`)
    useStore.getState().patchTerminal(id, { exitCode })
  })
}

function windowsBuild(): number | undefined {
  const build = Number(window.api.systemVersion.split('.')[2])
  return Number.isFinite(build) ? build : undefined
}

function isVisible(el: HTMLElement): boolean {
  return el.offsetParent !== null && el.clientWidth > 0 && el.clientHeight > 0
}

async function copySelection(term: Terminal): Promise<boolean> {
  if (!term.hasSelection()) return false
  await navigator.clipboard.writeText(term.getSelection())
  term.clearSelection()
  return true
}

async function pasteClipboard(term: Terminal): Promise<void> {
  const text = await navigator.clipboard.readText()
  if (text) term.paste(text)
}

function spawn(id: string, handle: Handle): void {
  const info = useStore.getState().terminals.find((t) => t.id === id)
  if (!info) return
  const dims = isVisible(handle.container) ? handle.fit.proposeDimensions() : undefined
  handle.exited = false
  window.api.pty
    .spawn({ id, shellId: info.shellId, cwd: info.cwd || undefined, cols: dims?.cols ?? 120, rows: dims?.rows ?? 30 })
    .then(({ cwd }) => {
      const current = useStore.getState().terminals.find((t) => t.id === id)
      useStore.getState().patchTerminal(id, { exitCode: undefined, cwd: current?.cwd || cwd })
      fitTerminal(id)
    })
    .catch((err: Error) => {
      handle.exited = true
      handle.term.write(`\x1b[31mFalha ao iniciar o shell: ${err.message}\x1b[0m\r\n`)
    })
}

export function attachTerminal(id: string, container: HTMLElement): void {
  ensureGlobalListeners()
  if (handles.has(id)) return

  const term = new Terminal({
    theme,
    fontFamily: '"Cascadia Mono", "Cascadia Code", Consolas, "Courier New", monospace',
    fontSize: 13,
    lineHeight: 1.1,
    cursorBlink: true,
    scrollback: 10000,
    allowProposedApi: true,
    windowsPty: window.api.platform === 'win32' ? { backend: 'conpty', buildNumber: windowsBuild() } : undefined
  })
  const fit = new FitAddon()
  const search = new SearchAddon()
  term.loadAddon(fit)
  term.loadAddon(search)
  term.loadAddon(new Unicode11Addon())
  term.unicode.activeVersion = '11'
  term.loadAddon(new WebLinksAddon((_e, uri) => window.open(uri, '_blank')))
  term.open(container)
  try {
    const webgl = new WebglAddon()
    webgl.onContextLoss(() => webgl.dispose())
    term.loadAddon(webgl)
  } catch {
    // falls back to the DOM renderer
  }

  const handle: Handle = {
    term,
    fit,
    search,
    container,
    exited: false,
    resizeObserver: new ResizeObserver(() => requestAnimationFrame(() => fitTerminal(id))),
    startedAt: Date.now(),
    dirty: false
  }
  handles.set(id, handle)
  handle.resizeObserver.observe(container)

  term.attachCustomKeyEventHandler((e) => {
    // App shortcuts are handled by the window-level listener; never send them to the shell.
    if (commandFor(e, window.api.platform)) return false
    if (e.type !== 'keydown') return true
    const macCommand = window.api.platform === 'darwin' && e.metaKey && !e.ctrlKey
    if (!e.altKey && e.code === 'KeyC' && (macCommand || (e.ctrlKey && (e.shiftKey || term.hasSelection())))) {
      void copySelection(term)
      return false
    }
    // Ctrl+V / Ctrl+Shift+V: let the browser fire a native paste event, which xterm handles.
    if ((e.ctrlKey || macCommand) && !e.altKey && e.code === 'KeyV') return false
    return true
  })

  container.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    void copySelection(term).then((copied) => (copied ? undefined : pasteClipboard(term)))
  })

  term.textarea?.addEventListener('focus', () => useStore.getState().setActive(id))

  // Codex and opencode only notify after a focus-out report (CSI O) and assume
  // "focused" until then. When a program enables focus reporting (?1004h) in a
  // terminal the user is not looking at, report focus-out right away.
  term.parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => {
    const enablesFocus = params.some((p) => (Array.isArray(p) ? p.includes(1004) : p === 1004))
    const focused = document.hasFocus() && document.activeElement === term.textarea
    if (enablesFocus && !focused) setTimeout(() => window.api.pty.write(id, '\x1b[O'), 0)
    return false // let xterm.js apply the mode as usual
  })

  term.onData((data) => {
    if (handle.exited) {
      if (data === '\r') {
        term.write('\r\n')
        spawn(id, handle)
      }
      return
    }
    window.api.pty.write(id, data)
  })

  spawn(id, handle)
}

export function disposeTerminal(id: string): void {
  const handle = handles.get(id)
  if (!handle) return
  handles.delete(id)
  lastResponseUpdate.delete(id)
  handle.resizeObserver.disconnect()
  window.api.pty.kill(id)
  handle.term.dispose()
}

export function fitTerminal(id: string): void {
  const handle = handles.get(id)
  if (!handle || !isVisible(handle.container)) return
  const before = { cols: handle.term.cols, rows: handle.term.rows }
  try {
    handle.fit.fit()
  } catch {
    return
  }
  if (handle.term.cols !== before.cols || handle.term.rows !== before.rows) {
    window.api.pty.resize(id, handle.term.cols, handle.term.rows)
  }
}

export function focusTerminal(id: string): void {
  const handle = handles.get(id)
  if (handle && isVisible(handle.container)) handle.term.focus()
}

export function findInTerminal(id: string, query: string, backwards = false): boolean {
  const search = handles.get(id)?.search
  if (!search || !query) return false
  const opts = {
    decorations: {
      matchBackground: '#2c5a43',
      activeMatchBackground: '#5ef2a0',
      matchOverviewRuler: '#2c5a43',
      activeMatchColorOverviewRuler: '#5ef2a0'
    }
  }
  return backwards ? search.findPrevious(query, opts) : search.findNext(query, opts)
}

export function clearFind(id: string): void {
  handles.get(id)?.search.clearDecorations()
}

/** Buffer as plain text, with soft-wrapped rows joined back into their logical lines. */
function bufferText(buffer: IBuffer): string {
  const lines: string[] = []
  for (let i = 0; i < buffer.length; i++) {
    const line = buffer.getLine(i)
    if (!line) continue
    // Keep trailing blanks when the next row continues this one: they are real content.
    const text = line.translateToString(!buffer.getLine(i + 1)?.isWrapped)
    if (line.isWrapped && lines.length > 0) lines[lines.length - 1] += text
    else lines.push(text)
  }
  return lines.join('\n').trimEnd()
}

/** Snapshot of each terminal's buffer for its history file. */
export function historySnapshots(onlyDirty: boolean, ids?: string[]): HistorySnapshot[] {
  const { terminals, shells } = useStore.getState()
  const snapshots: HistorySnapshot[] = []
  for (const t of terminals) {
    const handle = handles.get(t.id)
    if (!handle || (onlyDirty && !handle.dirty) || (ids && !ids.includes(t.id))) continue
    handle.dirty = false
    const { normal, active } = handle.term.buffer
    let text = bufferText(normal)
    // Full-screen programs (opencode, vim…) draw on the alternate screen, which has no scrollback.
    if (active.type === 'alternate') text += `\n\n--- tela cheia no momento do salvamento ---\n${bufferText(active)}`
    if (!text.trim()) continue
    snapshots.push({
      id: t.id,
      name: t.name,
      shell: shells.find((s) => s.id === t.shellId)?.label ?? t.shellId,
      cwd: t.cwd,
      startedAt: handle.startedAt,
      text
    })
  }
  return snapshots
}

/** Visible text of a terminal's buffer (used by the debug hook). */
export function readBuffer(id: string): string {
  const term = handles.get(id)?.term
  if (!term) return ''
  const lines: string[] = []
  const buffer = term.buffer.active
  for (let i = 0; i < buffer.length; i++) lines.push(buffer.getLine(i)?.translateToString(true) ?? '')
  return lines.join('\n').trimEnd()
}
