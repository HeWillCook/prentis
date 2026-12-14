// Quiet motion for what a reply adds to the desk. A new card fades in and settles a short
// way into the slot the layout gave it; a note the teacher leaves is simply there. The
// teacher sprite stays at Home: no flight, no carried bubble, no typing.
// Every piece is in the document from frame 1 (motion is visual only).

export const arrivalTimes = {
  // A new card settles into its slot after its neighbours start sliding aside.
  delay: 120,
  settle: 420,
  // The brief glow on what a note points at.
  glow: 520,
} as const

export type EntryEdge = 'left' | 'right' | 'top'

export type RectLike = {
  left: number
  top: number
  width: number
  height: number
}

/**
 * The side a newly placed card settles in from:
 * left-side cards from the left, right-side cards from the right, centred cards from above.
 */
export function chooseEntryEdge(card: RectLike, stage: RectLike): EntryEdge {
  if (stage.width <= 0 || stage.height <= 0) return 'right'
  const cx = (card.left - stage.left + card.width / 2) / stage.width
  if (cx < 0.44) return 'left'
  if (cx > 0.56) return 'right'
  return 'top'
}

type Options = {
  // The desk stage container, used to pick the side the card settles in from.
  stage?: HTMLElement | null
  // Called once when the motion completes or is interrupted.
  onFinish?: () => void
}

// How far a new card travels into its slot: a settle, not a flight across the desk.
export const ENTRY_TRAVEL = 24
const SETTLE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'

function quietly(target: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions, onFinish?: () => void) {
  if (document.hidden || typeof target.animate !== 'function') {
    onFinish?.()
    return () => {}
  }
  let done = false
  let run: Animation | undefined
  const finish = () => {
    if (done) return
    done = true
    run?.cancel()
    onFinish?.()
  }
  try {
    run = target.animate(frames, timing)
    run.onfinish = finish
  } catch {
    // Older webviews can implement animate() without every timing feature.
    finish()
  }
  return finish
}

export function assemble(card: HTMLElement, { stage, onFinish }: Options = {}): () => void {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return quietly(card, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out', fill: 'backwards' }, onFinish)
  }
  const host = stage ?? card.closest<HTMLElement>('.desk-stage') ?? card.parentElement
  const box = card.getBoundingClientRect()
  const area = host?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 }
  const edge = chooseEntryEdge(box, area)
  const x = edge === 'right' ? ENTRY_TRAVEL : edge === 'left' ? -ENTRY_TRAVEL : 0
  const y = edge === 'top' ? -ENTRY_TRAVEL : 0
  return quietly(
    card,
    [
      { opacity: 0, transform: `translate3d(${x}px, ${y}px, 0) scale(0.985)` },
      { opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)' },
    ],
    { delay: arrivalTimes.delay, duration: arrivalTimes.settle, easing: SETTLE_EASE, fill: 'backwards' },
    onFinish,
  )
}

// Resolve a visible target, falling back to the tile header when it is scrolled out of view.
function visibleTargetElement(target: HTMLElement): HTMLElement {
  const scrollHost = target.closest<HTMLElement>('.tile-body')
  if (!scrollHost) return target
  const hostRect = scrollHost.getBoundingClientRect()
  const rect = target.getBoundingClientRect()
  if (hostRect.height <= 0 || rect.height <= 0) return target
  const visible = rect.bottom > hostRect.top + 8 && rect.top < hostRect.bottom - 8
  if (visible) return target
  return target.closest<HTMLElement>('.module-tile')?.querySelector<HTMLElement>('.tile-header') ?? target
}

/** A note or target the teacher points at: already in place, with a brief glow so the eye finds it. */
export function glideToTarget(target: HTMLElement, onFinish?: () => void): () => void {
  const resolved = visibleTargetElement(target)
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  return quietly(
    resolved,
    [{ opacity: 0.72 }, { opacity: 1 }],
    { duration: reduced ? 150 : arrivalTimes.glow, easing: 'ease-out' },
    onFinish,
  )
}
