import { app, BrowserWindow, nativeImage, Notification } from 'electron'
import { IPC, type AttentionEvent } from '@shared/types'

const DEBOUNCE_MS = 3000

/**
 * Tracks which terminals have an agent waiting for the user and drives every
 * alert channel: in-app markers, sound, clickable Windows toast, taskbar badge
 * and frame flashing.
 */
export class AttentionService {
  private pending = new Map<string, string | undefined>()
  private lastFired = new Map<string, number>()
  /** Keeps toasts referenced; otherwise GC drops them and clicks are lost. */
  private notifications = new Map<string, Notification>()
  private focusedId: string | null = null

  constructor(
    private readonly getWindow: () => BrowserWindow | null,
    private readonly getTerminalName: (id: string) => string
  ) {}

  setFocused(id: string | null): void {
    this.focusedId = id
    const win = this.getWindow()
    if (id && win?.isFocused()) this.clear(id)
  }

  onWindowFocus(): void {
    this.getWindow()?.flashFrame(false)
    if (this.focusedId) this.clear(this.focusedId)
  }

  /** Typing into a terminal means the user is already dealing with it. */
  onUserInput(id: string): void {
    if (this.pending.has(id)) this.clear(id)
  }

  trigger(id: string, message?: string, title?: string): void {
    const win = this.getWindow()
    if (!win || win.isDestroyed()) return
    const windowFocused = win.isFocused() && !win.isMinimized()
    if (windowFocused && id === this.focusedId) return

    const now = Date.now()
    if (now - (this.lastFired.get(id) ?? 0) < DEBOUNCE_MS) return
    this.lastFired.set(id, now)

    this.pending.set(id, message)
    this.emit({ id, pending: true, message })
    win.webContents.send(IPC.attentionSound)
    this.updateBadge()

    if (!windowFocused) {
      win.flashFrame(true)
      this.showToast(id, message, title)
    }
  }

  clear(id: string): void {
    this.notifications.get(id)?.close()
    this.notifications.delete(id)
    if (!this.pending.delete(id)) return
    this.emit({ id, pending: false })
    this.updateBadge()
  }

  remove(id: string): void {
    this.clear(id)
    this.lastFired.delete(id)
  }

  get count(): number {
    return this.pending.size
  }

  /** Windows overlay icon is rendered by the renderer (canvas) and sent back. */
  setOverlay(count: number, dataUrl: string | null): void {
    const win = this.getWindow()
    if (!win || process.platform !== 'win32') return
    if (count !== this.count) return // stale image
    if (count === 0 || !dataUrl) win.setOverlayIcon(null, '')
    else win.setOverlayIcon(nativeImage.createFromDataURL(dataUrl), `${count} agente(s) aguardando`)
  }

  private updateBadge(): void {
    const count = this.count
    if (process.platform === 'darwin') {
      app.dock?.setBadge(count > 0 ? String(count) : '')
    } else if (process.platform === 'win32') {
      if (count === 0) this.setOverlay(0, null)
      // Non-zero: renderer receives attention:changed, draws the badge and calls back.
    } else {
      app.setBadgeCount(count)
    }
  }

  private emit(event: AttentionEvent): void {
    this.getWindow()?.webContents.send(IPC.attentionChanged, { ...event, count: this.count })
  }

  private showToast(id: string, message?: string, title?: string): void {
    if (!Notification.isSupported()) return
    this.notifications.get(id)?.close()
    const name = this.getTerminalName(id)
    const toast = new Notification({
      title: title ? `${name} — ${title}` : name,
      body: message?.trim() || 'Agente aguardando sua resposta',
      silent: true // the app plays its own sound
    })
    toast.on('click', () => {
      const win = this.getWindow()
      if (!win) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
      win.webContents.send(IPC.terminalFocus, id)
      this.clear(id)
    })
    toast.on('close', () => {
      if (this.notifications.get(id) === toast) this.notifications.delete(id)
    })
    this.notifications.set(id, toast)
    toast.show()
  }
}
