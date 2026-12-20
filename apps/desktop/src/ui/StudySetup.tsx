import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'

export function Modal({
  title,
  close,
  className,
  children,
  initialFocus,
  onCancel,
}: {
  title: string
  close: () => void
  className?: string
  children: ReactNode
  /** The control that should hold focus once the dialog is open, such as its first field. */
  initialFocus?: RefObject<HTMLElement | null>
  /** Escape or the dialog's own cancel. It defaults to closing. */
  onCancel?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current!
    const before = document.activeElement
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    const target = initialFocus?.current ?? element.querySelector<HTMLInputElement>('input[required]')
    target?.focus()
    return () => {
      element.close?.()
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [])
  const cancel = onCancel ?? close
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      onKeyDown={(e) => {
        // A web view may not turn Escape into a cancel event. Handle it inside the dialog, so a
        // key pressed anywhere else never closes the panel, and let a field handle it first.
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          cancel()
        }
      }}
      className={className ? 'study-modal ' + className : 'study-modal'}
    >
      <div className="study-line">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={cancel}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
