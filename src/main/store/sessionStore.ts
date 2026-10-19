import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { PersistedState } from '@shared/types'

const SAVE_DELAY_MS = 500

export class SessionStore {
  private readonly file = join(app.getPath('userData'), 'sessions.json')
  private state: PersistedState
  private timer: NodeJS.Timeout | null = null

  constructor() {
    this.state = this.read() ?? { version: 1, mode: 'explorer', activeId: null, sidebarCollapsed: false, sessions: [] }
  }

  get current(): PersistedState {
    return this.state
  }

  update(patch: Partial<PersistedState>): void {
    this.state = { ...this.state, ...patch, version: 1 }
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), SAVE_DELAY_MS)
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8')
      renameSync(tmp, this.file)
    } catch (err) {
      console.error('Falha ao salvar sessões', err)
    }
  }

  private read(): PersistedState | null {
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8')) as PersistedState
      if (data?.version !== 1 || !Array.isArray(data.sessions)) return null
      return data
    } catch {
      return null
    }
  }
}
