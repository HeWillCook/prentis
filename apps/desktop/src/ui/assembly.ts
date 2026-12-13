// The single teacher sprite brings a newly arrived module onto the desk: the card
// fades in and eases the last short way into the slot the layout gave it, from its
// own side, after its neighbours have slid aside. An opening message types out in a
// bubble the sprite carries, is set down on the module's note slot, and becomes
// the real note before the sprite glides calmly back to its Home dock.
// Every piece is in the document from frame 1 (motion is visual only); the real
// sprite moves via relative offsets and never clones itself.

export const assemblyTimes = {
  fetch: 280,
  pull: 760,
  // The carried bubble starts typing this long after it appears beside the sprite.
  typeLead: 120,
  // Pause once the message is fully typed so the learner can register it.
  linger: 280,
  // Sprite and bubble glide together onto the module's note slot.
  place: 720,
  // The bubble rests on the slot before handing off to the real note.
  hold: 240,
  handoff: 380,
  settle: 180,
  returnHome: 620,
  // Backstop for a pull-in with no opening message; with one, the deadline follows the message length.
  deadline: 2400,
} as const

export const glideTimes = {
  approach: 520,
  // A non-note target gets a short visit instead of a typed message.
  visit: 420,
  settle: 320,
  returnHome: 620,
} as const

// Typing pace for a message the sprite leaves behind: readable as typing, never a flash.
export const typingPace = { perChar: 22, min: 900, max: 2200 } as const

export function typingDuration(text: string): number {
  const chars = text.replace(/\s+/g, ' ').trim().length
  return Math.round(Math.min(typingPace.max, Math.max(typingPace.min, chars * typingPace.perChar)))
}

function linePolygon(line: number, lines: number, x: number): string {
  const top = +((line / lines) * 100).toFixed(3)
  const bottom = +(((line + 1) / lines) * 100).toFixed(3)
  return `polygon(0% 0%, 100% 0%, 100% ${top}%, ${x}% ${top}%, ${x}% ${bottom}%, 0% ${bottom}%)`
}

/**
 * Typewriter keyframes: reveal `lines` line boxes one after another, each from left to right
 * in discrete ticks, so text reads as typed rather than wiped. Clip-only: the text nodes stay
 * untouched (they are React-owned and may hold rendered math).
 */
export function typeKeyframes(lines: number, chars: number): Keyframe[] {
  const count = Math.max(1, Math.min(24, Math.round(lines) || 1))
  const ticks = `steps(${Math.max(4, Math.round(chars / count))}, end)`
  const frames: Keyframe[] = []
  for (let i = 0; i < count; i++) {
    frames.push({ clipPath: linePolygon(i, count, 0), offset: i / count, easing: ticks })
    frames.push({ clipPath: linePolygon(i, count, 100), offset: (i + 1) / count })
  }
  return frames
}

function lineCount(el: HTMLElement): number {
  const height = el.getBoundingClientRect().height
  if (!height) return 1
  const style = getComputedStyle(el)
  const lineHeight = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 14) * 1.45
  return Math.max(1, Math.min(24, Math.round(height / lineHeight)))
}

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

type Point = { left: number; top: number }

type Options = {
  // The single teacher sprite actor that leaves from and returns to its resting perch.
  home?: HTMLElement | null
  // Where the sprite's box rests at Home (viewport px), when its wrapper is moving there.
  origin?: Point
  // The desk stage container defining off-screen boundaries.
  stage?: HTMLElement | null
  // The narrow stacked layout glides the card in softly with no sprite flight.
  fly?: boolean
  // Called once when the gesture completes or is interrupted.
  onFinish?: () => void
}

// How far a new card travels into its slot: a settle, not a flight across the desk.
const ENTRY_TRAVEL = 40
const FETCH_EASE = 'cubic-bezier(0.32, 0, 0.2, 1)'
const PULL_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)'
const SMOOTH_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const BUBBLE_PAD_X = 14
const BUBBLE_PAD_Y = 11
const DEADLINE_SLACK = 500
const at3d = (x: number, y: number, scale = 1) => `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) scale(${scale})`

