import { useEffect, useRef } from 'react'
import { ArrowDown, Check, X } from 'lucide-react'
import type { BeatBlock } from '../contracts'
import { MathText } from './MathText'
import { seededShuffle } from './shuffle'

type Explain = Extract<BeatBlock, { kind: 'explain' }>

function prefersReducedMotion(target: HTMLElement): boolean {
  if (target.closest('[data-motion="reduced"]')) return true
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

function isScrollable(node: HTMLElement): boolean {
  const overflow = window.getComputedStyle?.(node).overflowY
  if (overflow !== 'auto' && overflow !== 'scroll' && overflow !== 'overlay') return false
  return node.scrollHeight > node.clientHeight
}

function findScrollContainer(target: HTMLElement): HTMLElement | null {
  for (let node = target.parentElement; node; node = node.parentElement) {
    if (node === document.body || node === document.documentElement) break
    if (isScrollable(node)) return node
  }
  return null
}

// A sticky header overlays the top of the scroll area, so the page top must clear its height.
function stickyHeaderHeight(container: HTMLElement, box: DOMRect, target: HTMLElement): number {
  let offset = 0
  const module = container.closest<HTMLElement>('.module-tile') ?? container.parentElement
  const moduleHeader = module?.querySelector<HTMLElement>(':scope > .tile-header, :scope > header')
  if (moduleHeader && !container.contains(moduleHeader)) {
    const rect = moduleHeader.getBoundingClientRect()
    if (rect.height > 0 && rect.bottom > box.top) offset = Math.max(offset, rect.bottom - box.top)
  }
  for (const header of container.querySelectorAll<HTMLElement>('header, .tile-header, .pane-head, [data-sticky]')) {
    if (header === target || header.contains(target)) continue
    const inline = header.style?.position
    const position = inline === 'sticky' || inline === 'fixed' ? inline : window.getComputedStyle?.(header).position
    if (!header.classList.contains('tile-header') && position !== 'sticky' && position !== 'fixed') continue
    const rect = header.getBoundingClientRect()
    if (rect.height <= 0) continue
    if (rect.bottom > box.top && rect.top <= box.top + 2) offset = Math.max(offset, rect.bottom - box.top)
  }
  return offset
}

/**
 * Put the top of a newly shown explanation step or Beat stage just under the module header.
 * The step is placed by scrolling its module container, not the window, so the rest of the desk
 * stays still. Reduced motion (system or the room's setting) scrolls instantly.
 */
export function scrollPageToTop(target: HTMLElement | null): void {
  if (!target) return
  const behavior: ScrollBehavior = prefersReducedMotion(target) ? 'auto' : 'smooth'
  const container = findScrollContainer(target)
  if (!container) return
  const box = container.getBoundingClientRect()
  const at = target.getBoundingClientRect()
  const sticky = stickyHeaderHeight(container, box, target)
  const top = Math.max(0, at.top - box.top + container.scrollTop - sticky)
  if (typeof container.scrollTo === 'function') {
    try {
      container.scrollTo({ top, behavior })
    } catch {
      container.scrollTop = top
    }
  } else {
    container.scrollTop = top
  }
}

/**
 * A guided explanation that unfolds one idea at a time. Earlier ideas stay in view above, so it
 * reads as one continuous explanation. A step may pose a quick tap question; any answer moves
 * on (with the reason shown), because a tap checks understanding and is never an attempt.
 */
export function ExplainBlock({
  block,
  reached,
  taps,
  pointed,
  onReach,
  onTap,
  onFocusStep,
  ask,
}: {
  block: Explain
  // Index of the furthest step shown.
  reached: number
  // The choice tapped at each step, by step index.
  taps: Record<number, string>
  pointed: boolean
  onReach: (step: number) => void
  onTap: (step: number, choice: string) => void
  // Apply a step's slider position and spotlight when it becomes current.
  onFocusStep: (step: Explain['steps'][number]) => void
  ask: (text: string) => void
}) {
  const last = Math.min(reached, block.steps.length - 1)
  const current = block.steps[last]!
  const waiting = !!current.ask && taps[last] === undefined
  const done = last === block.steps.length - 1 && !waiting
  const root = useRef<HTMLDivElement>(null)
  const newest = useRef<HTMLDivElement>(null)
  const prevLast = useRef(last)
  const advanceTo = useRef<number | null>(null)

  // A guided step only moves the view when the learner presses Continue in this block.
  // External updates (teacher edits, Undo, saved-work reset) keep the learner's place and focus.
  useEffect(() => {
    onFocusStep(current)
    if (prevLast.current === last) return
    prevLast.current = last
    const target = advanceTo.current
    advanceTo.current = null
    if (target !== last) return
    scrollPageToTop(newest.current)
    const active = document.activeElement
    if (!active || active === document.body || root.current?.contains(active)) {
      newest.current?.focus({ preventScroll: true })
    }
    // Only a newly revealed step moves the view; re-renders keep the learner's place.
  }, [last])

  const continueStep = () => {
    const next = last + 1
    advanceTo.current = next
    onReach(next)
  }

  return (
    <div
      className={'beat-block beat-explain' + (pointed ? ' teacher-point' : '')}
      tabIndex={pointed ? -1 : undefined}
      ref={root}
    >
      <div className="beat-block-head">
        <span className="beat-block-tag">
          <MathText>{block.title ?? 'Explanation'}</MathText>
        </span>
        <span className="beat-explain-count" aria-hidden="true">
          {last + 1} / {block.steps.length}
        </span>
      </div>
      <ol className="beat-explain-steps">
        {block.steps.slice(0, last + 1).map((step, i) => {
          const tapped = taps[i]
          return (
            <li key={i} className={i === last ? 'current' : 'earlier'}>
              <div ref={i === last ? newest : undefined} tabIndex={-1} className="beat-explain-say">
                <MathText>{step.say}</MathText>
              </div>
              {step.ask && (
                <div className="beat-explain-ask" role="group" aria-label="Quick check">
                  <p>
                    <MathText>{step.ask.prompt}</MathText>
                  </p>
                  <div className="beat-explain-choices">
                    {seededShuffle(step.ask.choices, i + step.ask.prompt).map((choice) => {
                      const picked = tapped === choice
                      const right = choice === step.ask!.answer
                      return (
                        <button
                          key={choice}
                          type="button"
                          className={
                            'beat-explain-choice' +
                            (tapped !== undefined && right ? ' right' : '') +
                            (picked && !right ? ' wrong' : '')
                          }
                          aria-pressed={picked}
                          disabled={tapped !== undefined}
                          onClick={() => onTap(i, choice)}
                        >
                          {tapped !== undefined && right && <Check aria-hidden="true" />}
                          {picked && !right && <X aria-hidden="true" />}
                          <MathText>{choice}</MathText>
                        </button>
                      )
                    })}
                  </div>
                  {tapped !== undefined && (
                    <p className="beat-explain-why" role="status">
                      <strong>{tapped === step.ask.answer ? 'Yes. ' : 'Not quite. '}</strong>
                      <MathText>{step.ask.why}</MathText>
                    </p>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {!done && (
        <div className="beat-explain-actions">
          <button type="button" className="beat-explain-next" disabled={waiting} onClick={continueStep}>
            <ArrowDown aria-hidden="true" /> {waiting ? 'Answer to continue' : 'Continue'}
          </button>
        </div>
      )}
    </div>
  )
}
