import type { ShellId } from '@shared/types'

const LABELS: Record<ShellId, string> = {
  pwsh: 'PS7',
  powershell: 'PS',
  cmd: 'CMD',
  gitbash: 'GIT',
  zsh: 'ZSH',
  bash: 'SH'
}

export function ShellBadge({ shellId }: { shellId: ShellId }): React.JSX.Element {
  return <span className={`shell-badge shell-${shellId}`}>{LABELS[shellId] ?? shellId}</span>
}
