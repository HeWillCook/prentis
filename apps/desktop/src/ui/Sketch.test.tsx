import { render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { activity } from '../contracts'
import { AccessScaleProvider } from './accessScale'
import { StaticDrawing } from './Illustration'
import { Sketch } from './Sketch'

const parsed = activity.parse({
  kind: 'canvas',
  version: 1,
  title: 'Sketch labels',
  control: { label: 'Step', min: 0, max: 1, start: 0, step: 1 },
  blocks: [
    {
      kind: 'sketch',
      label: 'Sketch with labels',
      marks: [
        { kind: 'dot', x: 240, y: 130, label: 'Centre point' },
        { kind: 'dot', x: 248, y: 138, label: 'Neighbour point' },
        { kind: 'dot', x: 236, y: 142, label: 'Third point' },
      ],
    },
  ],
})
if (parsed.kind !== 'canvas') throw new Error('expected a canvas')
const sketchControl = parsed.control
const block = parsed.blocks[0]
if (!block || block.kind !== 'sketch') throw new Error('expected a sketch')
const sketchBlock = block

function withScale(scale: number) {
  return (
    <StaticDrawing.Provider value={true}>
      <AccessScaleProvider scale={scale}>
        <Sketch block={sketchBlock} value={0} identity="sketch-labels" control={sketchControl} />
      </AccessScaleProvider>
    </StaticDrawing.Provider>
  )
}

test('sketch label layout follows the access-scale context without reading computed styles', () => {
  const computed = vi.spyOn(window, 'getComputedStyle')
  const view = render(withScale(1))
  const positions = () =>
    [...view.container.querySelectorAll('.sketch-labels .halo-text')].map((label) => [
      Number(label.getAttribute('x')),
      Number(label.getAttribute('y')),
    ])
  const standard = positions()
  expect(standard).toHaveLength(3)
  expect(computed).not.toHaveBeenCalled()

  view.rerender(withScale(1.16))
  const larger = positions()
  expect(larger).not.toEqual(standard)
  expect(computed).not.toHaveBeenCalled()
  computed.mockRestore()
})

test('FigureLabel re-measures its runs when the access scale changes', () => {
  const parsedOverline = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Overline label',
    control: { label: 'Step', min: 0, max: 1, start: 0, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'Overline sketch',
        marks: [{ kind: 'text', label: 'x̄ = 100', x: 240, y: 120 }],
      },
    ],
  })
  if (parsedOverline.kind !== 'canvas') throw new Error('expected a canvas')
  const overlineBlock = parsedOverline.blocks[0]
  if (!overlineBlock || overlineBlock.kind !== 'sketch') throw new Error('expected a sketch')
  const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getComputedTextLength')
  const measuredSizes: number[] = []
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value: function (this: SVGElement) {
      const size = Number(this.parentElement?.getAttribute('font-size') ?? 12)
      measuredSizes.push(size)
      return [...(this.textContent ?? '')].length * size
    },
  })
  try {
    const view = render(
      <StaticDrawing.Provider value={true}>
        <AccessScaleProvider scale={1}>
          <Sketch block={overlineBlock} value={0} identity="sketch-overline" control={parsedOverline.control} />
        </AccessScaleProvider>
      </StaticDrawing.Provider>,
    )
    const runWidth = () => {
      const label = view.container.querySelector('.sketch-labels .halo-text')!
      return Number(label.querySelector('[data-run-width]')?.getAttribute('data-run-width'))
    }
    expect(measuredSizes.length).toBeGreaterThan(0)
    expect(runWidth()).toBeCloseTo(12, 2)
    const before = measuredSizes.length
    view.rerender(
      <StaticDrawing.Provider value={true}>
        <AccessScaleProvider scale={1.16}>
          <Sketch block={overlineBlock} value={0} identity="sketch-overline" control={parsedOverline.control} />
        </AccessScaleProvider>
      </StaticDrawing.Provider>,
    )
    expect(measuredSizes.length).toBeGreaterThan(before)
    expect(measuredSizes.at(-1)).toBeCloseTo(12 * 1.16, 5)
    expect(runWidth()).toBeCloseTo(12 * 1.16, 2)
  } finally {
    if (original) Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', original)
    else Reflect.deleteProperty(SVGElement.prototype, 'getComputedTextLength')
  }
})
