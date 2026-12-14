import { sketchLabelWidth } from './sketchLabel'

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
  /** Present when the label had to move far enough from its mark that a thin leader line helps. */
  leader?: { x1: number; y1: number; x2: number; y2: number }
}

const VIEW_W = 480
const VIEW_H = 260
const PAD_X = 6
const MIN_Y = 14
const MAX_Y = VIEW_H - 6
const LABEL_H = 15

function estimateWidth(text: string): number {
  return sketchLabelWidth(text)
}

function boxFor(x: number, y: number, anchor: 'start' | 'middle' | 'end', width: number): SketchBox {
  const l = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
  return { l, r: l + width, t: y - 12, b: y + 3 }
}

function clampPosition(
  rawX: number,
  rawY: number,
  anchor: 'start' | 'middle' | 'end',
  width: number,
): { x: number; y: number; box: SketchBox } {
  const y = Math.max(MIN_Y, Math.min(MAX_Y, rawY))
  let l = anchor === 'start' ? rawX : anchor === 'end' ? rawX - width : rawX - width / 2
  if (l < PAD_X) l = PAD_X
  if (l + width > VIEW_W - PAD_X) l = Math.max(PAD_X, VIEW_W - PAD_X - width)
  const x = anchor === 'start' ? l : anchor === 'end' ? l + width : l + width / 2
  return { x, y, box: { l, r: l + width, t: y - 12, b: y + 3 } }
}

function boxesOverlap(a: SketchBox, b: SketchBox, mx = 4, my = 3): boolean {
  return a.l < b.r + mx && a.r > b.l - mx && a.t < b.b + my && a.b > b.t - my
}

/**
 * Greedy 2D label placement inside the 480x260 sketch space.
 * Tries close cardinal/diagonal slots first, then wider rings, clamping inside the frame so
 * labels never clip off the edge or stack on top of each other.
 */
export function placeSketchLabels(
  requests: LabelRequest[],
  obstacles: SketchBox[] = [],
): PlacedLabel[] {
  const placed: SketchBox[] = []
  return requests.map((req) => {
    const w = estimateWidth(req.text)
    const { ax, ay, pad, isText } = req
    const preferredAnchor: 'start' | 'middle' | 'end' = ax < 70 ? 'start' : ax > VIEW_W - 70 ? 'end' : 'middle'

    const candidates: Array<{ x: number; y: number; anchor: 'start' | 'middle' | 'end' }> = isText
      ? [
          { x: ax, y: ay, anchor: preferredAnchor },
          { x: ax, y: ay - 18, anchor: preferredAnchor },
          { x: ax, y: ay + 18, anchor: preferredAnchor },
          { x: ax, y: ay - 36, anchor: preferredAnchor },
          { x: ax, y: ay + 36, anchor: preferredAnchor },
          { x: ax + 48, y: ay, anchor: 'start' },
          { x: ax - 48, y: ay, anchor: 'end' },
        ]
      : [
          { x: ax, y: ay - pad - 6, anchor: preferredAnchor },
          { x: ax, y: ay + pad + 16, anchor: preferredAnchor },
          { x: ax + pad + 8, y: ay + 4, anchor: 'start' },
          { x: ax - pad - 8, y: ay + 4, anchor: 'end' },
          { x: ax + pad + 8, y: ay - pad - 4, anchor: 'start' },
          { x: ax - pad - 8, y: ay - pad - 4, anchor: 'end' },
          { x: ax + pad + 8, y: ay + pad + 14, anchor: 'start' },
          { x: ax - pad - 8, y: ay + pad + 14, anchor: 'end' },
        ]

    // Add wider vertical and horizontal escape rings so dense clusters still separate cleanly.
    for (const dy of [-28, 32, -46, 50, -66, 70, -88, 92]) {
      candidates.push({ x: ax, y: ay + dy, anchor: preferredAnchor })
      candidates.push({ x: ax + 56, y: ay + dy, anchor: 'start' })
      candidates.push({ x: ax - 56, y: ay + dy, anchor: 'end' })
    }
    for (const dx of [72, -72, 120, -120]) {
      candidates.push({ x: ax + dx, y: ay + 4, anchor: dx > 0 ? 'start' : 'end' })
    }

    let best: { x: number; y: number; anchor: 'start' | 'middle' | 'end'; box: SketchBox; cost: number } | undefined
    for (const cand of candidates) {
      const clamped = clampPosition(cand.x, cand.y, cand.anchor, w)
      let cost = 0
      for (const other of placed) {
        if (boxesOverlap(clamped.box, other, 4, 3)) cost += 10000
      }
      if (!isText) {
        for (const obs of obstacles) {
          if (boxesOverlap(clamped.box, obs, 2, 2)) cost += 60
        }
      }
      const cx = (clamped.box.l + clamped.box.r) / 2
      const cy = (clamped.box.t + clamped.box.b) / 2
      cost += Math.hypot(cx - ax, cy - ay) * 0.55
      if (!best || cost < best.cost) {
        best = { x: clamped.x, y: clamped.y, anchor: cand.anchor, box: clamped.box, cost }
        // Fast path: zero collisions and very close to the mark.
        if (cost < 28) break
      }
    }

    const chosen = best ?? { ...clampPosition(ax, ay - pad - 6, preferredAnchor, w), anchor: preferredAnchor }
    placed.push(chosen.box)

    // Draw a subtle leader line when a non-text label had to move noticeably away from its mark.
    const cx = Math.max(chosen.box.l, Math.min(chosen.box.r, ax))
    const cy = Math.max(chosen.box.t, Math.min(chosen.box.b, ay))
    const dist = Math.hypot(cx - ax, cy - ay)
    const leader =
      !isText && dist > Math.max(18, pad + 8)
        ? { x1: ax, y1: ay, x2: cx, y2: cy }
        : undefined

    return { x: chosen.x, y: chosen.y, anchor: chosen.anchor, box: chosen.box, leader }
  })
}

export { LABEL_H, boxFor }
