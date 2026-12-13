// The single teacher sprite pulls a newly arrived module smoothly onto the desk
// from the nearest sensible off-screen edge, writes/drops the module's opening
// message onto the note slot, and glides calmly back to its Home dock.
// Every piece is in the document and readable from frame 1; the real sprite
// moves via relative offsets and never clones itself.

export const assemblyTimes = {
  fetch: 280,
  pull: 760,
  place: 360,
  write: 540,
  settle: 220,
  returnHome: 480,
  deadline: 3000,
} as const

export const glideTimes = {
  approach: 460,
  write: 680,
  settle: 240,
  returnHome: 480,
  deadline: 2250,
} as const

export type EntryEdge = 'left' | 'right' | 'top'

export type RectLike = {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Pick the most natural off-screen entry edge for a newly placed module:
 * - Left-side modules pull in from the left edge.
 * - Right-side modules pull in from the right edge.
 * - Centered modules pull down from the top edge (or from the right if low,
 *   avoiding crossing over the floating composer bar).
 */
export function chooseEntryEdge(card: RectLike, stage: RectLike): EntryEdge {
  if (stage.width <= 0 || stage.height <= 0) return 'right'
  const cx = (card.left - stage.left + card.width / 2) / stage.width
  const cy = (card.top - stage.top + card.height / 2) / stage.height
  if (cx < 0.44) return 'left'
  if (cx > 0.56) return 'right'
  return cy <= 0.54 ? 'top' : 'right'
}

type Options = {
  // Optional inner body element (preserved for call-site clarity).
  content?: HTMLElement | null
  // The single teacher sprite actor that leaves from and returns to its resting perch.
  home?: HTMLElement | null
  // The desk stage container defining off-screen boundaries.
  stage?: HTMLElement | null
  // The narrow stacked layout glides the card in softly with no sprite flight.
  fly?: boolean
  // Called once when the gesture completes or is interrupted.
  onFinish?: () => void
}

const EDGE_MARGIN = 24
const FETCH_EASE = 'cubic-bezier(0.32, 0, 0.2, 1)'
const PULL_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const SMOOTH_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const WRITE_EASE = 'cubic-bezier(0.25, 0.1, 0.25, 1)'

export function assemble(card: HTMLElement, { home, stage, fly = true, onFinish }: Options = {}): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (document.hidden || !card.animate) {
    onFinish?.()
    return () => {}
  }
  const runs: Animation[] = []
  const overlays: Element[] = []
  let done = false
  const deadline = window.setTimeout(finish, assemblyTimes.deadline)
  const listeners: [EventTarget, string][] = [
    [document, 'pointerdown'],
    [document, 'keydown'],
    [document, 'visibilitychange'],
  ]
  function finish() {
    if (done) return
    done = true
    window.clearTimeout(deadline)
    for (const [target, type] of listeners) target.removeEventListener(type, finish, true)
    motion?.removeEventListener('change', finish)
    for (const run of runs) run.cancel()
    for (const overlay of overlays) overlay.remove()
    if (home) delete home.dataset.performing
    onFinish?.()
  }
  for (const [target, type] of listeners) target.addEventListener(type, finish, true)
  motion?.addEventListener('change', finish)

  try {
    if (motion?.matches) {
      runs.push(card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out', fill: 'backwards' }))
      runs[0]!.onfinish = finish
      return finish
    }

    if (!fly) {
      runs.push(
        card.animate(
          [
            { opacity: 0, transform: 'translate3d(0px, 16px, 0) scale(0.99)' },
            { opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)' },
          ],
          { duration: 360, easing: PULL_EASE, fill: 'backwards' },
        ),
      )
      runs[0]!.onfinish = finish
      return finish
    }

    const host = stage ?? card.closest<HTMLElement>('.desk-stage') ?? card.parentElement
    const stageRect = host
      ? host.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth || 1280, height: window.innerHeight || 720 }
    const box = card.getBoundingClientRect()
    const cardLeft = box.left - stageRect.left
    const cardTop = box.top - stageRect.top
    const cardW = box.width || 480
    const cardH = box.height || 360

    // Measure any opening intro note BEFORE animating so we know its exact final resting slot.
    const introNote = card.querySelector<HTMLElement>('.module-intro-note')
    const introContent = introNote?.querySelector<HTMLElement>('.module-note-content')
    const introBox = introNote ? introNote.getBoundingClientRect() : null
    const hasIntroDrop = !!(
      host &&
      home &&
      typeof home.animate === 'function' &&
      introNote &&
      introContent &&
      introBox
    )

    const edge = chooseEntryEdge(
      { left: box.left, top: box.top, width: cardW, height: cardH },
      { left: stageRect.left, top: stageRect.top, width: stageRect.width, height: stageRect.height },
    )

    // Off-screen starting vector for the card so it emerges cleanly from the chosen desk edge.
    let offX = 0
    let offY = 0
    if (edge === 'right') {
      offX = Math.round(Math.max(cardW, stageRect.width - cardLeft) + EDGE_MARGIN)
    } else if (edge === 'left') {
      offX = -Math.round(Math.max(cardW, cardLeft + cardW) + EDGE_MARGIN)
    } else {
      offY = -Math.round(Math.max(cardH, cardTop + cardH) + EDGE_MARGIN)
    }

    const { fetch, pull, place, write, settle, returnHome } = assemblyTimes
    const cardTotal = fetch + pull
    const fetchFrac = fetch / cardTotal

    // Card waits just off-screen while the sprite fetches it, then glides smoothly into its frame.
    runs.push(
      card.animate(
        [
          {
            transform: `translate3d(${offX}px, ${offY}px, 0) scale(0.985)`,
            opacity: 0,
            offset: 0,
            easing: 'linear',
          },
          {
            transform: `translate3d(${offX}px, ${offY}px, 0) scale(0.985)`,
            opacity: 0.96,
            offset: fetchFrac,
            easing: PULL_EASE,
          },
          {
            transform: 'translate3d(0px, 0px, 0) scale(1)',
            opacity: 1,
            offset: 1,
          },
        ],
        { duration: cardTotal, fill: 'backwards' },
      ),
    )

    // The ONE real sprite fetches the card, pulls it smoothly onto the desk carrying its
    // message bubble, moves calmly to the note slot, writes/leaves the message there,
    // pauses briefly to finish, and glides back to its Home dock.
    if (home && typeof home.animate === 'function') {
      home.dataset.performing = 'true'
      const homeRect = home.getBoundingClientRect()
      const size = homeRect.width || 38
      const fromX = homeRect.left - stageRect.left
      const fromY = homeRect.top - stageRect.top

      // Resting grab point on the card's leading rim (the edge facing the desk).
      let grabEndX: number
      let grabEndY: number
      if (edge === 'right') {
        grabEndX = cardLeft - size * 0.5
        grabEndY = cardTop + cardH * 0.5 - size * 0.5
      } else if (edge === 'left') {
        grabEndX = cardLeft + cardW - size * 0.5
        grabEndY = cardTop + cardH * 0.5 - size * 0.5
      } else {
        grabEndX = cardLeft + cardW * 0.5 - size * 0.5
        grabEndY = cardTop + cardH - size * 0.5
      }

      // Starting grab point equals grabEnd + (offX, offY), keeping sprite locked to the rim.
      const grabStartX = grabEndX + offX
      const grabStartY = grabEndY + offY

      if (hasIntroDrop && introNote && introContent && introBox && host) {
        const dropTargetX = introBox.left - stageRect.left
        const dropTargetY = introBox.top - stageRect.top
        const noteW = introBox.width || 280
        const writeStartX = Math.max(8, dropTargetX - size * 0.4)
        const writeStartY = Math.max(8, dropTargetY - size * 0.35)
        const writeEndX = Math.min(stageRect.width - size - 8, writeStartX + Math.min(220, noteW * 0.58))
        const writeEndY = writeStartY

        const total = fetch + pull + place + write + settle + returnHome
        const tFetch = fetch / total
        const tPull = (fetch + pull) / total
        const tPlace = (fetch + pull + place) / total
        const tWrite = (fetch + pull + place + write) / total
        const tSettle = (fetch + pull + place + write + settle) / total

        runs.push(
          home.animate(
            [
              {
                transform: 'translate3d(0px, 0px, 0)',
                offset: 0,
                easing: FETCH_EASE,
              },
              {
                transform: `translate3d(${Math.round(grabStartX - fromX)}px, ${Math.round(grabStartY - fromY)}px, 0)`,
                offset: tFetch,
                easing: PULL_EASE,
              },
              {
                transform: `translate3d(${Math.round(grabEndX - fromX)}px, ${Math.round(grabEndY - fromY)}px, 0)`,
                offset: tPull,
                easing: SMOOTH_EASE,
              },
              {
                transform: `translate3d(${Math.round(writeStartX - fromX)}px, ${Math.round(writeStartY - fromY)}px, 0)`,
                offset: tPlace,
                easing: WRITE_EASE,
              },
              {
                transform: `translate3d(${Math.round(writeEndX - fromX)}px, ${Math.round(writeEndY - fromY)}px, 0)`,
                offset: tWrite,
                easing: 'ease-out',
              },
              {
                transform: `translate3d(${Math.round(writeEndX - fromX)}px, ${Math.round(writeEndY - fromY)}px, 0)`,
                offset: tSettle,
                easing: SMOOTH_EASE,
              },
              {
                transform: 'translate3d(0px, 0px, 0)',
                offset: 1,
              },
            ],
            { duration: total, fill: 'both' },
          ),
        )

        // Carried speech bubble rides attached to the sprite during pull-in, then glides smoothly
        // onto the note slot and hands off to the typed-out reveal of the real .module-intro-note.
        const carried = document.createElement('div')
        carried.className = 'teacher-bubble teacher-carried-bubble side-' + edge
        carried.setAttribute('aria-hidden', 'true')
        const carriedBody = introContent.cloneNode(true) as HTMLElement
        carriedBody.querySelectorAll('button').forEach((b) => b.remove())
        carried.append(carriedBody)
        const bubbleW = Math.min(300, Math.max(200, Math.round(noteW)))
        carried.style.width = bubbleW + 'px'
        host.append(carried)
        overlays.push(carried)

        const carryOffsetX =
          edge === 'right' ? -(bubbleW + 12) : edge === 'left' ? size + 12 : Math.round(size + 12)
        const carryOffsetY = edge === 'top' ? 0 : -6

        const bubbleStartX = Math.max(
          12,
          Math.min(Math.max(12, stageRect.width - bubbleW - 12), grabStartX + carryOffsetX),
        )
        const bubbleStartY = Math.max(12, Math.min(Math.max(12, stageRect.height - 96), grabStartY + carryOffsetY))
        const bubblePullEndX = Math.max(
          12,
          Math.min(Math.max(12, stageRect.width - bubbleW - 12), grabEndX + carryOffsetX),
        )
        const bubblePullEndY = Math.max(12, Math.min(Math.max(12, stageRect.height - 96), grabEndY + carryOffsetY))

        const handoffTotal = fetch + pull + place
        const bFetch = fetch / handoffTotal
        const bPull = (fetch + pull) / handoffTotal
        const bFade = (fetch + pull + place * 0.72) / handoffTotal

        runs.push(
          carried.animate(
            [
              {
                transform: `translate3d(${Math.round(bubbleStartX)}px, ${Math.round(bubbleStartY)}px, 0) scale(0.95)`,
                opacity: 0,
                offset: 0,
                easing: 'ease-out',
              },
              {
                transform: `translate3d(${Math.round(bubbleStartX)}px, ${Math.round(bubbleStartY)}px, 0) scale(1)`,
                opacity: 1,
                offset: bFetch,
                easing: PULL_EASE,
              },
              {
                transform: `translate3d(${Math.round(bubblePullEndX)}px, ${Math.round(bubblePullEndY)}px, 0) scale(1)`,
                opacity: 1,
                offset: bPull,
                easing: SMOOTH_EASE,
              },
              {
                transform: `translate3d(${Math.round(dropTargetX)}px, ${Math.round(dropTargetY)}px, 0) scale(1)`,
                opacity: 0.85,
                offset: bFade,
                easing: 'ease-out',
              },
              {
                transform: `translate3d(${Math.round(dropTargetX)}px, ${Math.round(dropTargetY)}px, 0) scale(0.99)`,
                opacity: 0,
                offset: 1,
              },
            ],
            { duration: handoffTotal, fill: 'both' },
          ),
        )

        // The real note card settles gently into place as the carried bubble lands...
        const noteAppearTotal = fetch + pull + place
        runs.push(
          introNote.animate(
            [
              { opacity: 0, transform: 'translate3d(0px, -4px, 0)', offset: 0 },
              { opacity: 0, transform: 'translate3d(0px, -4px, 0)', offset: bFade, easing: 'ease-out' },
              { opacity: 1, transform: 'translate3d(0px, 0px, 0)', offset: 1 },
            ],
            { duration: noteAppearTotal, fill: 'backwards' },
          ),
        )

        // ...and the message text writes out smoothly left-to-right as the sprite glides along its top edge.
        if (typeof introContent.animate === 'function') {
          const writeTotal = fetch + pull + place + write
          const wStart = (fetch + pull + place) / writeTotal
          runs.push(
            introContent.animate(
              [
                { clipPath: 'inset(0 100% 0 0)', opacity: 0.4, offset: 0 },
                { clipPath: 'inset(0 100% 0 0)', opacity: 0.85, offset: wStart, easing: WRITE_EASE },
                { clipPath: 'inset(0 0% 0 0)', opacity: 1, offset: 1 },
              ],
              { duration: writeTotal, fill: 'backwards' },
            ),
          )
        }
      } else {
        const total = fetch + pull + returnHome
        const tFetch = fetch / total
        const tPull = (fetch + pull) / total
        runs.push(
          home.animate(
            [
              {
                transform: 'translate3d(0px, 0px, 0)',
                offset: 0,
                easing: FETCH_EASE,
              },
              {
                transform: `translate3d(${Math.round(grabStartX - fromX)}px, ${Math.round(grabStartY - fromY)}px, 0)`,
                offset: tFetch,
                easing: PULL_EASE,
              },
              {
                transform: `translate3d(${Math.round(grabEndX - fromX)}px, ${Math.round(grabEndY - fromY)}px, 0)`,
                offset: tPull,
                easing: SMOOTH_EASE,
              },
              {
                transform: 'translate3d(0px, 0px, 0)',
                offset: 1,
              },
            ],
            { duration: total, fill: 'both' },
          ),
        )
      }
    }

    // Finish on the longest run, with the deadline above as a backstop.
    const last = runs.reduce((a, b) => (end(b) > end(a) ? b : a))
    last.onfinish = finish
  } catch {
    // Older webviews can implement animate() without every timing feature.
    finish()
  }
  return finish
}