export function assemble(card: HTMLElement, { home, origin, stage, fly = true, onFinish }: Options = {}): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (document.hidden || !card.animate) {
    onFinish?.()
    return () => {}
  }
  const runs: Animation[] = []
  const overlays: Element[] = []
  let done = false
  let deadline = window.setTimeout(finish, assemblyTimes.deadline)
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

    // The note's text column sizes the carried bubble; its slot is measured again at set-down.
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

    // A short starting offset on the card's own side, so it settles into place rather than flying.
    const offX = edge === 'right' ? ENTRY_TRAVEL : edge === 'left' ? -ENTRY_TRAVEL : 0
    const offY = edge === 'top' ? -ENTRY_TRAVEL : 0

    const { fetch, pull, typeLead, linger, place, hold, handoff, settle, returnHome } = assemblyTimes
    const cardTotal = fetch + pull
    const fetchFrac = fetch / cardTotal

    // The card stays hidden while the sprite fetches it (and the neighbours slide aside),
    // then fades in as it eases into its slot.
    runs.push(
      card.animate(
        [
          {
            transform: `translate3d(${offX}px, ${offY}px, 0) scale(0.98)`,
            opacity: 0,
            offset: 0,
            easing: 'linear',
          },
          {
            transform: `translate3d(${offX}px, ${offY}px, 0) scale(0.98)`,
            opacity: 0,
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

    // The ONE real sprite fetches the card and pulls it onto the desk. With an opening message,
    // the message types out in a bubble the sprite carries, lingers, is set down on the module's
    // note slot, and becomes the real note before the sprite glides back to its Home dock.
    if (home && typeof home.animate === 'function') {
      home.dataset.performing = 'true'
      const live = home.getBoundingClientRect()
      const size = live.width || 38
      const base = origin ?? live
      const fromX = base.left - stageRect.left
      const fromY = base.top - stageRect.top
      const shift = (x: number, y: number) => `translate3d(${Math.round(x - fromX)}px, ${Math.round(y - fromY)}px, 0)`
      // The flight starts wherever the sprite is now (its socket, if it was just thinking on a module).
      const startAt = shift(live.left - stageRect.left, live.top - stageRect.top)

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

      if (hasIntroDrop && introNote && introContent && host) {
        // The carried bubble matches the note's text column so the set-down hands off line for line.
        const contentBox = introContent.getBoundingClientRect()
        const textW = Math.round(contentBox.width || Math.max(200, (introBox?.width || 320) - 60))
        const bubbleW = textW + BUBBLE_PAD_X * 2

        const carried = document.createElement('div')
        carried.className = 'teacher-carried-bubble side-' + edge
        carried.setAttribute('aria-hidden', 'true')
        const carriedBody = introContent.cloneNode(true) as HTMLElement
        carriedBody.querySelectorAll('button, .module-note-actions').forEach((b) => b.remove())
        carriedBody.style.width = textW + 'px'
        carried.append(carriedBody)
        host.append(carried)
        overlays.push(carried)

        const text = carriedBody.textContent ?? ''
        const typing = typingDuration(text)
        const lines = lineCount(carriedBody)
        const bubbleH = carried.getBoundingClientRect().height || 64

        // Stage one: fetch, pull, type and linger. It holds its last frame until stage two takes over.
        const typeStart = fetch + typeLead
        const setDown = Math.max(fetch + pull, typeStart + typing) + linger
        const at = (ms: number) => ms / setDown
        const total = setDown + place + hold + handoff + settle + returnHome

        const carrying = home.animate(
          [
            { transform: startAt, offset: 0, easing: FETCH_EASE },
            { transform: shift(grabStartX, grabStartY), offset: at(fetch), easing: PULL_EASE },
            { transform: shift(grabEndX, grabEndY), offset: at(fetch + pull) },
            { transform: shift(grabEndX, grabEndY), offset: 1 },
          ],
          { duration: setDown, fill: 'both' },
        )
        runs.push(carrying)

        const carryOffsetX = edge === 'right' ? -(bubbleW + 12) : size + 12
        const carryOffsetY = edge === 'top' ? -(bubbleH + 12) : -6
        const clampX = (x: number) => Math.max(12, Math.min(Math.max(12, stageRect.width - bubbleW - 12), x))
        const clampY = (y: number) => Math.max(12, Math.min(Math.max(12, stageRect.height - bubbleH - 12), y))
        const startX = clampX(grabStartX + carryOffsetX)
        const startY = clampY(grabStartY + carryOffsetY)
        const pulledX = clampX(grabEndX + carryOffsetX)
        const pulledY = clampY(grabEndY + carryOffsetY)

        const riding = carried.animate(
          [
            { transform: at3d(startX, startY, 0.96), opacity: 0, offset: 0, easing: 'ease-out' },
            { transform: at3d(startX, startY), opacity: 1, offset: at(fetch), easing: PULL_EASE },
            { transform: at3d(pulledX, pulledY), opacity: 1, offset: at(fetch + pull) },
            { transform: at3d(pulledX, pulledY), opacity: 1, offset: 1 },
          ],
          { duration: setDown, fill: 'both' },
        )
        runs.push(riding)

        // The message types out line by line inside the carried bubble.
        runs.push(
          carriedBody.animate(typeKeyframes(lines, text.length), { delay: typeStart, duration: typing, fill: 'both' }),
        )

        // The real note stays hidden until the bubble is set down on it.
        const hidden = introNote.animate([{ opacity: 0 }, { opacity: 0 }], { duration: setDown, fill: 'both' })
        runs.push(hidden)

        // Stage two measures the desk as it is now: auto-fit may have re-tiled the module, the
        // composer (and Home) may have moved, so nothing from the start of the pull is trusted.
        carrying.onfinish = () => {
          if (done) return
          try {
            const stageNow = host.getBoundingClientRect()
            const spriteNow = home.getBoundingClientRect()
            const bubbleNow = carried.getBoundingClientRect()
            const slotBox = introContent.getBoundingClientRect()
            carrying.cancel()
            riding.cancel()
            hidden.cancel()
            const base = home.getBoundingClientRect()
            const rel = (x: number, y: number) =>
              `translate3d(${Math.round(x - base.left)}px, ${Math.round(y - base.top)}px, 0)`
            const slotX = slotBox.left - stageNow.left - BUBBLE_PAD_X
            const slotY = slotBox.top - stageNow.top - BUBBLE_PAD_Y
            const fromBubbleX = bubbleNow.left - stageNow.left
            const fromBubbleY = bubbleNow.top - stageNow.top
            // The sprite perches at the note's leading corner while it sets the message down.
            const perchX = Math.max(stageNow.left + 8, slotBox.left - BUBBLE_PAD_X - size * 0.55)
            const perchY = Math.max(stageNow.top + 8, slotBox.top - BUBBLE_PAD_Y - size * 0.45)

            const rest = place + hold + handoff + settle + returnHome
            const r = (ms: number) => ms / rest
            const handoffAt = place + hold
            const homeward = home.animate(
              [
                { transform: rel(spriteNow.left, spriteNow.top), offset: 0, easing: SMOOTH_EASE },
                { transform: rel(perchX, perchY), offset: r(place) },
                { transform: rel(perchX, perchY), offset: r(handoffAt + handoff + settle), easing: SMOOTH_EASE },
                { transform: 'translate3d(0px, 0px, 0)', offset: 1 },
              ],
              { duration: rest, fill: 'both' },
            )
            runs.push(homeward)
            const dropTotal = handoffAt + handoff
            const d = (ms: number) => ms / dropTotal
            runs.push(
              carried.animate(
                [
                  { transform: at3d(fromBubbleX, fromBubbleY), opacity: 1, offset: 0, easing: SMOOTH_EASE },
                  { transform: at3d(slotX, slotY), opacity: 1, offset: d(place) },
                  { transform: at3d(slotX, slotY), opacity: 1, offset: d(handoffAt), easing: 'ease-in-out' },
                  { transform: at3d(slotX, slotY), opacity: 0, offset: 1 },
                ],
                { duration: dropTotal, fill: 'both' },
              ),
            )
            // The real note fades in underneath as the bubble lifts away: same text, no retyping.
            runs.push(
              introNote.animate(
                [
                  { opacity: 0, offset: 0 },
                  { opacity: 0, offset: d(handoffAt), easing: 'ease-in-out' },
                  { opacity: 1, offset: 1 },
                ],
                { duration: dropTotal, fill: 'backwards' },
              ),
            )
            // The sprite's glide home is the longest stage-two run.
            homeward.onfinish = finish
          } catch {
            finish()
          }
        }

        window.clearTimeout(deadline)
        deadline = window.setTimeout(finish, total + DEADLINE_SLACK)
        return finish
      } else {
        const total = fetch + pull + returnHome
        const tFetch = fetch / total
        const tPull = (fetch + pull) / total
        runs.push(
          home.animate(
            [
              {
                transform: startAt,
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
// type the note out in place at a readable pace, and return Home.
export function glideToTarget(
  stage: HTMLElement,
  target: HTMLElement,
  home?: HTMLElement | null,
  fly = true,
  onFinish?: () => void,
  homeAt?: Point,
): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (document.hidden || !target.animate) {
    onFinish?.()
    return () => {}
  }
  const runs: Animation[] = []
  const overlays: Element[] = []
  let done = false
  let deadline = window.setTimeout(finish, glideDeadline(glideTimes.visit))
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

    const { approach, visit, settle, returnHome } = glideTimes
    const text = noteContent?.textContent ?? ''
    const writeDur = noteContent ? typingDuration(text) : visit
    const leave = approach + writeDur + settle
    const total = leave + returnHome
    window.clearTimeout(deadline)
    deadline = window.setTimeout(finish, glideDeadline(writeDur))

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
        { delay: Math.max(0, approach - 80), duration: 520, easing: 'ease-out', fill: 'both' },
      ),
    )

    // The note card settles in as the sprite arrives, then its message types out line by line.
    if (noteEl && typeof noteEl.animate === 'function') {
      const cardRevealTotal = approach + 240
      const rStart = Math.max(0, (approach - 80) / cardRevealTotal)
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
      runs.push(
        noteContent.animate(typeKeyframes(lineCount(noteContent), text.length), {
          delay: approach,
          duration: writeDur,
          fill: 'backwards',
        }),
      )
    }

    if (home && typeof home.animate === 'function') {
      home.dataset.performing = 'true'
      const live = home.getBoundingClientRect()
      const size = live.width || 38
      const base = homeAt ?? live
      const fromX = base.left - origin.left
      const fromY = base.top - origin.top
      const startAt = `translate3d(${Math.round(live.left - base.left)}px, ${Math.round(live.top - base.top)}px, 0)`
      const perchX = Math.max(8, box.left - origin.left - size * 0.45)
      const perchY = Math.max(8, box.top - origin.top - (noteEl ? size * 0.4 : 4))
      const perch = `translate3d(${Math.round(perchX - fromX)}px, ${Math.round(perchY - fromY)}px, 0)`

      // The sprite perches at the note's leading corner while it types, then glides home.
      runs.push(
        home.animate(
          [
            { transform: startAt, offset: 0, easing: SMOOTH_EASE },
            { transform: perch, offset: approach / total },
            { transform: perch, offset: leave / total, easing: SMOOTH_EASE },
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

function glideDeadline(writeDur: number) {
  return glideTimes.approach + writeDur + glideTimes.settle + glideTimes.returnHome + DEADLINE_SLACK
}
