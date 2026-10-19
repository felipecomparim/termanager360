import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  IPC,
  type AttentionEvent,
  type HistorySnapshot,
  type PersistedState,
  type PtyExitEvent,
  type ShellInfo,
  type SpawnRequest,
  type TerminalMetaEvent
} from '@shared/types'

function subscribe<T extends unknown[]>(channel: string, cb: (...args: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, ...args: unknown[]): void => cb(...(args as T))
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  platform: process.platform,
  systemVersion: process.getSystemVersion(),
  /** Exposes internals on window.__tm360 for automated end-to-end checks. */
  debug: process.argv.includes('--tm360-debug'),
  listShells: (): Promise<ShellInfo[]> => ipcRenderer.invoke(IPC.shellsList),
  pty: {
    spawn: (req: SpawnRequest): Promise<{ shellId: string; cwd: string }> => ipcRenderer.invoke(IPC.ptySpawn, req),
    write: (id: string, data: string): void => ipcRenderer.send(IPC.ptyWrite, id, data),
    resize: (id: string, cols: number, rows: number): void => ipcRenderer.send(IPC.ptyResize, id, cols, rows),
    kill: (id: string): void => ipcRenderer.send(IPC.ptyKill, id),
    onData: (cb: (id: string, data: string) => void) => subscribe(IPC.ptyData, cb),
    onExit: (cb: (e: PtyExitEvent) => void) => subscribe(IPC.ptyExit, cb)
  },
  onTerminalMeta: (cb: (e: TerminalMetaEvent) => void) => subscribe(IPC.terminalMeta, cb),
  onTerminalFocus: (cb: (id: string) => void) => subscribe(IPC.terminalFocus, cb),
  reportFocus: (id: string | null): void => ipcRenderer.send(IPC.focusChanged, id),
  /** Opens a directory in the system file manager; resolves to an error message, or '' on success. */
  openFolder: (path: string): Promise<string> => ipcRenderer.invoke(IPC.openFolder, path),
  history: {
    save: (snapshots: HistorySnapshot[]): Promise<void> => ipcRenderer.invoke(IPC.historySave, snapshots),
    /** Opens the terminal's history file; resolves to an error message, or '' on success. */
    open: (id: string): Promise<string> => ipcRenderer.invoke(IPC.historyOpen, id),
    remove: (id: string): void => ipcRenderer.send(IPC.historyRemove, id),
    /** The window is closing: reply with every buffer through `final`. */
    onCollect: (cb: () => void) => subscribe(IPC.historyCollect, cb),
    final: (snapshots: HistorySnapshot[]): void => ipcRenderer.send(IPC.historyFinal, snapshots)
  },
  editor: {
    available: (): Promise<boolean> => ipcRenderer.invoke(IPC.editorAvailable),
    /** Opens a directory in VS Code; resolves to an error message, or '' on success. */
    open: (path: string): Promise<string> => ipcRenderer.invoke(IPC.openInEditor, path)
  },
  attention: {
    onChanged: (cb: (e: AttentionEvent & { count: number }) => void) => subscribe(IPC.attentionChanged, cb),
    onSound: (cb: () => void) => subscribe(IPC.attentionSound, cb),
    setBadge: (count: number, dataUrl: string | null): void => ipcRenderer.send(IPC.badgeImage, count, dataUrl)
  },
  session: {
    load: (): Promise<PersistedState> => ipcRenderer.invoke(IPC.sessionLoad),
    save: (patch: Partial<PersistedState>): void => ipcRenderer.send(IPC.sessionSave, patch)
  }
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)
