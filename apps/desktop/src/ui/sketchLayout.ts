import {
  prepareSketchLabel,
  SKETCH_LABEL_FONT_SIZE,
  SKETCH_LABEL_LINE_HEIGHT,
  type SketchLabelPlan,
} from './sketchLabel'

export type SketchBox = { l: number; r: number; t: number; b: number }

export type LabelRequest = {
  /** Anchor point on the mark itself (e.g. dot center, line midpoint, box center). */
  ax: number
  ay: number
  /** Natural clearance away from the anchor point (dot radius, box half-height, etc.). */
  pad: number
  text: string
  /** Text marks stay at their authored position unless they collide. */
  isText?: boolean
}

export type PlacedLabel = {
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  box: SketchBox
  /** Fitted lines and widths planned for this exact candidate; render this without replanning. */
  plan: SketchLabelPlan
  /** Width limit used to plan this label (matching the anchor and candidate x). */
  maxWidth: number
  /** Present when the label had to move far enough from its mark that a thin leader line helps. */
  leader?: { x1: number; y1: number; x2: number; y2: number }
}

const VIEW_W = 480
const VIEW_H = 260
const PAD_X = 6
const MIN_Y = 14
const MAX_Y = VIEW_H - 6
const LABEL_H = 15

function safeScale(scale: number) {
  return Number.isFinite(scale) && scale > 0 ? scale : 1
}

/** Horizontal room a label anchored at `x` has inside the padded 480-wide sheet. */
export function availableLabelWidth(x: number, anchor: 'start' | 'middle' | 'end', scale = 1): number {
  const s = safeScale(scale)
  const left = PAD_X * s
  const right = VIEW_W - PAD_X * s
  const span = right - left
  const at = Number.isFinite(x) ? x : VIEW_W / 2
  if (anchor === 'start') return Math.max(0, Math.min(span, right - at))
  if (anchor === 'end') return Math.max(0, Math.min(span, at - left))
  return Math.max(0, Math.min(span, 2 * Math.min(at - left, right - at)))
}

function lineExtra(lines = 1, scale = 1): number {
  return Math.max(0, lines - 1) * SKETCH_LABEL_LINE_HEIGHT * scale
}

function boxFor(
  x: number,
  y: number,
  anchor: 'start' | 'middle' | 'end',
  width: number,
  scale = 1,
  lines = 1,
): SketchBox {
  const l = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
  return { l, r: l + width, t: y - 12 * scale, b: y + 3 * scale + lineExtra(lines, scale) }
}

function clampPosition(
  rawX: number,
  rawY: number,
  anchor: 'start' | 'middle' | 'end',
  width: number,
  scale = 1,
  lines = 1,
): { x: number; y: number; box: SketchBox } {
  const extra = lineExtra(lines, scale)
  const maxY = Math.max(MIN_Y * scale, VIEW_H - (VIEW_H - MAX_Y) * scale - extra)
  const y = Math.max(MIN_Y * scale, Math.min(maxY, rawY))
  let l = anchor === 'start' ? rawX : anchor === 'end' ? rawX - width : rawX - width / 2
  if (l < PAD_X * scale) l = PAD_X * scale
  if (l + width > VIEW_W - PAD_X * scale) l = Math.max(PAD_X * scale, VIEW_W - PAD_X * scale - width)
  const x = anchor === 'start' ? l : anchor === 'end' ? l + width : l + width / 2
  return { x, y, box: { l, r: l + width, t: y - 12 * scale, b: y + 3 * scale + extra } }
}

function boxesOverlap(a: SketchBox, b: SketchBox, mx = 4, my = 3): boolean {
  return a.l < b.r + mx && a.r > b.l - mx && a.t < b.b + my && a.b > b.t - my
}

/**
 * Greedy 2D label placement inside the 480x260 sketch space.
 * Tries close cardinal/diagonal slots first, then wider rings, clamping inside the frame so
 * labels never clip off the edge or stack on top of each other. `scale` is the access text
 * size factor so width, height, padding and candidate offsets follow the rendered labels.
 */
