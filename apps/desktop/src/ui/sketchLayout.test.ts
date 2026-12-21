import { describe, expect, test } from 'vitest'
import { availableLabelWidth, placeSketchLabels } from './sketchLayout'

function overlaps(a: { l: number; r: number; t: number; b: number }, b: { l: number; r: number; t: number; b: number }) {
  return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t
}

describe('placeSketchLabels', () => {
  test('separates a dense cluster of regression-style labels without overlap or clipping', () => {
    const labels = placeSketchLabels([
      { ax: 200, ay: 130, pad: 7, text: 'Observed point (x_i, y_i)' },
      { ax: 205, ay: 132, pad: 7, text: 'Predicted y-hat' },
      { ax: 210, ay: 134, pad: 7, text: 'Residual e_i = y_i - y_hat' },
      { ax: 200, ay: 138, pad: 7, text: 'Regression line' },
      { ax: 215, ay: 128, pad: 7, text: 'Mean point (x-bar, y-bar)' },
      { ax: 208, ay: 135, pad: 7, text: 'Slope b_1' },
    ])
    expect(labels).toHaveLength(6)
    for (let i = 0; i < labels.length; i++) {
      const b = labels[i]!.box
      expect(b.l).toBeGreaterThanOrEqual(4)
      expect(b.r).toBeLessThanOrEqual(476)
      expect(b.t).toBeGreaterThanOrEqual(0)
      expect(b.b).toBeLessThanOrEqual(260)
      for (let j = i + 1; j < labels.length; j++) {
        expect(overlaps(b, labels[j]!.box)).toBe(false)
      }
    }
    // Labels pushed far from their anchor get a leader line back to the mark.
    expect(labels.some((l) => l.leader !== undefined)).toBe(true)
  })

  test('clamps labels near the left and right borders inside the viewBox', () => {
    const labels = placeSketchLabels([
      { ax: 8, ay: 20, pad: 6, text: 'Very left edge label' },
      { ax: 472, ay: 240, pad: 6, text: 'Very right edge label' },
    ])
    expect(labels[0]!.box.l).toBeGreaterThanOrEqual(4)
    expect(labels[1]!.box.r).toBeLessThanOrEqual(476)
  })

  test('a text label displaced to a start anchor plans at the width its collision box reserved', () => {
    const label = '95% CI for μ (shrinks toward 0)'
    const column = (ax: number, ys: number[]) => ys.map((y) => ({ ax, ay: y + 6, pad: 0, text: 'A' }))
    const rows = [14, 37, 60, 83, 106, 129, 152, 175, 198]
    const placed = placeSketchLabels([
      // Occupied middle-anchor slots around the caption and the left-edge 'end' slots.
      ...column(75, rows),
      ...column(20, rows),
      { ax: 75, ay: 100, pad: 8, text: label, isText: true },
    ])
    const target = placed.at(-1)!
    expect(target.anchor).toBe('start')
    expect(target.x).toBeCloseTo(123, 5)
    expect(target.plan.truncated).toBe(false)
    expect(target.plan.lines).toEqual([label])
    expect(target.plan.width).toBeCloseTo(210.8, 2)
    expect(target.box.l).toBeCloseTo(123, 5)
    expect(target.box.r - target.box.l).toBeGreaterThanOrEqual(target.plan.width)
    expect(target.box.r - target.box.l).toBeCloseTo(target.plan.width + 8, 2)
    expect(target.maxWidth).toBeGreaterThanOrEqual(target.plan.width)
  })

  test('a wrapped label reserves vertical room for the scaled line height', () => {
    const label = '95% CI for μ (shrinks toward 0)'
    // At x=100 the anchor has 188 units of room, narrower than the 210.8-unit caption.
    const placed = placeSketchLabels([{ ax: 100, ay: 120, pad: 8, text: label }])
    const box = placed[0]!.box
    expect(placed[0]!.plan.truncated).toBe(false)
    expect(placed[0]!.plan.lines).toEqual(['95% CI for μ', '(shrinks toward 0)'])
    expect(placed[0]!.plan.lines).toHaveLength(2)
    expect(box.b - box.t).toBeCloseTo(15 + 16, 5)
  })

  test('a long non-text callout uses the room at its anchor instead of the old 192 cap', () => {
    const label = '95% PI for X_(n+1) (hits a floor)'
    for (const scale of [1, 1.16]) {
      const placed = placeSketchLabels([{ ax: 240, ay: 120, pad: 8, text: label }], [], scale)
      const target = placed[0]!
      expect(target.plan.truncated, `scale ${scale}`).toBe(false)
      expect(target.plan.lines, `scale ${scale}`).toEqual([label])
      expect(target.maxWidth, `scale ${scale}`).toBeCloseTo(availableLabelWidth(240, 'middle', scale), 5)
      expect(target.plan.width, `scale ${scale}`).toBeLessThanOrEqual(target.maxWidth)
      expect(target.box.l, `scale ${scale}`).toBeGreaterThanOrEqual(6 * scale - 1e-6)
      expect(target.box.r, `scale ${scale}`).toBeLessThanOrEqual(480 - 6 * scale + 1e-6)
    }
  })

  test('non-text callouts near a sheet edge clamp inside the padding at normal and larger scales', () => {
    const label = '95% PI for X_(n+1) (hits a floor)'
    for (const scale of [1, 1.25]) {
      const placed = placeSketchLabels(
        [
          { ax: 472, ay: 130, pad: 8, text: label },
          { ax: 8, ay: 40, pad: 8, text: label },
        ],
        [],
        scale,
      )
      for (const target of placed) {
        expect(target.plan.truncated, `scale ${scale}`).toBe(false)
        expect(target.plan.lines, `scale ${scale}`).toEqual([label])
        expect(target.box.l, `scale ${scale}`).toBeGreaterThanOrEqual(6 * scale - 1e-6)
        expect(target.box.r, `scale ${scale}`).toBeLessThanOrEqual(480 - 6 * scale + 1e-6)
      }
    }
  })

  test('even a very long callout never clips past the padded sheet edge at larger scales', () => {
    const label = 'Unbreakable'.repeat(30)
    for (const scale of [1, 1.16, 1.25]) {
      const placed = placeSketchLabels(
        [
          { ax: 240, ay: 120, pad: 8, text: label },
          { ax: 472, ay: 40, pad: 8, text: label },
          { ax: 8, ay: 220, pad: 8, text: label },
        ],
        [],
        scale,
      )
      for (const target of placed) {
        expect(target.plan.truncated, `scale ${scale}`).toBe(true)
        expect(target.box.l, `scale ${scale}`).toBeGreaterThanOrEqual(6 * scale - 1e-6)
        expect(target.box.r, `scale ${scale}`).toBeLessThanOrEqual(480 - 6 * scale + 1e-6)
        expect(target.box.t, `scale ${scale}`).toBeGreaterThanOrEqual(0)
        expect(target.box.b, `scale ${scale}`).toBeLessThanOrEqual(260)
      }
    }
  })

  test('separates a dense cluster and keeps it in bounds at the Larger (1.16) text scale', () => {
    const requests = [
      { ax: 200, ay: 130, pad: 7, text: 'Observed point (x_i, y_i)' },
      { ax: 205, ay: 132, pad: 7, text: 'Predicted y-hat' },
      { ax: 210, ay: 134, pad: 7, text: 'Residual e_i = y_i - y_hat' },
      { ax: 200, ay: 138, pad: 7, text: 'Regression line' },
      { ax: 215, ay: 128, pad: 7, text: 'Mean point (x-bar, y-bar)' },
      { ax: 208, ay: 135, pad: 7, text: 'Slope b_1' },
    ]
    const normal = placeSketchLabels(requests)
    const larger = placeSketchLabels(requests, [], 1.16)
    expect(larger).toHaveLength(6)
    for (let i = 0; i < larger.length; i++) {
      const b = larger[i]!.box
      expect(b.l).toBeGreaterThanOrEqual(4)
      expect(b.r).toBeLessThanOrEqual(476)
      expect(b.t).toBeGreaterThanOrEqual(0)
      expect(b.b).toBeLessThanOrEqual(260)
      for (let j = i + 1; j < larger.length; j++) {
        expect(overlaps(b, larger[j]!.box)).toBe(false)
      }
    }
    // Box height and width estimates grow with the type factor.
    const height = (box: { t: number; b: number }) => box.b - box.t
    const width = (box: { l: number; r: number }) => box.r - box.l
    expect(height(larger[0]!.box)).toBeGreaterThan(height(normal[0]!.box))
    expect(width(larger[0]!.box)).toBeGreaterThan(width(normal[0]!.box))
  })
})
