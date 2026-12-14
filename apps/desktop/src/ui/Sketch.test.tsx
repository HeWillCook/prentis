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
