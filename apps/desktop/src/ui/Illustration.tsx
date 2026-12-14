import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { animateFigure } from './figureMotion'
import './illustration.css'

export const StaticDrawing = createContext(false)
const Seen = createContext<Set<string> | null>(null)

export function DrawingSession({ children }: { children: ReactNode }) {
  const [seen] = useState(() => new Set<string>())
  return <Seen value={seen}>{children}</Seen>
}

type Props = {
  identity: string
  label: string
  viewBox: string
  children: ReactNode
  labels?: ReactNode
  note?: string
  controls?: ReactNode
  hideRedraw?: boolean
  /** Interactive children (sliders/buttons) need group semantics so they are not flattened. */
  interactive?: boolean
}

// Only local components supply SVG. The host owns motion and never advances the activity.
export function Illustration({ identity, label, viewBox, children, labels, note, controls, hideRedraw, interactive }: Props) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const seen = useContext(Seen)
  const preview=useContext(StaticDrawing)
  const finish = useRef<() => void>(undefined)
  function stop() {
    finish.current?.()
    finish.current = undefined
  }
  function redraw() {
    stop()
    if (svg.current) finish.current = animateFigure(svg.current)
  }
  useLayoutEffect(() => {
    if(preview)return
    if (!seen?.has(identity)) {
      seen?.add(identity)
      redraw()
    }
    document.addEventListener('pointerdown', stop, true)
    document.addEventListener('keydown', stop, true)
    return () => {
      stop()
      document.removeEventListener('pointerdown', stop, true)
      document.removeEventListener('keydown', stop, true)
    }
  }, [identity, seen, preview])
  if(preview)return <svg viewBox={viewBox} role={interactive ? 'group' : 'img'} aria-label={label}>{children}</svg>

  return <div className="illustration">
    <div className="plate">
      <svg id={id} ref={svg} viewBox={viewBox} role={interactive ? 'group' : 'img'} aria-label={label}>
        {children}
      </svg>
      {labels}
    </div>
    {(controls || !hideRedraw) && (
      <div className="drawing-controls" role="group" aria-label="Drawing controls">
        {controls}
        {!hideRedraw && <button type="button" className="outline redraw" onClick={redraw}><RotateCcw />Redraw</button>}
      </div>
    )}
    {note && <aside className="figure-note">{note}</aside>}
  </div>
}

// When the HTML keys move below a small drawing, keep their letters at the ends of the leaders.
export function Leader({ letter, x, y, line, selected }: {
  letter: string; x: number; y: number; line: string; selected: boolean
}) {
  return <g aria-hidden="true">
    <path d={`M${x} ${y}${line}`} stroke="currentColor" fill="none" strokeWidth={selected ? 3 : 1.25} />
    <g className="leader-key" transform={`translate(${x} ${y})`}>
      <rect x="-19" y="-19" width="38" height="38" rx="5" stroke="currentColor"
        fill={selected ? 'var(--action)' : 'var(--canvas)'} strokeWidth="2" />
      <text textAnchor="middle" y="10" style={{ fontSize: 'calc(28px * var(--access-type, 1))' }} fontWeight="bold"
        fill={selected ? 'var(--on-action)' : 'currentColor'}>{letter}</text>
    </g>
  </g>
}
