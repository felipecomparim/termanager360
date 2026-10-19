import { describe, expect, it } from 'vitest'
import { SequenceScanner, fileUrlToPath, type ScanEvent } from '../src/main/attention/SequenceScanner'

function scanAll(...chunks: string[]): ScanEvent[] {
  const scanner = new SequenceScanner()
  return chunks.flatMap((c) => scanner.scan(c))
}

describe('SequenceScanner', () => {
  it('detects a bare BEL', () => {
    expect(scanAll('hello\x07world')).toEqual([{ type: 'bell' }])
  })

  it('does not treat the BEL that terminates an OSC as a bell', () => {
    expect(scanAll('\x1b]0;my title\x07')).toEqual([{ type: 'title', title: 'my title' }])
  })

  it('parses OSC terminated by ST', () => {
    expect(scanAll('\x1b]2;other\x1b\\')).toEqual([{ type: 'title', title: 'other' }])
  })

  it('handles sequences split across chunks', () => {
    expect(scanAll('\x1b', ']9;Agen', 't waiting', '\x1b', '\\')).toEqual([
      { type: 'notify', body: 'Agent waiting' }
    ])
  })

  it('parses OSC 9 notifications', () => {
    expect(scanAll('\x1b]9;Claude needs your permission\x07')).toEqual([
      { type: 'notify', body: 'Claude needs your permission' }
    ])
  })

  it('ignores ConEmu progress (OSC 9;4)', () => {
    expect(scanAll('\x1b]9;4;1;50\x07')).toEqual([])
  })

  it('reads cwd from OSC 9;9 without notifying', () => {
    expect(scanAll('\x1b]9;9;"C:\\Users\\me"\x1b\\')).toEqual([{ type: 'cwd', cwd: 'C:\\Users\\me' }])
  })

  it('parses OSC 777 notify', () => {
    expect(scanAll('\x1b]777;notify;Codex;Approval; please\x07')).toEqual([
      { type: 'notify', title: 'Codex', body: 'Approval; please' }
    ])
  })

  it('parses OSC 7501 program status', () => {
    expect(scanAll('\x1b]7501;state=blocked:kind=permission:app=codex\x1b\\')).toEqual([
      { type: 'status', state: 'blocked', kind: 'permission', app: 'codex' }
    ])
    expect(scanAll('\x1b]7501;state=working\x07')).toEqual([
      { type: 'status', state: 'working', kind: undefined, app: undefined }
    ])
  })

  it('detects the OSC 7501 capability query', () => {
    expect(scanAll('\x1b]7501;?\x1b\\')).toEqual([{ type: 'statusQuery' }])
  })

  it('ignores BEL inside DCS strings', () => {
    expect(scanAll('\x1bPq\x07data\x1b\\after')).toEqual([])
  })

  it('recovers when an OSC is interrupted by another escape', () => {
    expect(scanAll('\x1b]0;broken\x1b[31m\x07')).toEqual([{ type: 'bell' }])
  })

  it('ignores normal CSI sequences', () => {
    expect(scanAll('\x1b[2J\x1b[1;1H$ ')).toEqual([])
  })

  it('drops oversized OSC payloads', () => {
    expect(scanAll('\x1b]0;' + 'x'.repeat(10000) + '\x07', '\x07')).toEqual([{ type: 'bell' }])
  })
})

describe('fileUrlToPath', () => {
  it('converts MSYS paths on Windows', () => {
    expect(fileUrlToPath('file://HOST/c/Users/Felipe/my%20dir', 'win32')).toBe('C:\\Users\\Felipe\\my dir')
  })

  it('converts drive-letter URLs on Windows', () => {
    expect(fileUrlToPath('file:///C:/github', 'win32')).toBe('C:\\github')
  })

  it('keeps POSIX paths on macOS', () => {
    expect(fileUrlToPath('file://mac/Users/me', 'darwin')).toBe('/Users/me')
  })

  it('rejects non-file URLs', () => {
    expect(fileUrlToPath('http://x/y', 'win32')).toBeNull()
  })
})
