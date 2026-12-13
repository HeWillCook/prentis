// The teacher sprite builds a module that is already complete. Every piece is
// in the document and readable from the first frame; only opacity and
// transform animate, so cutting the performance short never moves layout.

const svgNs = 'http://www.w3.org/2000/svg'
export const assemblyTimes = { fly: 260, sheet: 240, place: 700, back: 300, deadline: 1800 } as const
const maxPieces = 8

// Rows of the card: walk down while there is only one child, then take its children.
// A card with few rows opens them up to two levels, so the sprite has something to place.
export function piecesOf(root: HTMLElement): HTMLElement[][] {
  let node: Element = root
  while (node.children.length === 1 && node.firstElementChild instanceof HTMLElement) node = node.firstElementChild
  let rows = blocks(node)
  for (let depth = 0; depth < 2 && rows.length < 4; depth++) {
    const next = rows.flatMap((row) => {
      const inner = blocks(row)
      return inner.length > 1 && inner.length === row.children.length ? inner : [row]
    })
    if (next.length === rows.length) break
    rows = next
  }
  if (!rows.length) return [[root]]
  // The last hop places whatever is left, so a long card never slows the performance.
  return rows.length <= maxPieces
    ? rows.map((row) => [row])
    : [...rows.slice(0, maxPieces - 1).map((row) => [row]), rows.slice(maxPieces - 1)]
}

// Visible block children; inline text runs stay whole because transforms skip them.
function blocks(node: Element): HTMLElement[] {
  return Array.from(node.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement &&
      !child.hidden &&
      !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(child.tagName) &&
      getComputedStyle(child).display !== 'inline' &&
      getComputedStyle(child).display !== 'none',
  )
}

type Options = {
  // The rows to place; the card itself when not given.
  content?: HTMLElement | null
  // The teacher's sprite, where the builder leaves from and returns to.
  home?: HTMLElement | null
  // The narrow stacked layout places pieces in order with no flight.
  fly?: boolean
}

