import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import katex from 'katex'
import { MessageSquare } from 'lucide-react'
import { markEquationParts, trustPartData } from './equationParts'
import { MathText } from './MathText'

export type EquationPart = { symbol: string; label: string; role?: string; note?: string; color?: string }

// The shared pigment order formula terms use. Beat entries keep their chosen colour;
// older Bank entries without one take these in order so equation and legend still match.
export const formulaPigments = ['mint', 'gold', 'clay', 'violet', 'ink', 'sky'] as const

type Shown = { part: number; pinned: boolean; x: number; y: number }

/**
 * A display equation whose terms explain themselves: hover a symbol to see what it is, click
 * it to keep that open (with Ask), or focus the equation and use the arrow keys. Terms the app
 * cannot find in the LaTeX are listed quietly underneath so none is unreachable.
 */
export function AnnotatedEquation({
  latex,
  parts,
  label,
  onAsk,
  showMissing = true,
}: {
  latex: string
  parts: EquationPart[]
  label: string
  onAsk?: (part: EquationPart) => void
  showMissing?: boolean
}) {
  const marked = useMemo(() => markEquationParts(latex, parts.map((p) => p.symbol)), [latex, parts])
  const host = useRef<HTMLDivElement>(null)
  const math = useRef<HTMLSpanElement>(null)
  const liveId = useId()
  const [shown, setShown] = useState<Shown>()

  useEffect(() => {
    const el = math.current!
    try {
      katex.render(marked.latex, el, {
        trust: trustPartData,
        strict: 'ignore',
        maxSize: 10,
        maxExpand: 300,
        throwOnError: true,
        displayMode: true,
      })
    } catch {
      el.textContent = latex
    }
    for (const node of el.querySelectorAll<HTMLElement>('[data-part]')) {
      const index = Number(node.dataset.part)
      const p = parts[index]
      node.classList.add('eq-term', 'pigment-' + (p?.color ?? 'mint'))
    }
  }, [marked.latex, latex, parts])

  // Highlight every occurrence of the shown term.
  useEffect(() => {
    for (const node of math.current?.querySelectorAll<HTMLElement>('[data-part]') ?? [])
      node.classList.toggle('active', shown !== undefined && Number(node.dataset.part) === shown.part)
  }, [shown])

  // A kept-open explanation closes when the learner clicks anywhere else.
  useEffect(() => {
    if (!shown?.pinned) return
    const away = (e: Event) => {
      if (!host.current?.contains(e.target as Node)) setShown(undefined)
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [shown?.pinned])

  const place = (part: number, pinned: boolean, target?: Element | null) => {
    const box = host.current?.getBoundingClientRect()
    const node = target ?? math.current?.querySelector(`[data-part="${part}"]`)
    const at = node?.getBoundingClientRect()
    const x = box && at ? at.left - box.left + at.width / 2 : (box?.width ?? 0) / 2
    const y = box && at ? at.bottom - box.top : (box?.height ?? 0)
    setShown({ part, pinned, x, y })
  }
  const termAt = (target: EventTarget) => (target as Element).closest?.('[data-part]') as HTMLElement | null

  const onOver = (e: PointerEvent) => {
    const term = termAt(e.target)
    if (term && !shown?.pinned) place(Number(term.dataset.part), false, term)
  }
  const onLeave = () => {
    if (!shown?.pinned) setShown(undefined)
  }
  const onFocus = (e: React.FocusEvent) => {
    const term = termAt(e.target)
    if (term) {
      const part = Number(term.dataset.part)
      if (shown?.pinned && shown.part === part) return
      place(part, false, term)
      return
    }
    // The equation itself is the one keyboard stop: start on the first term unpinned so the
    // arrow keys, live announcement and Enter have an active part. Any other control (a chip
    // or Ask) is not a term, so an unpinned hover/arrow tooltip closes instead of sticking.
    if ((e.target as Element).classList?.contains('eq-math')) {
      if (!shown?.pinned) place(0, false)
    } else if (shown && !shown.pinned) {
      setShown(undefined)
    }
  }
  const onBlur = (e: React.FocusEvent) => {
    if (shown?.pinned) return
    const next = e.relatedTarget as Node | null
    if (!next || !host.current?.contains(next)) setShown(undefined)
  }
  const onClick = (e: React.MouseEvent) => {
    const term = termAt(e.target)
    if (!term) return
    const part = Number(term.dataset.part)
    if (shown?.pinned && shown.part === part) setShown(undefined)
    else place(part, true, term)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && shown) {
      e.preventDefault()
      e.stopPropagation()
      setShown(undefined)
      return
    }
    if (!parts.length) return
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest('button')) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      const step = e.key === 'ArrowRight' ? 1 : -1
      const next = shown ? (shown.part + step + parts.length) % parts.length : step > 0 ? 0 : parts.length - 1
      place(next, shown?.pinned ?? false)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (shown) place(shown.part, true)
      else place(0, true)
    }
  }

  const part = shown ? parts[shown.part] : undefined
  const missing = showMissing ? parts.map((p, i) => ({ p, i })).filter(({ i }) => !marked.found[i]) : []
  return (
    <div
      className="eq-annotated"
      ref={host}
      onPointerOver={onOver}
      onPointerLeave={onLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      onClick={onClick}
      onKeyDown={onKey}
    >
      <div
        className="eq-math"
        role="group"
        tabIndex={parts.length ? 0 : undefined}
        aria-label={parts.length ? `${label}. Use the arrow keys to hear what each term means.` : label}
        aria-describedby={parts.length ? liveId : undefined}
      >
        <span ref={math} />
      </div>
      {part && shown && (
        <div
          className={'eq-tip pigment-' + (part.color ?? 'mint') + (shown.pinned ? ' pinned' : '')}
          style={{ left: shown.x, top: shown.y }}
          role="note"
        >
          <strong>
            <MathText>{`$${part.symbol}$`}</MathText> <MathText>{part.label}</MathText>
          </strong>
          {part.role && (
            <span>
              <MathText>{part.role}</MathText>
            </span>
          )}
          {part.note && (
            <small>
              <MathText>{part.note}</MathText>
            </small>
          )}
          {shown.pinned && onAsk && (
            <button type="button" className="beat-mini-btn" onClick={() => onAsk(part)}>
              <MessageSquare aria-hidden="true" /> Ask about this
            </button>
          )}
        </div>
      )}
      <p className="eq-live" id={liveId} aria-live="polite">
        {part ? (part.role ? `${part.label}: ${part.role}` : part.label) : ''}
      </p>
      {missing.length > 0 && (
        <div className="eq-also eq-legend" role="group" aria-label="Other terms in this formula">
          {missing.map(({ p, i }) => (
            <button
              key={i}
              type="button"
              className={'eq-also-term eq-legend-chip pigment-' + (p.color ?? 'mint')}
              onClick={() => place(i, true)}
            >
              <span className="eq-legend-glyph">
                <MathText>{`$${p.symbol}$`}</MathText>
              </span>
              <span className="eq-legend-label">
                <MathText>{p.label}</MathText>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
