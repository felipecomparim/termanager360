import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { HistoryStore } from '../src/main/store/historyStore'
import type { HistorySnapshot } from '../src/shared/types'

const snap = (text: string, id = 'abc123'): HistorySnapshot => ({
  id,
  name: 'Claude',
  shell: 'Git Bash',
  cwd: 'C:\\proj',
  startedAt: Date.now(),
  text
})

describe('HistoryStore', () => {
  let dir: string
  const read = (id = 'abc123'): string => readFileSync(join(dir, `${id}.txt`), 'utf8')

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'tm360-history-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('writes a readable section with a header', () => {
    new HistoryStore(dir).save(snap('$ echo hi\nhi'))
    const text = read()
    expect(text.startsWith('\ufeff')).toBe(true)
    expect(text).toContain('==== Claude · Git Bash · C:\\proj')
    expect(text).toMatch(/\$ echo hi\r?\nhi/)
  })

  it('rewrites the current run section instead of duplicating it', () => {
    const store = new HistoryStore(dir)
    store.save(snap('first'))
    store.save(snap('first\nsecond'))
    const text = read()
    expect(text.match(/====.*Claude/g)).toHaveLength(1)
    expect(text).toMatch(/first\r?\nsecond/)
  })

  it('appends a new section in the next app run, keeping the old one', () => {
    new HistoryStore(dir).save(snap('run one'))
    const next = new HistoryStore(dir)
    next.save(snap('run two'))
    next.save(snap('run two, later'))
    const text = read()
    expect(text).toContain('run one')
    expect(text).toContain('run two, later')
    expect(text).not.toMatch(/run two\r?\n/)
    expect(text.match(/====.*Claude/g)).toHaveLength(2)
  })

  it('trims old runs once the file is too big', () => {
    writeFileSync(join(dir, 'abc123.txt'), 'old line\n'.repeat(1_300_000))
    new HistoryStore(dir).save(snap('fresh'))
    const text = read()
    expect(text.length).toBeLessThan(6 * 1024 * 1024)
    expect(text).toContain('[histórico mais antigo removido]')
    expect(text).toContain('fresh')
  })

  it('rejects ids that are not plain names', () => {
    const store = new HistoryStore(dir)
    expect(store.pathFor('../evil')).toBeNull()
    store.save(snap('x', '..\\evil'))
    expect(existsSync(join(dir, '..', 'evil.txt'))).toBe(false)
  })

  it('removes the file', () => {
    const store = new HistoryStore(dir)
    store.save(snap('bye'))
    store.remove('abc123')
    expect(existsSync(join(dir, 'abc123.txt'))).toBe(false)
  })
})
