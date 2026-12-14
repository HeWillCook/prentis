import { describe, expect, test } from 'vitest'
import { placeSketchLabels } from './sketchLayout'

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
