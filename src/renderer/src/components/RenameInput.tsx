import { useRef } from 'react'
import { useStore } from '../state/store'
import { focusTerminal } from '../lib/terminals'

/** Inline name editor; Enter or blur commits, Escape cancels. Keyboard exits hand focus back to the terminal. */
export function RenameInput({ id, name }: { id: string; name: string }): React.JSX.Element {
  const { rename, setRenaming } = useStore.getState()
  const cancelled = useRef(false)

  return (
    <input
      className="rename-input"
      autoFocus
      defaultValue={name}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onBlur={(e) => {
        if (!cancelled.current) rename(id, e.currentTarget.value)
        setRenaming(null)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return
        e.preventDefault()
        cancelled.current = e.key === 'Escape'
        e.currentTarget.blur()
        const { activeId } = useStore.getState()
        if (activeId) focusTerminal(activeId)
      }}
    />
  )
}
