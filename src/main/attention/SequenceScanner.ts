/**
 * Incremental scanner for the escape sequences that matter to TerManager360:
 * BEL (agent waiting), OSC 9 / OSC 777 desktop notifications, OSC 0/2 titles
 * and OSC 7 / OSC 9;9 working-directory reports.
 *
 * It only observes the stream (xterm.js still renders everything) and keeps
 * state between chunks, so sequences split across reads are handled.
 */

export type ScanEvent =
  | { type: 'bell' }
  | { type: 'notify'; title?: string; body: string }
  | { type: 'title'; title: string }
  | { type: 'cwd'; cwd: string }
  /** OSC 7501 Program Status Protocol (Claude Code, Codex). */
  | { type: 'status'; state: string; kind?: string; app?: string }
  /** OSC 7501 capability query; the terminal must answer for the program to start reporting. */
  | { type: 'statusQuery' }

const enum State {
  Ground,
  Escape,
  Osc,
  OscEscape,
  /** DCS / SOS / PM / APC strings: content ignored until ST. */
  IgnoredString,
  IgnoredStringEscape
}

const ESC = '\x1b'
const BEL = '\x07'
const MAX_OSC_LENGTH = 8192

export class SequenceScanner {
  private state = State.Ground
  private osc = ''
  private oscOverflow = false

  scan(chunk: string): ScanEvent[] {
    const events: ScanEvent[] = []
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i]
      switch (this.state) {
        case State.Ground:
          if (ch === ESC) this.state = State.Escape
          else if (ch === BEL) events.push({ type: 'bell' })
          else if (ch === '\x9d') this.beginOsc()
          break

        case State.Escape:
          if (ch === ']') this.beginOsc()
          else if (ch === 'P' || ch === 'X' || ch === '^' || ch === '_') this.state = State.IgnoredString
          else if (ch === ESC) this.state = State.Escape
          else this.state = State.Ground
          break

        case State.Osc:
          if (ch === BEL || ch === '\x9c') this.endOsc(events)
          else if (ch === ESC) this.state = State.OscEscape
          else if (ch === '\x18' || ch === '\x1a') this.state = State.Ground // CAN / SUB abort
          else this.appendOsc(ch)
          break

        case State.OscEscape:
          if (ch === '\\') {
            this.endOsc(events)
          } else {
            // ESC that is not ST aborts the OSC and starts a new sequence.
            this.state = State.Escape
            i--
          }
          break

        case State.IgnoredString:
          if (ch === ESC) this.state = State.IgnoredStringEscape
          else if (ch === '\x9c' || ch === '\x18' || ch === '\x1a') this.state = State.Ground
          break

        case State.IgnoredStringEscape:
          if (ch === '\\') this.state = State.Ground
          else {
            this.state = State.Escape
            i--
          }
          break
      }
    }
    return events
  }

  private beginOsc(): void {
    this.state = State.Osc
    this.osc = ''
    this.oscOverflow = false
  }

  private appendOsc(ch: string): void {
    if (this.osc.length < MAX_OSC_LENGTH) this.osc += ch
    else this.oscOverflow = true
  }

  private endOsc(events: ScanEvent[]): void {
    this.state = State.Ground
    if (!this.oscOverflow) {
      const event = parseOsc(this.osc)
      if (event) events.push(event)
    }
    this.osc = ''
  }
}

export function parseOsc(payload: string): ScanEvent | null {
  const sep = payload.indexOf(';')
  const command = sep === -1 ? payload : payload.slice(0, sep)
  const data = sep === -1 ? '' : payload.slice(sep + 1)

  switch (command) {
    case '0':
    case '2':
      return { type: 'title', title: data }

    case '7': {
      const cwd = fileUrlToPath(data)
      return cwd ? { type: 'cwd', cwd } : null
    }

    case '9': {
      // ConEmu / Windows Terminal extensions use numeric sub-commands:
      // 9;4 = progress, 9;9 = cwd, etc. Those are never notifications.
      if (data.startsWith('9;')) {
        const cwd = stripQuotes(data.slice(2))
        return cwd ? { type: 'cwd', cwd } : null
      }
      if (/^\d+(;|$)/.test(data)) return null
      return { type: 'notify', body: data }
    }

    case '777': {
      const parts = data.split(';')
      if (parts[0] !== 'notify') return null
      return { type: 'notify', title: parts[1] || undefined, body: parts.slice(2).join(';') }
    }

    case '7501': {
      // ESC ] 7501 ; state=blocked:kind=permission:app=codex ST
      if (data === '?') return { type: 'statusQuery' }
      const fields = new Map<string, string>()
      for (const part of data.split(/[:;]/)) {
        const eq = part.indexOf('=')
        if (eq > 0) fields.set(part.slice(0, eq), part.slice(eq + 1))
      }
      const state = fields.get('state')
      return state ? { type: 'status', state, kind: fields.get('kind'), app: fields.get('app') } : null
    }

    default:
      return null
  }
}

function stripQuotes(value: string): string {
  return value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value
}

/**
 * Converts an OSC 7 `file://host/path` URL into a native path. MSYS/Git Bash
 * paths like `/c/Users/x` become `C:\Users\x` on Windows.
 */
export function fileUrlToPath(url: string, platform: NodeJS.Platform = process.platform): string | null {
  const match = /^file:\/\/[^/]*(\/.*)$/.exec(url)
  if (!match) return null
  let path: string
  try {
    path = decodeURIComponent(match[1])
  } catch {
    path = match[1]
  }
  if (platform !== 'win32') return path

  const msys = /^\/([a-zA-Z])(\/.*)?$/.exec(path)
  if (msys) return `${msys[1].toUpperCase()}:${(msys[2] ?? '/').replace(/\//g, '\\')}`
  const drive = /^\/([a-zA-Z]:)(\/.*)?$/.exec(path)
  if (drive) return `${drive[1].toUpperCase()}${(drive[2] ?? '/').replace(/\//g, '\\')}`
  return path.replace(/\//g, '\\')
}
