import { describe, expect, it } from 'vitest'
import { win32 } from 'path'
import { detectShells, integrateShell, resolveShell, type ShellProbe } from '../src/main/pty/shells'

const { join } = win32

function probe(files: string[], env: NodeJS.ProcessEnv = {}, registry: Record<string, string> = {}): ShellProbe {
  const set = new Set(files.map((f) => f.toLowerCase()))
  return {
    platform: 'win32',
    env: { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files', ...env },
    exists: (p) => set.has(p.toLowerCase()),
    readRegistry: (key) => registry[key] ?? null
  }
}

const winPs = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const cmd = 'C:\\Windows\\System32\\cmd.exe'

describe('detectShells (Windows)', () => {
  it('finds Windows PowerShell and cmd', () => {
    const ids = detectShells(probe([winPs, cmd])).map((s) => s.id)
    expect(ids).toEqual(['powershell', 'cmd'])
  })

  it('prefers Git Bash from the registry', () => {
    const bash = join('D:\\Tools\\Git', 'bin', 'bash.exe')
    const shells = detectShells(probe([bash], {}, { 'HKLM\\SOFTWARE\\GitForWindows': 'D:\\Tools\\Git' }))
    expect(shells.find((s) => s.id === 'gitbash')?.path).toBe(bash)
  })

  it('derives Git Bash from git.exe on PATH and ignores WSL bash', () => {
    const git = 'E:\\Git\\cmd\\git.exe'
    const bash = join('E:\\Git\\cmd', '..', 'bin', 'bash.exe')
    const shells = detectShells(
      probe([git, bash, 'C:\\Windows\\System32\\bash.exe'], { PATH: 'C:\\Windows\\System32;E:\\Git\\cmd' })
    )
    expect(shells.find((s) => s.id === 'gitbash')?.path).toBe(bash)
  })

  it('finds pwsh on PATH', () => {
    const pwsh = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe'
    const shells = detectShells(probe([pwsh], { PATH: 'C:\\Program Files\\PowerShell\\7' }))
    expect(shells[0]).toMatchObject({ id: 'pwsh', path: pwsh })
  })
})

describe('detectShells (Linux)', () => {
  const linuxProbe = (files: string[], env: NodeJS.ProcessEnv = {}): ShellProbe => ({
    platform: 'linux',
    env,
    exists: (p) => files.includes(p),
    readRegistry: () => null
  })

  it('detects bash on Linux as default shell', () => {
    const shells = detectShells(linuxProbe(['/bin/bash', '/usr/bin/bash']))
    expect(shells[0]).toMatchObject({ id: 'bash', path: '/bin/bash' })
  })

  it('prioritizes SHELL environment variable when set', () => {
    const shells = detectShells(linuxProbe(['/bin/bash', '/bin/zsh'], { SHELL: '/bin/zsh' }))
    expect(shells[0]).toMatchObject({ id: 'zsh', path: '/bin/zsh' })
  })
})

describe('resolveShell', () => {
  const shells = detectShells(probe([winPs, cmd]))

  it('falls back from pwsh to Windows PowerShell', () => {
    expect(resolveShell(shells, 'pwsh')?.id).toBe('powershell')
  })

  it('falls back to the first shell when nothing matches', () => {
    expect(resolveShell(shells, 'gitbash')?.id).toBe('powershell')
  })
})

describe('integrateShell', () => {
  it('prefixes the cmd prompt with OSC 9;9', () => {
    const shell = { id: 'cmd' as const, label: 'cmd', path: cmd, args: [] }
    expect(integrateShell(shell, {}).env.PROMPT).toBe('$e]9;9;$P$e\\$P$G')
  })
})
