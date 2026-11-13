import { describe, expect, it } from 'vitest'
import { detectVsCode } from '../src/main/editor'
import type { ShellProbe } from '../src/main/pty/shells'

const probe = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv, files: string[]): ShellProbe => ({
  platform,
  env,
  exists: (p) => files.includes(p),
  readRegistry: () => null
})

describe('detectVsCode', () => {
  const userInstall = 'C:\\Users\\u\\AppData\\Local\\Programs\\Microsoft VS Code'

  it('derives Code.exe from code.cmd on PATH', () => {
    const p = probe('win32', { PATH: `C:\\Windows;${userInstall}\\bin` }, [`${userInstall}\\bin\\code.cmd`, `${userInstall}\\Code.exe`])
    expect(detectVsCode(p)).toBe(`${userInstall}\\Code.exe`)
  })

  it('falls back to the per-user and machine install folders', () => {
    expect(detectVsCode(probe('win32', { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, [`${userInstall}\\Code.exe`]))).toBe(`${userInstall}\\Code.exe`)
    const machine = 'C:\\Program Files\\Microsoft VS Code\\Code.exe'
    expect(detectVsCode(probe('win32', { ProgramFiles: 'C:\\Program Files' }, [machine]))).toBe(machine)
  })

  it('finds code on PATH on Linux', () => {
    expect(detectVsCode(probe('linux', { PATH: '/usr/local/bin:/usr/bin' }, ['/usr/bin/code']))).toBe('/usr/bin/code')
  })

  it('returns null when VS Code is missing', () => {
    expect(detectVsCode(probe('win32', { PATH: 'C:\\Windows' }, []))).toBeNull()
  })
})
