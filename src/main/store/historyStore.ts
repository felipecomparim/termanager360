import { closeSync, existsSync, ftruncateSync, mkdirSync, openSync, readFileSync, statSync, unlinkSync, writeFileSync, writeSync } from 'fs'
import { EOL } from 'os'
import { join } from 'path'
import type { HistorySnapshot } from '@shared/types'

/** Older runs are trimmed once a file grows past this… */
const MAX_BYTES = 10 * 1024 * 1024
/** …keeping roughly this much of the most recent history. */
const KEEP_BYTES = 5 * 1024 * 1024
const BOM = '\ufeff'

function stamp(ms: number): string {
  return new Date(ms).toLocaleString('pt-BR')
}

/**
 * Plain-text transcript per terminal, `<dir>/<terminal id>.txt`.
 * Each app run owns one section at the end of the file: saves during the run
 * rewrite that section, and the next run appends a new one after it.
 */
export class HistoryStore {
  /** File size where this run's section starts, per terminal. */
  private readonly runStart = new Map<string, number>()

  constructor(private readonly dir: string) {}

  pathFor(id: string): string | null {
    return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? join(this.dir, `${id}.txt`) : null
  }

  save(snapshot: HistorySnapshot): void {
    const file = this.pathFor(snapshot.id)
    if (!file) return
    mkdirSync(this.dir, { recursive: true })
    let start = this.runStart.get(snapshot.id)
    if (start === undefined) {
      start = this.prepare(file)
      this.runStart.set(snapshot.id, start)
    }
    const header = [
      '',
      `==== ${snapshot.name} · ${snapshot.shell} · ${snapshot.cwd || '?'}`,
      `==== aberto em ${stamp(snapshot.startedAt)} · salvo em ${stamp(Date.now())}`,
      ''
    ].join(EOL)
    const body = Buffer.from((start === 0 ? BOM : '') + header + snapshot.text.replace(/\r?\n/g, EOL) + EOL, 'utf8')
    const fd = openSync(file, existsSync(file) ? 'r+' : 'w')
    try {
      ftruncateSync(fd, start)
      writeSync(fd, body, 0, body.length, start)
    } finally {
      closeSync(fd)
    }
  }

  saveAll(snapshots: HistorySnapshot[]): void {
    for (const snapshot of snapshots) {
      try {
        this.save(snapshot)
      } catch (err) {
        console.error(`history: failed to save ${snapshot.id}`, err)
      }
    }
  }

  remove(id: string): void {
    const file = this.pathFor(id)
    this.runStart.delete(id)
    if (file && existsSync(file)) unlinkSync(file)
  }

  /** Returns where this run's section begins, trimming old runs if the file got too big. */
  private prepare(file: string): number {
    if (!existsSync(file)) return 0
    const size = statSync(file).size
    if (size <= MAX_BYTES) return size
    const data = readFileSync(file)
    let cut = data.length - KEEP_BYTES
    const newline = data.indexOf(0x0a, cut)
    if (newline !== -1) cut = newline + 1
    const kept = Buffer.concat([Buffer.from(`${BOM}[histórico mais antigo removido]${EOL}`, 'utf8'), data.subarray(cut)])
    writeFileSync(file, kept)
    return kept.length
  }
}
