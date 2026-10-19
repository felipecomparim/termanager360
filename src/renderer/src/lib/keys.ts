import type { Direction } from './matrixNav'

export type AppCommand =
  | { type: 'cycle'; step: 1 | -1 }
  | { type: 'move'; direction: Direction }
  | { type: 'find' }
  | { type: 'newTerminal' }
  | { type: 'duplicate' }
  | { type: 'rename' }

const ARROWS: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down'
}

/** Maps a key event to an app command; such keys are never forwarded to the shell. */
export interface KeyInput {
  key: string
  code: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
}

export function commandFor(e: KeyInput, platform: string): AppCommand | null {
  if (e.ctrlKey && !e.altKey && !e.metaKey && e.key === 'Tab') return { type: 'cycle', step: e.shiftKey ? -1 : 1 }
  if (e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && ARROWS[e.key]) return { type: 'move', direction: ARROWS[e.key] }
  const modifier = platform === 'darwin' ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
  if (modifier && e.shiftKey && !e.altKey && e.code === 'KeyF') return { type: 'find' }
  if (modifier && e.shiftKey && !e.altKey && e.code === 'KeyT') return { type: 'newTerminal' }
  if (modifier && e.shiftKey && !e.altKey && e.code === 'KeyD') return { type: 'duplicate' }
  if (modifier && e.shiftKey && !e.altKey && e.code === 'KeyR') return { type: 'rename' }
  return null
}
