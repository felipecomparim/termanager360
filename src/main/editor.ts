import { spawn } from 'child_process'
import { statSync } from 'fs'
import { win32 } from 'path'
import { findOnPath, systemProbe, type ShellProbe } from './pty/shells'

/**
 * Finds the VS Code executable. On Windows we launch Code.exe directly (as its
 * own "Open with" registry entry does) rather than bin\code.cmd, because a .cmd
 * needs a shell and a folder name containing `&` would then run as a command.
 */
export function detectVsCode(probe: ShellProbe = systemProbe): string | null {
  if (probe.platform === 'win32') {
    const { dirname, join } = win32
    const cli = findOnPath(probe, 'code.cmd')
    const candidates = [
      cli && join(dirname(dirname(cli)), 'Code.exe'),
      probe.env.LOCALAPPDATA && join(probe.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'),
      probe.env.ProgramFiles && join(probe.env.ProgramFiles, 'Microsoft VS Code', 'Code.exe')
    ]
    return candidates.find((c): c is string => !!c && probe.exists(c)) ?? null
  }
  if (probe.platform === 'darwin') {
    const app = '/Applications/Visual Studio Code.app'
    return probe.exists(app) ? app : null
  }
  return findOnPath(probe, 'code')
}

/** Opens `folder` in VS Code; resolves to an error message, or '' on success. */
export function openInVsCode(editor: string | null, folder: string): Promise<string> {
  if (!editor) return Promise.resolve('VS Code não encontrado')
  try {
    if (!statSync(folder).isDirectory()) return Promise.resolve('Não é uma pasta')
  } catch {
    return Promise.resolve('Pasta não encontrada')
  }
  const [command, args] = process.platform === 'darwin' ? ['open', ['-a', editor, folder]] : [editor, [folder]]
  // Our own Electron variables would make Code.exe start in the wrong mode.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('ELECTRON_')))
  return new Promise((resolve) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: false, env })
    child.once('error', (err) => resolve(err.message))
    child.once('spawn', () => {
      child.unref()
      resolve('')
    })
  })
}
