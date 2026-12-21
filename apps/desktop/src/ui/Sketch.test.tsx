import { fireEvent, render } from '@testing-library/react'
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

function restoreProperty(target: object, key: string, original: PropertyDescriptor | undefined) {
  if (original) Object.defineProperty(target, key, original)
  else Reflect.deleteProperty(target, key)
}

function installPointerStubs() {
  const originalPoint = Object.getOwnPropertyDescriptor(globalThis, 'DOMPoint')
  const originalCtm = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getScreenCTM')
  const originalSetCapture = Object.getOwnPropertyDescriptor(Element.prototype, 'setPointerCapture')
  const originalHasCapture = Object.getOwnPropertyDescriptor(Element.prototype, 'hasPointerCapture')
  class FakePoint {
    x: number
    y: number
    constructor(x = 0, y = 0) {
      this.x = x
      this.y = y
    }
    matrixTransform() {
      return new FakePoint(this.x, this.y)
    }
  }
  const captured = new WeakMap<Element, Set<number>>()
  Object.defineProperty(globalThis, 'DOMPoint', { configurable: true, value: FakePoint })
  Object.defineProperty(SVGElement.prototype, 'getScreenCTM', {
    configurable: true,
    value: () => ({ inverse: () => ({}) }),
  })
  Object.defineProperty(Element.prototype, 'setPointerCapture', {
    configurable: true,
    value: function (this: Element, pointerId: number) {
      const ids = captured.get(this) ?? new Set<number>()
      ids.add(pointerId)
      captured.set(this, ids)
    },
  })
  Object.defineProperty(Element.prototype, 'hasPointerCapture', {
    configurable: true,
    value: function (this: Element, pointerId: number) {
      return captured.get(this)?.has(pointerId) ?? false
    },
  })
  return () => {
    restoreProperty(globalThis, 'DOMPoint', originalPoint)
    restoreProperty(SVGElement.prototype, 'getScreenCTM', originalCtm)
    restoreProperty(Element.prototype, 'setPointerCapture', originalSetCapture)
    restoreProperty(Element.prototype, 'hasPointerCapture', originalHasCapture)
  }
}

test('a pointer drag on a draggable mark body starts a drag and updates the value', () => {
  const parsedLine = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Draggable line',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'Line with a callout',
        marks: [
          { kind: 'line', x: ['t'], y: 98, toX: 300, toY: 98, color: 'mint', label: 'Moving line' },
          { kind: 'text', label: '95% CI for μ (shrinks toward 0)', x: 240, y: 76 },
        ],
      },
    ],
  })
  if (parsedLine.kind !== 'canvas') throw new Error('expected a canvas')
  const lineBlock = parsedLine.blocks[0]
  if (!lineBlock || lineBlock.kind !== 'sketch') throw new Error('expected a sketch')

  const restore = installPointerStubs()
  try {
    const change = vi.fn()
    const view = render(
      <StaticDrawing.Provider value={true}>
        <AccessScaleProvider scale={1}>
          <Sketch block={lineBlock} value={1} identity="sketch-drag-body" control={parsedLine.control} change={change} />
        </AccessScaleProvider>
      </StaticDrawing.Provider>,
    )
    const handle = view.container.querySelector<SVGGElement>('.move-mark')!
    const body = handle.querySelector<SVGLineElement>('.move-body')!
    expect(body).toBeTruthy()
    expect(body.tagName.toLowerCase()).toBe('line')
    expect(body.getAttribute('stroke-width')).toBe('20')
    expect(body.getAttribute('pointer-events')).toBe('stroke')
    expect(body.closest('[data-wash]')).toBeNull()

    fireEvent.pointerDown(body, { button: 0, pointerId: 7, clientX: 200, clientY: 98 })
    fireEvent.pointerMove(body, { pointerId: 7, clientX: 201, clientY: 98 })
    expect(change).toHaveBeenCalledWith(2)

    // The grip hit circle keeps working alongside the body hit geometry.
    change.mockClear()
    const hit = handle.querySelector('.move-hit')!
    fireEvent.pointerDown(hit, { button: 0, pointerId: 8, clientX: 200, clientY: 98 })
    fireEvent.pointerMove(hit, { pointerId: 8, clientX: 199, clientY: 98 })
    expect(change).toHaveBeenCalledWith(0)
  } finally {
    restore()
  }
})

