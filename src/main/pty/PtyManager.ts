import { existsSync, statSync } from 'fs'
import { homedir } from 'os'
import * as pty from 'node-pty'
import type { ShellInfo, SpawnRequest } from '@shared/types'
import { SequenceScanner, type ScanEvent } from '../attention/SequenceScanner'
import { integrateShell, resolveShell } from './shells'

export interface PtyCallbacks {
  onData(id: string, data: string): void
  onExit(id: string, exitCode: number): void
  onScanEvent(id: string, event: ScanEvent): void
}

interface Session {
  process: pty.IPty
  scanner: SequenceScanner
  exited: Promise<void>
}

function usableCwd(cwd: string | undefined): string {
  try {
    if (cwd && existsSync(cwd) && statSync(cwd).isDirectory()) return cwd
  } catch {
    // fall through to home
  }
  return homedir()
}

export class PtyManager {
  private sessions = new Map<string, Session>()
  /** Exit promises of processes that have not exited yet, including killed ones. */
  private alive = new Set<Promise<void>>()

  constructor(
    private readonly shells: ShellInfo[],
    private readonly callbacks: PtyCallbacks
  ) {}

  spawn(req: SpawnRequest): { shellId: string; cwd: string } {
    this.kill(req.id)
    const shell = resolveShell(this.shells, req.shellId)
    if (!shell) throw new Error('Nenhum shell disponível neste sistema')

    const baseEnv: Record<string, string> = {}
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined) baseEnv[k] = v
    baseEnv.TERM_PROGRAM = 'TerManager360'
    baseEnv.TERMANAGER_TERMINAL_ID = req.id
    baseEnv.COLORTERM = 'truecolor'
    // opencode (opentui) emits no notification for unknown terminals unless told which protocol to use.
    baseEnv.OPENTUI_NOTIFICATION_PROTOCOL ??= 'osc9'
    const { args, env } = integrateShell(shell, baseEnv)
    const cwd = usableCwd(req.cwd)

    const proc = pty.spawn(shell.path, args, {
      name: 'xterm-256color',
      cols: Math.max(2, req.cols),
      rows: Math.max(1, req.rows),
      cwd,
      env,
      useConpty: true,
      // node-pty's bundled OpenConsole forwards OSC replies written to the input
      // (needed for the OSC 7501 handshake); the inbox conhost swallows them.
      useConptyDll: process.env.TM360_CONPTY_DLL !== '0'
    })
    let markExited!: () => void
    const exited = new Promise<void>((resolve) => (markExited = resolve))
    proc.onExit(() => markExited())
    const session: Session = { process: proc, scanner: new SequenceScanner(), exited }
    this.sessions.set(req.id, session)
    this.alive.add(exited)
    void exited.then(() => this.alive.delete(exited))

    proc.onData((data) => {
      if (this.sessions.get(req.id) !== session) return
      this.callbacks.onData(req.id, data)
      for (const event of session.scanner.scan(data)) this.callbacks.onScanEvent(req.id, event)
    })
    proc.onExit(({ exitCode }) => {
      if (this.sessions.get(req.id) !== session) return
      this.sessions.delete(req.id)
      this.callbacks.onExit(req.id, exitCode)
    })
    return { shellId: shell.id, cwd }
  }

  write(id: string, data: string): void {
    this.sessions.get(id)?.process.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    const session = this.sessions.get(id)
    if (!session || cols < 2 || rows < 1) return
    try {
      session.process.resize(cols, rows)
    } catch {
      // the process may have just exited
    }
  }

  kill(id: string): void {
    const session = this.sessions.get(id)
    if (!session) return
    this.sessions.delete(id)
    try {
      session.process.kill()
    } catch {
      // already gone
    }
  }

  get hasLiveProcesses(): boolean {
    return this.alive.size > 0
  }

  /**
   * Kills every shell and waits for them to exit. Quitting Electron while a
   * ConPTY is still tearing down can crash the process.
   */
  async shutdown(timeoutMs = 4000): Promise<void> {
    const deadline = Date.now() + timeoutMs
    const wait = (p: Promise<unknown>, ms: number): Promise<unknown> =>
      Promise.race([p, new Promise((r) => setTimeout(r, Math.max(0, ms)))])
    // One at a time: closing several pseudoconsoles concurrently has crashed the process.
    for (const [id, session] of [...this.sessions]) {
      this.kill(id)
      await wait(session.exited, Math.min(1000, deadline - Date.now()))
    }
    await wait(Promise.all(this.alive), deadline - Date.now())
  }
}
