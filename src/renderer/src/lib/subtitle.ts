import type { TerminalState } from '../state/store'

/** Shell default titles (conhost exe path, MSYS "MINGW64:/path") carry no information. */
function meaningfulTitle(title: string | undefined): string | undefined {
  if (!title) return undefined
  if (/\.exe$/i.test(title.trim()) || /^MINGW(32|64)|^MSYS:/.test(title)) return undefined
  return title
}

/** Second line shown for a terminal: alert message, program title (e.g. an agent), or cwd. */
export function terminalSubtitle(t: TerminalState): string {
  if (t.attention) return t.attentionMessage || 'Aguardando você'
  if (t.exitCode !== undefined) return `Encerrado (código ${t.exitCode})`
  return meaningfulTitle(t.title) ?? t.cwd ?? ''
}
