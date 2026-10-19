import { app, BrowserWindow, ipcMain, Menu, screen, shell } from 'electron'
import { existsSync, statSync } from 'fs'
import { join } from 'path'
import { IPC, type HistorySnapshot, type PersistedState, type SpawnRequest, type WindowBounds } from '@shared/types'
import { AttentionService } from './attention/AttentionService'
import { PtyManager } from './pty/PtyManager'
import { detectShells } from './pty/shells'
import { detectVsCode, openInVsCode } from './editor'
import { SessionStore } from './store/sessionStore'
import { HistoryStore } from './store/historyStore'

const APP_ID = 'com.termanager360.app'
const isDev = !app.isPackaged

/** OSC 7501 states that mean the agent is waiting on the user; null for the others. */
function statusMessage(state: string, kind?: string): string | null {
  switch (state) {
    case 'blocked':
      if (kind === 'permission') return 'Pedindo permissão'
      if (kind === 'question') return 'Fez uma pergunta'
      if (kind === 'auth') return 'Precisa de autenticação'
      return 'Aguardando você'
    case 'done':
      return 'Terminou — aguardando próximo comando'
    case 'error':
      return 'Parou com erro'
    default:
      return null
  }
}

// Dev runs get their own profile: the single-instance lock and sessions.json live in userData,
// so sharing it with an installed copy would just focus that copy and clobber its sessions.
if (!app.isPackaged) app.setPath('userData', `${app.getPath('userData')}-dev`)

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  bootstrap()
}