export function assemble(card: HTMLElement, { content, home, fly = true }: Options = {}): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (document.hidden || !card.animate) return () => {}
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
  }
  for (const [target, type] of listeners) target.addEventListener(type, finish, true)
  motion?.addEventListener('change', finish)

  try {
    if (motion?.matches) {
      runs.push(card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out', fill: 'backwards' }))
      runs.at(-1)!.onfinish = finish
      return finish
    }
    const { fly: flyTime, sheet, place, back } = assemblyTimes
    const pieces = piecesOf(content ?? card)
    const start = fly ? flyTime : 0
    const placeAt = start + sheet
    const hop = place / pieces.length

    // The paper appears inside an outline the sprite draws along the top edge.
    runs.push(card.animate([{ opacity: 0 }, { opacity: 1 }], { delay: start, duration: sheet, easing: 'ease-out', fill: 'backwards' }))
    pieces.forEach((group, i) => {
      for (const piece of group)
        runs.push(
          piece.animate(
            [
              { opacity: 0, transform: 'translateY(-6px)' },
              { opacity: 1, transform: 'none' },
            ],
            { delay: placeAt + i * hop, duration: 260, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' },
          ),
        )
    })

    const layer = card.parentElement
    if (fly && layer) {
      const origin = layer.getBoundingClientRect()
      const box = card.getBoundingClientRect()
      const at = (r: DOMRect) => ({ x: r.left - origin.left, y: r.top - origin.top })
      const c = at(box)
      const size = 38
      const from = home ? at(home.getBoundingClientRect()) : { x: c.x + box.width - size, y: c.y - size }

      const outline = document.createElementNS(svgNs, 'svg')
      outline.setAttribute('class', 'assembly-outline')
      outline.setAttribute('aria-hidden', 'true')
      Object.assign(outline.style, { left: c.x + 'px', top: c.y + 'px', width: box.width + 'px', height: box.height + 'px' })
      const edge = document.createElementNS(svgNs, 'rect')
      for (const [k, v] of Object.entries({ x: '1', y: '1', rx: '14', width: Math.max(0, box.width - 2) + '', height: Math.max(0, box.height - 2) + '', pathLength: '1' }))
        edge.setAttribute(k, v)
      outline.append(edge)
      layer.append(outline)
      overlays.push(outline)
      runs.push(
        edge.animate(
          [
            { strokeDasharray: '1', strokeDashoffset: '1', opacity: 1 },
            { strokeDasharray: '1', strokeDashoffset: '0', opacity: 1, offset: 0.7 },
            { strokeDasharray: '1', strokeDashoffset: '0', opacity: 0 },
          ],
          { delay: start - 40, duration: sheet + 260, fill: 'both' },
        ),
      )

      const builder = document.createElement('span')
      builder.className = 'teacher-sprite alive builder-sprite'
      builder.setAttribute('aria-hidden', 'true')
      if (home) builder.append(...Array.from(home.childNodes, (node) => node.cloneNode(true)))
      layer.append(builder)
      overlays.push(builder)
      const total = placeAt + place + back
      const point = (x: number, y: number, t: number, extra: Keyframe = {}): Keyframe => ({
        transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`,
        offset: Math.min(1, Math.max(0, t / total)),
        ...extra,
      })
      const frames: Keyframe[] = [
        point(from.x, from.y, 0, { opacity: home ? 1 : 0 }),
        point(c.x - size / 2, c.y - size / 2, start, { opacity: 1 }),
        point(c.x + box.width - size / 2, c.y - size / 2, placeAt - 20),
      ]
      pieces.forEach((group, i) => {
        const r = group[0]!.getBoundingClientRect()
        const p = { x: r.left - origin.left - size * 0.6, y: r.top - origin.top - 6 }
        frames.push(point(p.x, p.y, placeAt + i * hop))
        const spark = document.createElement('span')
        spark.className = 'assembly-spark'
        spark.setAttribute('aria-hidden', 'true')
        Object.assign(spark.style, { left: p.x + size * 0.6 + 'px', top: p.y + 6 + 'px' })
        layer.append(spark)
        overlays.push(spark)
        runs.push(
          spark.animate(
            [
              { opacity: 0, transform: 'scale(.3)' },
              { opacity: 1, transform: 'scale(1)', offset: 0.35 },
              { opacity: 0, transform: 'scale(1.6)' },
            ],
            { delay: placeAt + i * hop, duration: 340, fill: 'both' },
          ),
        )
      })
      frames.push(point(from.x, from.y, total, { opacity: home ? 1 : 0 }))
      // Keep the frames in time order even when a piece sits above the sheet's top edge.
      for (let i = 1; i < frames.length; i++)
        if ((frames[i]!.offset as number) < (frames[i - 1]!.offset as number)) frames[i]!.offset = frames[i - 1]!.offset
      runs.push(builder.animate(frames, { duration: total, easing: 'ease-in-out', fill: 'both' }))
      if (home)
        runs.push(
          home.animate([{ opacity: 0.25 }, { opacity: 0.25, offset: 0.92 }, { opacity: 1 }], { duration: total, fill: 'backwards' }),
        )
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

// Glide the teacher sprite over to a targeted section/step inside a module,
// pulse a gentle highlight where the note applies, and return. Never moves focus.
export function glideToTarget(
  stage: HTMLElement,
  target: HTMLElement,
  home?: HTMLElement | null,
  fly = true,
): () => void {
  const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (document.hidden || !target.animate) return () => {}
  const runs: Animation[] = []
  const overlays: Element[] = []
  let done = false
  const deadline = window.setTimeout(finish, 1100)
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
  }
  for (const [t, type] of listeners) t.addEventListener(type, finish, true)
  motion?.addEventListener('change', finish)
  try {
    if (motion?.matches || !fly) {
      runs.push(target.animate([{ opacity: 0.72 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }))
      runs[0]!.onfinish = finish
      return finish
    }
    const origin = stage.getBoundingClientRect()
    const box = target.getBoundingClientRect()
    const size = 34
    const from = home
      ? { x: home.getBoundingClientRect().left - origin.left, y: home.getBoundingClientRect().top - origin.top }
      : { x: box.left - origin.left + box.width - size, y: box.top - origin.top - size }
    const dest = { x: Math.max(4, box.left - origin.left - size * 0.45), y: Math.max(4, box.top - origin.top - 4) }

    const sprite = document.createElement('span')
    sprite.className = 'teacher-sprite alive builder-sprite'
    sprite.setAttribute('aria-hidden', 'true')
    if (home) sprite.append(...Array.from(home.childNodes, (n) => n.cloneNode(true)))
    stage.append(sprite)
    overlays.push(sprite)

    const spark = document.createElement('span')
    spark.className = 'assembly-spark'
    spark.setAttribute('aria-hidden', 'true')
    Object.assign(spark.style, { left: box.left - origin.left + 8 + 'px', top: box.top - origin.top + 8 + 'px' })
    stage.append(spark)
    overlays.push(spark)

    runs.push(
      sprite.animate(
        [
          { transform: `translate(${Math.round(from.x)}px, ${Math.round(from.y)}px)`, opacity: home ? 1 : 0 },
          { transform: `translate(${Math.round(dest.x)}px, ${Math.round(dest.y)}px)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${Math.round(dest.x)}px, ${Math.round(dest.y)}px)`, opacity: 1, offset: 0.7 },
          { transform: `translate(${Math.round(from.x)}px, ${Math.round(from.y)}px)`, opacity: home ? 1 : 0 },
        ],
        { duration: 860, easing: 'ease-in-out', fill: 'both' },
      ),
    )
    runs.push(
      spark.animate(
        [
          { opacity: 0, transform: 'scale(.3)' },
          { opacity: 1, transform: 'scale(1.1)', offset: 0.45 },
          { opacity: 0, transform: 'scale(1.7)' },
        ],
        { delay: 280, duration: 380, fill: 'both' },
      ),
    )
    if (home) {
      runs.push(home.animate([{ opacity: 0.3 }, { opacity: 0.3, offset: 0.85 }, { opacity: 1 }], { duration: 860 }))
    }
    runs[0]!.onfinish = finish
  } catch {
    finish()
  }
  return finish
}