test('a pointer drag on a draggable mark body starts a drag and updates the value for dot, ring, box and quad', () => {
  const moving = [100, 100, 't', '*', '+']
  const parsedKinds = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Draggable bodies',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'Bodies',
        marks: [
          { kind: 'dot', x: moving, y: 50, radius: 12, label: 'Dot' },
          { kind: 'ring', x: moving, y: 100, radius: 30, label: 'Ring' },
          { kind: 'box', x: moving, y: 155, width: 40, height: 24, label: 'Box' },
          { kind: 'quad', x: moving, y: 220, cx: 150, cy: 245, toX: 150, toY: 220, label: 'Quad' },
        ],
      },
    ],
  })
  if (parsedKinds.kind !== 'canvas') throw new Error('expected a canvas')
  const kindsBlock = parsedKinds.blocks[0]
  if (!kindsBlock || kindsBlock.kind !== 'sketch') throw new Error('expected a sketch')
  const restore = installPointerStubs()
  try {
    const change = vi.fn()
    const view = render(
      <StaticDrawing.Provider value={true}>
        <AccessScaleProvider scale={1}>
          <Sketch block={kindsBlock} value={1} identity="sketch-drag-kinds" control={parsedKinds.control} change={change} />
        </AccessScaleProvider>
      </StaticDrawing.Provider>,
    )
    const bodyFor = (name: string) => {
      const handle = [...view.container.querySelectorAll<SVGGElement>('.move-mark')].find((node) =>
        node.getAttribute('aria-label')?.startsWith(name),
      )
      return handle?.querySelector<SVGElement>('.move-body') ?? null
    }
    const drags: Array<[string, number, number]> = [
      ['Dot', 200, 50],
      ['Ring', 230, 100],
      ['Box', 210, 165],
      ['Quad', 200, 220],
    ]
    let pointerId = 20
    for (const [name, fromX, fromY] of drags) {
      change.mockClear()
      const body = bodyFor(name)!
      expect(body, name).toBeTruthy()
      fireEvent.pointerDown(body, { button: 0, pointerId, clientX: fromX, clientY: fromY })
      fireEvent.pointerMove(body, { pointerId, clientX: fromX + 100, clientY: fromY })
      expect(change, name).toHaveBeenCalledWith(2)
      pointerId++
    }
    const ring = bodyFor('Ring')!
    expect(ring.getAttribute('fill')).toBe('none')
    expect(ring.getAttribute('stroke-width')).toBe('20')
    expect(ring.getAttribute('pointer-events')).toBe('stroke')
  } finally {
    restore()
  }
})

test('a pointer drag on a dot inside a draggable ring moves the dot', () => {
  const parsedNested = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Dot inside ring',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'Nested marks',
        marks: [
          { kind: 'dot', x: [100, 100, 't', '*', '+'], y: 150, radius: 8, label: 'Inner dot' },
          // Rendered after the dot, so an old full-disc ring body would sit on top of it.
          { kind: 'ring', x: [300, 100, 't', '*', '-'], y: 120, radius: 70, label: 'Outer ring' },
        ],
      },
    ],
  })
  if (parsedNested.kind !== 'canvas') throw new Error('expected a canvas')
  const nestedBlock = parsedNested.blocks[0]
  if (!nestedBlock || nestedBlock.kind !== 'sketch') throw new Error('expected a sketch')
  const restore = installPointerStubs()
  try {
    const change = vi.fn()
    const view = render(
      <StaticDrawing.Provider value={true}>
        <AccessScaleProvider scale={1}>
          <Sketch block={nestedBlock} value={1} identity="sketch-dot-in-ring" control={parsedNested.control} change={change} />
        </AccessScaleProvider>
      </StaticDrawing.Provider>,
    )
    const handleFor = (name: string) =>
      [...view.container.querySelectorAll<SVGGElement>('.move-mark')].find((node) =>
        node.getAttribute('aria-label')?.startsWith(name),
      )!
    const dotBody = handleFor('Inner dot').querySelector<SVGElement>('.move-body')!
    const ringBody = handleFor('Outer ring').querySelector<SVGElement>('.move-body')!
    expect(ringBody.getAttribute('fill')).toBe('none')
    expect(ringBody.getAttribute('pointer-events')).toBe('stroke')
    fireEvent.pointerDown(dotBody, { button: 0, pointerId: 31, clientX: 200, clientY: 150 })
    fireEvent.pointerMove(dotBody, { pointerId: 31, clientX: 300, clientY: 150 })
    expect(change).toHaveBeenCalledWith(2)
    expect(change).not.toHaveBeenCalledWith(0)
  } finally {
    restore()
  }
})