function bootstrap(): void {
  let mainWindow: BrowserWindow | null = null
  let store: SessionStore
  let history: HistoryStore
  const shells = detectShells()
  const vsCode = detectVsCode()

  const attention = new AttentionService(
    () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null),
    (id) => store?.current.sessions.find((s) => s.id === id)?.name ?? 'Terminal'
  )

  // node-pty emits many tiny chunks; coalesce them per terminal before crossing IPC.
  const outBuffer = new Map<string, string>()
  let flushScheduled = false
  const flushOutput = (): void => {
    flushScheduled = false
    const win = mainWindow
    if (!win || win.isDestroyed()) return outBuffer.clear()
    for (const [id, data] of outBuffer) win.webContents.send(IPC.ptyData, id, data)
    outBuffer.clear()
  }

  const ptys = new PtyManager(shells, {
    onData(id, data) {
      outBuffer.set(id, (outBuffer.get(id) ?? '') + data)
      if (!flushScheduled) {
        flushScheduled = true
        setImmediate(flushOutput)
      }
    },
    onExit(id, exitCode) {
      flushOutput()
      mainWindow?.webContents.send(IPC.ptyExit, { id, exitCode })
    },
    onScanEvent(id, event) {
      switch (event.type) {
        case 'bell':
          attention.trigger(id)
          break
        case 'notify':
          attention.trigger(id, event.body, event.title)
          break
        case 'title':
          mainWindow?.webContents.send(IPC.terminalMeta, { id, title: event.title })
          break
        case 'cwd':
          mainWindow?.webContents.send(IPC.terminalMeta, { id, cwd: event.cwd })
          break
        case 'statusQuery':
          // Advertise OSC 7501 support (Claude Code only reports status after this reply).
          ptys.write(id, '\x1b]7501;?\x1b\\')
          break
        case 'status': {
          mainWindow?.webContents.send(IPC.terminalMeta, { id, agentState: event.state })
          const message = statusMessage(event.state, event.kind)
          if (message) attention.trigger(id, message)
          else if (event.state === 'working') attention.clear(id)
          break
        }
      }
    }
  })

  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  function restoredBounds(saved?: WindowBounds): Electron.Rectangle | { width: number; height: number } {
    const fallback = { width: 1400, height: 880 }
    if (!saved) return fallback
    if (saved.x === undefined || saved.y === undefined) return { width: saved.width, height: saved.height }
    const rect = { x: saved.x, y: saved.y, width: saved.width, height: saved.height }
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea
      return rect.x < a.x + a.width && rect.x + rect.width > a.x && rect.y < a.y + a.height && rect.y + rect.height > a.y
    })
    return visible ? rect : { width: saved.width, height: saved.height }
  }

  function createWindow(): void {
    const saved = store.current.window
    const iconPath = join(app.getAppPath(), 'resources', 'icon.png')
    mainWindow = new BrowserWindow({
      ...restoredBounds(saved),
      minWidth: 720,
      minHeight: 480,
      show: false,
      backgroundColor: '#0b0f0d',
      title: 'TerManager360',
      icon: existsSync(iconPath) ? iconPath : undefined,
      titleBarStyle: 'hidden',
      ...(process.platform === 'darwin'
        ? { trafficLightPosition: { x: 14, y: 14 } }
        : { titleBarOverlay: { color: '#0b0f0d', symbolColor: '#9fb3a8', height: 40 } }),
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        additionalArguments: process.argv.includes('--tm360-debug') ? ['--tm360-debug'] : []
      }
    })
    if (saved?.maximized) mainWindow.maximize()

    mainWindow.once('ready-to-show', () => mainWindow?.show())
    mainWindow.on('focus', () => attention.onWindowFocus())
    const saveBounds = (): void => {
      const win = mainWindow
      if (!win || win.isDestroyed() || win.isMinimized()) return
      const b = win.getNormalBounds()
      store.update({ window: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() } })
    }
    for (const event of ['resize', 'move', 'maximize', 'unmaximize', 'close'] as const) {
      mainWindow.on(event as 'resize', saveBounds)
    }
    // Ask the renderer for every buffer before the window (and the shells) go away.
    let historyCollected = false
    mainWindow.on('close', (event) => {
      const win = mainWindow
      if (historyCollected || !win || win.webContents.isDestroyed()) return
      historyCollected = true
      event.preventDefault()
      const finish = (): void => {
        clearTimeout(timer)
        ipcMain.removeListener(IPC.historyFinal, onFinal)
        if (!win.isDestroyed()) win.close()
      }
      const onFinal = (_e: Electron.IpcMainEvent, snapshots: HistorySnapshot[]): void => {
        history.saveAll(snapshots)
        finish()
      }
      const timer = setTimeout(finish, 3000)
      ipcMain.on(IPC.historyFinal, onFinal)
      win.webContents.send(IPC.historyCollect)
    })
    mainWindow.on('closed', () => {
      mainWindow = null
    })

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) shell.openExternal(url)
      return { action: 'deny' }
    })
    if (isDev) {
      mainWindow.webContents.on('console-message', ({ level, message }) => {
        if (level === 'error' || level === 'warning') console.log(`[renderer:${level}] ${message}`)
      })
    }
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (isDev && input.type === 'keyDown' && input.key === 'F12') {
        mainWindow?.webContents.toggleDevTools()
        event.preventDefault()
      }
    })

    if (isDev && process.env.ELECTRON_RENDERER_URL) mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
    else mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  function registerIpc(): void {
    ipcMain.handle(IPC.shellsList, () => shells)
    ipcMain.handle(IPC.sessionLoad, () => store.current)
    ipcMain.handle(IPC.ptySpawn, (_e, req: SpawnRequest) => ptys.spawn(req))

    ipcMain.on(IPC.ptyWrite, (_e, id: string, data: string) => {
      ptys.write(id, data)
      attention.onUserInput(id)
    })
    ipcMain.on(IPC.ptyResize, (_e, id: string, cols: number, rows: number) => ptys.resize(id, cols, rows))
    ipcMain.on(IPC.ptyKill, (_e, id: string) => {
      ptys.kill(id)
      attention.remove(id)
    })
    // Directories only: openPath on a file would launch it.
    ipcMain.handle(IPC.openFolder, (_e, path: string) => {
      try {
        if (!statSync(path).isDirectory()) return 'Não é uma pasta'
      } catch {
        return 'Pasta não encontrada'
      }
      return shell.openPath(path)
    })
    ipcMain.handle(IPC.editorAvailable, () => vsCode !== null)
    ipcMain.handle(IPC.openInEditor, (_e, path: string) => openInVsCode(vsCode, path))
    ipcMain.handle(IPC.historySave, (_e, snapshots: HistorySnapshot[]) => history.saveAll(snapshots))
    ipcMain.handle(IPC.historyOpen, (_e, id: string) => {
      const file = history.pathFor(id)
      return file && existsSync(file) ? shell.openPath(file) : 'Ainda não há histórico salvo'
    })
    ipcMain.on(IPC.historyRemove, (_e, id: string) => {
      try {
        history.remove(id)
      } catch (err) {
        console.error('history: failed to remove', err)
      }
    })
    ipcMain.on(IPC.focusChanged, (_e, id: string | null) => attention.setFocused(id))
    ipcMain.on(IPC.badgeImage, (_e, count: number, dataUrl: string | null) => attention.setOverlay(count, dataUrl))
    ipcMain.on(IPC.sessionSave, (_e, patch: Partial<PersistedState>) => {
      const { window: _ignored, ...rest } = patch
      store.update(rest)
    })
  }

  app.whenReady().then(() => {
    // Toasts are only clickable when the process has an AppUserModelId. In dev
    // the executable path works without a Start-menu shortcut.
    if (process.platform === 'win32') app.setAppUserModelId(isDev ? process.execPath : APP_ID)
    if (process.platform === 'darwin') {
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      )
    } else {
      Menu.setApplicationMenu(null)
    }

    store = new SessionStore()
    history = new HistoryStore(join(app.getPath('userData'), 'history'))
    registerIpc()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  let shuttingDown = false
  app.on('before-quit', (event) => {
    store?.flush()
    if (!ptys.hasLiveProcesses || shuttingDown) return
    event.preventDefault()
    shuttingDown = true
    void ptys.shutdown().then(() => app.quit())
  })

  app.on('window-all-closed', () => {
    store?.flush()
    if (process.platform !== 'darwin') app.quit()
    else void ptys.shutdown()
  })
}
