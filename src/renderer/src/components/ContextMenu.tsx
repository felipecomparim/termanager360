import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { historySnapshots } from '../lib/terminals'

/** Right-click menu for a terminal (sidebar item or Matrix tile header). */
export function ContextMenu(): React.JSX.Element | null {
  const menu = useStore((s) => s.contextMenu)
  const cwd = useStore((s) => s.terminals.find((t) => t.id === s.contextMenu?.id)?.cwd)
  const editorAvailable = useStore((s) => s.editorAvailable)
  const { closeContextMenu, setRenaming, duplicateTerminal, closeTerminal } = useStore.getState()
  const ref = useRef<HTMLUListElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)

  useLayoutEffect(() => {
    setConfirmClose(false)
    if (!menu || !ref.current) return setPos(null)
    const { width, height } = ref.current.getBoundingClientRect()
    setPos({
      left: Math.max(4, Math.min(menu.x, window.innerWidth - width - 4)),
      top: Math.max(4, Math.min(menu.y, window.innerHeight - height - 4))
    })
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) closeContextMenu()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') closeContextMenu()
    }
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', closeContextMenu)
    window.addEventListener('resize', closeContextMenu)
    return () => {
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', closeContextMenu)
      window.removeEventListener('resize', closeContextMenu)
    }
  }, [menu, closeContextMenu])

  if (!menu) return null
  const run = (action: () => void) => () => {
    closeContextMenu()
    action()
  }

  return (
    <ul
      ref={ref}
      className="menu context-menu"
      style={pos ?? { left: menu.x, top: menu.y, visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <li>
        <button onClick={run(() => setRenaming(menu.id, menu.place))}>
          Renomear <kbd>{window.api.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+Shift+R</kbd>
        </button>
      </li>
      <li>
        <button onClick={run(() => duplicateTerminal(menu.id))}>
          Duplicar <kbd>{window.api.platform === 'darwin' ? 'Cmd' : 'Ctrl'}+Shift+D</kbd>
        </button>
      </li>
      <li>
        <button disabled={!cwd} title={cwd} onClick={run(() => void window.api.openFolder(cwd!))}>
          {window.api.platform === 'darwin'
            ? 'Mostrar no Finder'
            : window.api.platform === 'win32'
              ? 'Abrir pasta no Explorer'
              : 'Abrir pasta'}
        </button>
      </li>
      <li>
        <button
          disabled={!cwd || !editorAvailable}
          title={editorAvailable ? cwd : 'VS Code não encontrado'}
          onClick={run(() => void window.api.editor.open(cwd!))}
        >
          Abrir com Code
        </button>
      </li>
      <li>
        <button
          title="Texto de tudo o que passou por este terminal, inclusive antes de reabrir o app"
          onClick={run(async () => {
            await window.api.history.save(historySnapshots(false, [menu.id]))
            await window.api.history.open(menu.id)
          })}
        >
          Abrir histórico
        </button>
      </li>
      <li className="separator" />
      <li>
        {/* Closing kills the process, so it takes a second click like the × button. */}
        <button
          className="danger"
          onClick={confirmClose ? run(() => closeTerminal(menu.id)) : () => setConfirmClose(true)}
        >
          {confirmClose ? 'Clique de novo para fechar' : 'Fechar terminal'}
        </button>
      </li>
    </ul>
  )
}