export function placeSketchLabels(
  requests: LabelRequest[],
  obstacles: SketchBox[] = [],
  scale = 1,
): PlacedLabel[] {
  const s = safeScale(scale)
  const placed: SketchBox[] = []
  return requests.map((req) => {
    const { ax, ay, pad, isText } = req
    const preferredAnchor: 'start' | 'middle' | 'end' = ax < 70 * s ? 'start' : ax > VIEW_W - 70 * s ? 'end' : 'middle'
    const planner = prepareSketchLabel(req.text, SKETCH_LABEL_FONT_SIZE * s)
    const sheetWidth = VIEW_W - 2 * PAD_X * s
    const planCandidate = (cand: { x: number; y: number; anchor: 'start' | 'middle' | 'end' }) => {
      const room = availableLabelWidth(cand.x, cand.anchor, s)
      let maxWidth = room
      let plan = planner.plan(maxWidth, { wrap: !isText })
      // A candidate near an edge is shifted inside the padded sheet by clampPosition.
      // If its raw anchor room would truncate it, plan against the full sheet room so
      // clamping preserves the label instead of reducing it to an ellipsis.
      if (!isText && plan.truncated && room < sheetWidth) {
        const widePlan = planner.plan(sheetWidth, { wrap: true })
        if (!widePlan.truncated || widePlan.width > plan.width) {
          maxWidth = sheetWidth
          plan = widePlan
        }
      }
      const lines = plan.lines.length
      const estimate = Math.max(24 * s, plan.width + 8 * s)
      const width = Math.min(estimate, Math.max(24 * s, maxWidth))
      return { plan, maxWidth, width, clamped: clampPosition(cand.x, cand.y, cand.anchor, width, s, lines) }
    }

    const candidates: Array<{ x: number; y: number; anchor: 'start' | 'middle' | 'end' }> = isText
      ? [
          { x: ax, y: ay, anchor: preferredAnchor },
          { x: ax, y: ay - 18 * s, anchor: preferredAnchor },
          { x: ax, y: ay + 18 * s, anchor: preferredAnchor },
          { x: ax, y: ay - 36 * s, anchor: preferredAnchor },
          { x: ax, y: ay + 36 * s, anchor: preferredAnchor },
          { x: ax + 48 * s, y: ay, anchor: 'start' },
          { x: ax - 48 * s, y: ay, anchor: 'end' },
        ]
      : [
          { x: ax, y: ay - pad - 6 * s, anchor: preferredAnchor },
          { x: ax, y: ay + pad + 16 * s, anchor: preferredAnchor },
          { x: ax + pad + 8 * s, y: ay + 4 * s, anchor: 'start' },
          { x: ax - pad - 8 * s, y: ay + 4 * s, anchor: 'end' },
          { x: ax + pad + 8 * s, y: ay - pad - 4 * s, anchor: 'start' },
          { x: ax - pad - 8 * s, y: ay - pad - 4 * s, anchor: 'end' },
          { x: ax + pad + 8 * s, y: ay + pad + 14 * s, anchor: 'start' },
          { x: ax - pad - 8 * s, y: ay + pad + 14 * s, anchor: 'end' },
        ]

    // Add wider vertical and horizontal escape rings so dense clusters still separate cleanly.
    for (const dy of [-28, 32, -46, 50, -66, 70, -88, 92]) {
      candidates.push({ x: ax, y: ay + dy * s, anchor: preferredAnchor })
      candidates.push({ x: ax + 56 * s, y: ay + dy * s, anchor: 'start' })
      candidates.push({ x: ax - 56 * s, y: ay + dy * s, anchor: 'end' })
    }
    for (const dx of [72, -72, 120, -120]) {
      candidates.push({ x: ax + dx * s, y: ay + 4 * s, anchor: dx > 0 ? 'start' : 'end' })
    }

    let best:
      | {
          x: number
          y: number
          anchor: 'start' | 'middle' | 'end'
          box: SketchBox
          cost: number
          plan: SketchLabelPlan
          maxWidth: number
        }
      | undefined
    for (const cand of candidates) {
      const { plan, maxWidth, clamped } = planCandidate(cand)
      let cost = 0
      for (const other of placed) {
        if (boxesOverlap(clamped.box, other, 4 * s, 3 * s)) cost += 10000
      }
      if (!isText) {
        for (const obs of obstacles) {
          if (boxesOverlap(clamped.box, obs, 2 * s, 2 * s)) cost += 60
        }
      }
      const cx = (clamped.box.l + clamped.box.r) / 2
      const cy = (clamped.box.t + clamped.box.b) / 2
      cost += Math.hypot(cx - ax, cy - ay) * 0.55
      if (!best || cost < best.cost) {
        best = {
          x: clamped.x,
          y: clamped.y,
          anchor: cand.anchor,
          box: clamped.box,
          cost,
          plan,
          maxWidth,
        }
        // Fast path: zero collisions and very close to the mark.
        if (cost < 28 * s) break
      }
    }

    const chosen =
      best ??
      (() => {
        const fallback = { x: ax, y: ay - pad - 6 * s, anchor: preferredAnchor }
        const { plan, maxWidth, clamped } = planCandidate(fallback)
        return {
          x: clamped.x,
          y: clamped.y,
          anchor: preferredAnchor,
          box: clamped.box,
          cost: 0,
          plan,
          maxWidth,
        }
      })()
    placed.push(chosen.box)

    // Draw a subtle leader line when a non-text label had to move noticeably away from its mark.
    const cx = Math.max(chosen.box.l, Math.min(chosen.box.r, ax))
    const cy = Math.max(chosen.box.t, Math.min(chosen.box.b, ay))
    const dist = Math.hypot(cx - ax, cy - ay)
    const leader =
      !isText && dist > Math.max(18 * s, pad + 8 * s)
        ? { x1: ax, y1: ay, x2: cx, y2: cy }
        : undefined

    return {
      x: chosen.x,
      y: chosen.y,
      anchor: chosen.anchor,
      box: chosen.box,
      plan: chosen.plan,
      maxWidth: chosen.maxWidth,
      leader,
    }
  })
}

export { LABEL_H, boxFor }