function end(run: Animation) {
  const timing = run.effect?.getComputedTiming?.()
  return timing ? Number(timing.endTime) : 0
}

// Resolve a visible target rect, falling back to the tile header when scrolled out of view.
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

// Glide the single real teacher sprite to an anchored note or target inside a module,
// smoothly write/leave the note in place so the learner clearly registers it, and return Home.
export function glideToTarget(
  stage: HTMLElement,
  target: HTMLElement,
  home?: HTMLElement | null,
  fly = true,
  onFinish?: () => void,
): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (document.hidden || !target.animate) {
    onFinish?.()
    return () => {}
  }
  const runs: Animation[] = []
  const overlays: Element[] = []
  let done = false
  const deadline = window.setTimeout(finish, glideTimes.deadline)
  const listeners: [EventTarget, string][] = [
    [document, 'pointerdown'],
    [document, 'keydown'],
    [document, 'visibilitychange'],
  ]
  function finish() {
    if (done) return
    done = true
    window.clearTimeout(deadline)
    for (const [t, type] of listeners) t.removeEventListener(type, finish, true)
    motion?.removeEventListener('change', finish)
    for (const run of runs) run.cancel()
    for (const el of overlays) el.remove()
    if (home) delete home.dataset.performing
    onFinish?.()
  }
  for (const [t, type] of listeners) t.addEventListener(type, finish, true)
  motion?.addEventListener('change', finish)
  try {
    const resolved = visibleTargetElement(target)
    if (motion?.matches || !fly) {
      runs.push(resolved.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' }))
      runs[0]!.onfinish = finish
      return finish
    }

    const origin = stage.getBoundingClientRect()
    const noteEl = resolved.matches('.module-note')
      ? resolved
      : resolved.querySelector<HTMLElement>('.module-note')
    const noteContent = noteEl?.querySelector<HTMLElement>('.module-note-content')
    const focusEl = noteEl ?? resolved
    const box = focusEl.getBoundingClientRect()

    const { approach, write, settle, returnHome } = glideTimes
    const writeDur = noteEl ? write : 420
    const total = approach + writeDur + settle + returnHome
    const tApproach = approach / total
    const tWrite = (approach + writeDur) / total
    const tSettle = (approach + writeDur + settle) / total

    const spark = document.createElement('span')
    spark.className = 'assembly-spark'
    spark.setAttribute('aria-hidden', 'true')
    Object.assign(spark.style, { left: box.left - origin.left + 12 + 'px', top: box.top - origin.top + 10 + 'px' })
    stage.append(spark)
    overlays.push(spark)
    runs.push(
      spark.animate(
        [
          { opacity: 0, transform: 'scale(.35)' },
          { opacity: 0.9, transform: 'scale(1.05)', offset: 0.4 },
          { opacity: 0, transform: 'scale(1.5)' },
        ],
        { delay: Math.max(0, approach - 80), duration: 480, easing: 'ease-out', fill: 'both' },
      ),
    )

    // Smoothly reveal the newly anchored note card and write its text out left-to-right.
    if (noteEl && typeof noteEl.animate === 'function') {
      const cardRevealTotal = approach + 220
      const rStart = Math.max(0, (approach - 60) / cardRevealTotal)
      runs.push(
        noteEl.animate(
          [
            { opacity: 0, transform: 'translate3d(0px, -5px, 0)', offset: 0 },
            { opacity: 0, transform: 'translate3d(0px, -5px, 0)', offset: rStart, easing: SMOOTH_EASE },
            { opacity: 1, transform: 'translate3d(0px, 0px, 0)', offset: 1 },
          ],
          { duration: cardRevealTotal, fill: 'backwards' },
        ),
      )
    }
    if (noteContent && typeof noteContent.animate === 'function') {
      const writeTotal = approach + writeDur
      const wStart = approach / writeTotal
      runs.push(
        noteContent.animate(
          [
            { clipPath: 'inset(0 100% 0 0)', opacity: 0.4, offset: 0 },
            { clipPath: 'inset(0 100% 0 0)', opacity: 0.85, offset: wStart, easing: WRITE_EASE },
            { clipPath: 'inset(0 0% 0 0)', opacity: 1, offset: 1 },
          ],
          { duration: writeTotal, fill: 'backwards' },
        ),
      )
    }

    if (home && typeof home.animate === 'function') {
      home.dataset.performing = 'true'
      const homeRect = home.getBoundingClientRect()
      const size = homeRect.width || 38
      const fromX = homeRect.left - origin.left
      const fromY = homeRect.top - origin.top
      const startX = Math.max(8, box.left - origin.left - size * 0.4)
      const startY = Math.max(8, box.top - origin.top - (noteEl ? size * 0.35 : 4))
      const endX = noteEl
        ? Math.min(origin.width - size - 8, startX + Math.min(220, (box.width || 240) * 0.58))
        : startX
      const endY = startY

      runs.push(
        home.animate(
          [
            { transform: 'translate3d(0px, 0px, 0)', offset: 0, easing: SMOOTH_EASE },
            {
              transform: `translate3d(${Math.round(startX - fromX)}px, ${Math.round(startY - fromY)}px, 0)`,
              offset: tApproach,
              easing: WRITE_EASE,
            },
            {
              transform: `translate3d(${Math.round(endX - fromX)}px, ${Math.round(endY - fromY)}px, 0)`,
              offset: tWrite,
              easing: 'ease-out',
            },
            {
              transform: `translate3d(${Math.round(endX - fromX)}px, ${Math.round(endY - fromY)}px, 0)`,
              offset: tSettle,
              easing: SMOOTH_EASE,
            },
            { transform: 'translate3d(0px, 0px, 0)', offset: 1 },
          ],
          { duration: total, fill: 'both' },
        ),
      )
    }

    const last = runs.reduce((a, b) => (end(b) > end(a) ? b : a))
    last.onfinish = finish
  } catch {
    finish()
  }
  return finish
}
