import { ChevronRight, GripVertical, Waypoints } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import type { useWorkbenchView } from './useWorkbenchView'

type View = ReturnType<typeof useWorkbenchView>

export function OpenDrawing({ view, label = 'Open drawing' }: { view: View; label?: string }) {
  if (!view.narrow) return null
  return (
    <button ref={view.openDrawing} className="open-drawing" onClick={() => view.changePane(true)}>
      <Waypoints />
      {label}
      <ChevronRight />
    </button>
  )
}

export function StudyPanes({
  view,
  chat,
  children,
  className = '',
  as: Container = 'main',
}: {
  view: View
  chat: ReactNode
  children: ReactNode
  className?: string
  as?: 'main' | 'section'
}) {
  const { showBench, narrow, panes, resize, split } = view
  const mode = !showBench ? 'chat-only' : narrow ? 'drawing-only' : ''
  return (
    <Container
      className={`panes ${mode} ${className}`}
      ref={panes}
      style={{ '--split': `${split}%` } as CSSProperties}
    >
      {chat}
      {showBench && !narrow && (
        <div
          role="separator"
          aria-label="Resize workbench"
          aria-valuemin={30}
          aria-valuemax={55}
          aria-valuenow={split}
          aria-orientation="vertical"
          tabIndex={0}
          className="divider"
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            const rect = panes.current?.getBoundingClientRect()
            if (rect && event.currentTarget.hasPointerCapture(event.pointerId))
              resize((100 * (event.clientX - rect.left)) / rect.width)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            resize(split + (event.key === 'ArrowLeft' ? -2 : 2))
          }}
        >
          <GripVertical />
        </div>
      )}
      {children}
    </Container>
  )
}
