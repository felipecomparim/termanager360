import { useEffect, useState } from 'react'

/** Closing kills the shell (and any agent in it), so it takes two clicks. */
export function CloseButton({ onConfirm }: { onConfirm(): void }): React.JSX.Element {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), 2500)
    return () => clearTimeout(timer)
  }, [armed])

  return (
    <button
      className={`close-button${armed ? ' armed' : ''}`}
      title={armed ? 'Clique de novo para encerrar o terminal' : 'Fechar terminal'}
      onClick={(e) => {
        e.stopPropagation()
        if (armed) onConfirm()
        else setArmed(true)
      }}
    >
      {armed ? 'fechar?' : '×'}
    </button>
  )
}