test('every draggable mark kind has body hit geometry and labels are pointer-inert below the handles', () => {
  const parsedKinds = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Draggable kinds',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'Kinds',
        marks: [
          { kind: 'line', x: ['t'], y: 30, toX: 150, toY: 30, label: 'Line' },
          { kind: 'arrow', x: ['t'], y: 55, toX: 150, toY: 55, label: 'Arrow' },
          { kind: 'dot', x: ['t'], y: 85, radius: 26, label: 'Dot' },
          { kind: 'ring', x: ['t'], y: 125, radius: 34, label: 'Ring' },
          { kind: 'box', x: ['t'], y: 170, width: 40, height: 24, label: 'Box' },
          { kind: 'quad', x: ['t'], y: 220, cx: 100, cy: 245, toX: 150, toY: 220, label: 'Quad' },
        ],
      },
    ],
  })
  if (parsedKinds.kind !== 'canvas') throw new Error('expected a canvas')
  const kindsBlock = parsedKinds.blocks[0]
  if (!kindsBlock || kindsBlock.kind !== 'sketch') throw new Error('expected a sketch')
  const view = render(
    <StaticDrawing.Provider value={true}>
      <AccessScaleProvider scale={1}>
        <Sketch block={kindsBlock} value={1} identity="sketch-kinds" control={parsedKinds.control} change={() => {}} />
      </AccessScaleProvider>
    </StaticDrawing.Provider>,
  )
  const bodyFor = (name: string) => {
    const handle = [...view.container.querySelectorAll<SVGGElement>('.move-mark')].find((node) =>
      node.getAttribute('aria-label')?.startsWith(name),
    )
    return handle?.querySelector<SVGElement>('.move-body') ?? null
  }
  const line = bodyFor('Line')!
  expect(line.tagName.toLowerCase()).toBe('line')
  expect(line.getAttribute('pointer-events')).toBe('stroke')
  const arrow = bodyFor('Arrow')!
  expect(arrow.tagName.toLowerCase()).toBe('line')
  expect(arrow.getAttribute('pointer-events')).toBe('stroke')
  const dot = bodyFor('Dot')!
  expect(dot.tagName.toLowerCase()).toBe('circle')
  expect(dot.getAttribute('r')).toBe('26')
  expect(dot.getAttribute('pointer-events')).toBe('all')
  const ring = bodyFor('Ring')!
  expect(ring.tagName.toLowerCase()).toBe('circle')
  expect(ring.getAttribute('r')).toBe('34')
  expect(ring.getAttribute('fill')).toBe('none')
  expect(ring.getAttribute('stroke-width')).toBe('20')
  expect(ring.getAttribute('pointer-events')).toBe('stroke')
  const box = bodyFor('Box')!
  expect(box.tagName.toLowerCase()).toBe('rect')
  expect(box.getAttribute('width')).toBe('40')
  expect(box.getAttribute('height')).toBe('24')
  expect(box.getAttribute('pointer-events')).toBe('all')
  const quad = bodyFor('Quad')!
  expect(quad.tagName.toLowerCase()).toBe('path')
  expect(quad.getAttribute('pointer-events')).toBe('stroke')

  const labels = view.container.querySelector<SVGGElement>('.sketch-labels')!
  const handles = view.container.querySelector<SVGGElement>('.sketch-handles')!
  expect(labels.getAttribute('pointer-events')).toBe('none')
  expect(labels.compareDocumentPosition(handles) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})
