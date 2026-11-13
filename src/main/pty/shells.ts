import { execFileSync } from 'child_process'
import { existsSync } from 'fs'
import { win32, posix } from 'path'
import type { ShellId, ShellInfo } from '@shared/types'

export interface ShellProbe {
  platform: NodeJS.Platform
  env: NodeJS.ProcessEnv
  exists(path: string): boolean
  /** Reads a REG_SZ value, or returns null. */
  readRegistry(key: string, value: string): string | null
}

export const systemProbe: ShellProbe = {
  platform: process.platform,
  env: process.env,
  exists: existsSync,
  readRegistry(key, value) {
    try {
      const out = execFileSync('reg', ['query', key, '/v', value], {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore']
      })
      const match = new RegExp(`${value}\\s+REG_\\w+\\s+(.+)`).exec(out)
      return match ? match[1].trim() : null
    } catch {
      return null
    }
  }
}

export function findOnPath(probe: ShellProbe, exe: string): string | null {
  const { delimiter, join } = probe.platform === 'win32' ? win32 : posix
  const pathVar = probe.env.PATH ?? probe.env.Path ?? ''
  for (const dir of pathVar.split(delimiter)) {
    if (!dir) continue
    const candidate = join(dir, exe)
    if (probe.exists(candidate)) return candidate
  }
  return null
}

/** Git for Windows bash.exe; never the WSL launcher in System32. */
function findGitBash(probe: ShellProbe): string | null {
  const { dirname, join } = win32
  const candidates: string[] = []
  for (const key of ['HKLM\\SOFTWARE\\GitForWindows', 'HKCU\\SOFTWARE\\GitForWindows']) {
    const installPath = probe.readRegistry(key, 'InstallPath')
    if (installPath) candidates.push(join(installPath, 'bin', 'bash.exe'))
  }
  const programFiles = [probe.env.ProgramFiles, probe.env['ProgramFiles(x86)'], probe.env.LOCALAPPDATA && join(probe.env.LOCALAPPDATA, 'Programs')]
  for (const base of programFiles) {
    if (base) candidates.push(join(base, 'Git', 'bin', 'bash.exe'))
  }
  const git = findOnPath(probe, 'git.exe')
  if (git) {
    // <root>\cmd\git.exe or <root>\mingw64\bin\git.exe
    const gitDir = dirname(git)
    candidates.push(join(gitDir, '..', 'bin', 'bash.exe'), join(gitDir, '..', '..', 'bin', 'bash.exe'))
  }
  return candidates.find((c) => probe.exists(c)) ?? null
}

function windowsShells(probe: ShellProbe): ShellInfo[] {
  const { join } = win32
  const shells: ShellInfo[] = []
  const systemRoot = probe.env.SystemRoot ?? 'C:\\Windows'

  const pwsh =
    findOnPath(probe, 'pwsh.exe') ??
    [join(probe.env.ProgramFiles ?? 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe')].find((p) => probe.exists(p))
  if (pwsh) {
    shells.push({ id: 'pwsh', label: 'PowerShell 7', path: pwsh, args: [] })
  }
  const winPowershell = join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  if (probe.exists(winPowershell)) {
    shells.push({ id: 'powershell', label: 'Windows PowerShell', path: winPowershell, args: [] })
  }

  const cmd = probe.env.ComSpec ?? join(systemRoot, 'System32', 'cmd.exe')
  if (probe.exists(cmd)) shells.push({ id: 'cmd', label: 'Prompt de Comando', path: cmd, args: [] })

  const bash = findGitBash(probe)
  if (bash) shells.push({ id: 'gitbash', label: 'Git Bash', path: bash, args: ['--login', '-i'] })

  return shells
}

function posixShells(probe: ShellProbe): ShellInfo[] {
  const shells: ShellInfo[] = []
  const candidates =
    probe.platform === 'darwin'
      ? ([
          ['zsh', 'zsh', ['/bin/zsh', '/usr/bin/zsh', '/opt/homebrew/bin/zsh']],
          ['bash', 'bash', ['/bin/bash', '/usr/bin/bash', '/opt/homebrew/bin/bash']]
        ] as const)
      : ([
          ['bash', 'bash', ['/bin/bash', '/usr/bin/bash']],
          ['zsh', 'zsh', ['/bin/zsh', '/usr/bin/zsh', '/usr/local/bin/zsh']]
        ] as const)
  for (const [id, label, paths] of candidates) {
    const path = paths.find((p) => probe.exists(p))
    if (path) shells.push({ id, label, path, args: ['-l'] })
  }
  const defaultShell = probe.env.SHELL
  if (defaultShell) {
    const idx = shells.findIndex((s) => s.path === defaultShell)
    if (idx > 0) {
      const [favored] = shells.splice(idx, 1)
      shells.unshift(favored)
    }
  }
  return shells
}

export function detectShells(probe: ShellProbe = systemProbe): ShellInfo[] {
  return probe.platform === 'win32' ? windowsShells(probe) : posixShells(probe)
}

/** Picks the requested shell, falling back to a close relative, then to the first available. */
export function resolveShell(shells: ShellInfo[], id: ShellId): ShellInfo | undefined {
  const fallbacks: Record<ShellId, ShellId[]> = {
    pwsh: ['pwsh', 'powershell'],
    powershell: ['powershell', 'pwsh'],
    cmd: ['cmd'],
    gitbash: ['gitbash', 'bash'],
    zsh: ['zsh', 'bash'],
    bash: ['bash', 'gitbash', 'zsh']
  }
  for (const candidate of fallbacks[id] ?? []) {
    const shell = shells.find((s) => s.id === candidate)
    if (shell) return shell
  }
  return shells[0]
}

/**
 * Shell integration: makes each shell report its working directory on every
 * prompt (OSC 9;9 or OSC 7) so the session can be restored in the same place.
 * Everything is injected inline, so no script file or execution policy change is needed.
 */
export function integrateShell(shell: ShellInfo, env: Record<string, string>): { args: string[]; env: Record<string, string> } {
  switch (shell.id) {
    case 'pwsh':
    case 'powershell': {
      const script = [
        '$global:__tm360Prompt = $function:prompt',
        'function global:prompt {',
        '  $loc = $executionContext.SessionState.Path.CurrentLocation',
        '  $out = & $global:__tm360Prompt',
        "  if ($loc.Provider.Name -eq 'FileSystem') { \"$([char]27)]9;9;`\"$($loc.ProviderPath)`\"$([char]27)\\\" + $out } else { $out }",
        '}'
      ].join('\n')
      return { args: ['-NoLogo', '-NoExit', '-Command', script], env }
    }
    case 'cmd':
      return { args: [], env: { ...env, PROMPT: '$e]9;9;$P$e\\' + (env.PROMPT || '$P$G') } }
    case 'gitbash':
    case 'bash':
      return {
        args: shell.args,
        env: { ...env, PROMPT_COMMAND: `printf '\\033]7;file://%s%s\\033\\\\' "\${HOSTNAME}" "\${PWD}"` }
      }
    default:
      return { args: shell.args, env }
  }
}
