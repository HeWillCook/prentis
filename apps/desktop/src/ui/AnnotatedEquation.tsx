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
type Box = { left: number; top: number; right: number; bottom: number }
type TermBox = { part: number; rects: Box[] }
type RectCache = { host: Box; terms: TermBox[] }

const hitSlop = 6

function boxOf(rect: Box): Box {
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
}

function rectsOf(node: Element): Box[] {
  const out: Box[] = []
  const client = typeof node.getClientRects === 'function' ? Array.from(node.getClientRects()) : []
  for (const rect of client) {
    if (rect.width > 0 || rect.height > 0) out.push(boxOf(rect))
  }
  if (!out.length) out.push(boxOf(node.getBoundingClientRect()))
  return out
}

function boxDistance(box: Box, x: number, y: number): number {
  const dx = x < box.left ? box.left - x : x > box.right ? x - box.right : 0
  const dy = y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0
  return Math.hypot(dx, dy)
}

function centerDistance(box: Box, x: number, y: number): number {
  return Math.hypot(x - (box.left + box.right) / 2, y - (box.top + box.bottom) / 2)
}

// The nearest term within the small tolerance; equal edge distance goes to the nearer centre.
function nearestTerm(
  cache: RectCache,
  x: number,
  y: number,
): { part: number; rect: Box; distance: number; center: number } | undefined {
  let best: { part: number; rect: Box; distance: number; center: number } | undefined
  for (const term of cache.terms) {
    for (const rect of term.rects) {
      const distance = boxDistance(rect, x, y)
      if (distance > hitSlop) continue
      const center = centerDistance(rect, x, y)
      if (
        !best ||
        distance < best.distance - 1e-6 ||
        (Math.abs(distance - best.distance) <= 1e-6 && center < best.center - 1e-6)
      ) {
        best = { part: term.part, rect, distance, center }
      }
    }
  }
  return best
}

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
  activePart,
  onActivePart,
}: {
  latex: string
  parts: EquationPart[]
  label: string
  onAsk?: (part: EquationPart) => void
  showMissing?: boolean
  /** A part highlighted from outside, such as its matching legend card. */
  activePart?: number
  /** Reports the part currently hovered, focused or stepped to, or undefined when cleared. */
  onActivePart?: (part: number | undefined) => void
}) {
  const partsRef = useRef(parts)
  partsRef.current = parts
  const symbolKey = parts.map((p) => p.symbol).join('\u0000')
  const colorKey = parts.map((p) => p.color ?? 'mint').join('\u0000')
  const marked = useMemo(
    () => markEquationParts(latex, partsRef.current.map((p) => p.symbol)),
    [latex, symbolKey],
  )
  const host = useRef<HTMLDivElement>(null)
  const math = useRef<HTMLSpanElement>(null)
  const liveId = useId()
  const rects = useRef<RectCache | undefined>(undefined)
  const activeCallback = useRef(onActivePart)
  activeCallback.current = onActivePart
  const [shown, setShown] = useState<Shown>()

  function measure(): RectCache | undefined {
    const hostEl = host.current
    const mathEl = math.current
    if (!hostEl || !mathEl) return undefined
    const byPart = new Map<number, Box[]>()
    for (const node of mathEl.querySelectorAll<HTMLElement>('[data-part]')) {
      const part = Number(node.dataset.part)
      const list = byPart.get(part) ?? []
      list.push(...rectsOf(node))
      byPart.set(part, list)
    }
    const next: RectCache = {
      host: boxOf(hostEl.getBoundingClientRect()),
      terms: [...byPart].map(([part, boxes]) => ({ part, rects: boxes })),
    }
    rects.current = next
    return next
  }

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
      const p = partsRef.current[index]
      if (node.querySelector('.mfrac, .sqrt')) node.classList.add('eq-stacked')
      node.classList.add('eq-term', 'pigment-' + (p?.color ?? 'mint'))
    }
    rects.current = undefined
  }, [marked.latex, latex, colorKey])

  // Cached glyph rects stay true through scrolling and resizing without a layout read per move.
  useEffect(() => {
    const refresh = () => {
      if (rects.current) measure()
    }
    window.addEventListener('resize', refresh)
    window.addEventListener('scroll', refresh, true)
    return () => {
      window.removeEventListener('resize', refresh)
      window.removeEventListener('scroll', refresh, true)
    }
  }, [marked.latex, latex])

  // Highlight every occurrence of the active term, whether hovered here or paired from outside.
  const highlightedPart = activePart ?? shown?.part
  useEffect(() => {
    for (const node of math.current?.querySelectorAll<HTMLElement>('[data-part]') ?? [])
      node.classList.toggle(
        'active',
        highlightedPart !== undefined && Number(node.dataset.part) === highlightedPart,
      )
  }, [highlightedPart, marked.latex, colorKey])

  // Keep a host such as the Bank legend in step with the term the learner is on.
  useEffect(() => {
    activeCallback.current?.(shown?.part)
  }, [shown?.part])

  // A kept-open explanation closes when the learner clicks anywhere else.
  useEffect(() => {
    if (!shown?.pinned) return
    const away = (e: Event) => {
      if (!host.current?.contains(e.target as Node)) setShown(undefined)
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [shown?.pinned])

  const place = (part: number, pinned: boolean, target?: Element | null, cached?: Box, cachedHost?: Box) => {
    const box = cachedHost ?? (host.current ? boxOf(host.current.getBoundingClientRect()) : undefined)
    const node = target ?? math.current?.querySelector(`[data-part="${part}"]`)
    const at = cached ?? (node ? boxOf(node.getBoundingClientRect()) : undefined)
    const x = box && at ? at.left - box.left + (at.right - at.left) / 2 : box ? (box.right - box.left) / 2 : 0
    const y = box && at ? at.bottom - box.top : box ? box.bottom - box.top : 0
    setShown({ part, pinned, x, y })
  }
  const termAt = (target: EventTarget) => (target as Element).closest?.('[data-part]') as HTMLElement | null
  const onEnter = () => {
    measure()
  }
  const onMove = (e: PointerEvent) => {
    if (shown?.pinned) return
    const cache = rects.current ?? measure()
    const hit = cache ? nearestTerm(cache, e.clientX, e.clientY) : undefined
    if (!hit) {
      if (shown) setShown(undefined)
      return
    }
    if (shown && shown.part === hit.part) return
    place(hit.part, false, undefined, hit.rect, cache!.host)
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
    const target = e.target as Element
    if (target.closest?.('button, .eq-also, .eq-tip')) return
    const cache = rects.current ?? measure()
    const hasRealRects = !!cache?.terms.some((term) =>
      term.rects.some((box) => box.right > box.left || box.bottom > box.top),
    )
    const hit = cache ? nearestTerm(cache, e.clientX, e.clientY) : undefined
    const fallback = hasRealRects ? undefined : termAt(e.target)
    const part = hit ? hit.part : fallback ? Number(fallback.dataset.part) : undefined
    if (part === undefined) return
    if (shown?.pinned && shown.part === part) {
      setShown(undefined)
      return
    }
    if (hit && cache) place(part, true, fallback ?? undefined, hit.rect, cache.host)
    else place(part, true, fallback)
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
      onPointerEnter={onEnter}
      onPointerMove={onMove}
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
        onPointerEnter={onEnter}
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
