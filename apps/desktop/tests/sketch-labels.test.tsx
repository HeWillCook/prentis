import { readFileSync } from 'node:fs'
import { fireEvent, render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { activity } from '../src/contracts'
import { CanvasView } from '../src/ui/CanvasView'
import { AccessScaleProvider } from '../src/ui/accessScale'
import { FigureLabel } from '../src/ui/FigureLabel'
import { animateFigure as animateSvg } from '../src/ui/figureMotion'

function sketchTool(marks: Record<string, unknown>[], label = 'Interval labels') {
  return activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Sketch labels',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [{ kind: 'sketch', label, marks }],
  })
}

test('sketch labels render a centred explicit overline and real subscript tspans with the halo kept stroke-only', () => {
  const tool = sketchTool([
    { kind: 'line', x: 240, y: 36, toX: 240, toY: 224 },
    { kind: 'text', label: 'x̄ = 100', x: 240, y: 24 },
    { kind: 'text', label: 't_{α/2}', x: 80, y: 40 },
    { kind: 'line', x: 200, y: 180, toX: 280, toY: 180, color: 'gold', label: '95% PI for X_(n+1) (hits a floor)' },
  ])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch-labels" value={1} change={() => {}} />)

  const readable = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text:not([aria-hidden="true"])')]
  const labels = readable.map((node) => node.textContent ?? '')
  expect(labels).toContain('x = 100')
  expect(labels).toContain('tα/2')
  expect(labels.join(' ')).not.toContain('\u0304')

  // Overlines are explicit SVG geometry just above the x-height, centred over the run.
  const overline = container.querySelector<SVGElement>('.sketch-labels text:not([aria-hidden="true"]) [data-overline]')!
  expect(overline).toBeTruthy()
  expect(overline.textContent).toBe('x')
  expect(overline.getAttribute('style') ?? '').not.toContain('overline')
  const topLine = container.querySelector<SVGLineElement>('.sketch-labels [data-overline-line="top"]')!
  expect(topLine).toBeTruthy()
  expect(topLine.getAttribute('fill')).toBe('none')
  const lineX1 = Number(topLine.getAttribute('x1'))
  const lineX2 = Number(topLine.getAttribute('x2'))
  // x̄ = 100 has 1 base + 6 more chars at 6.8 units each; anchor=middle at x=240.
  expect((lineX1 + lineX2) / 2).toBeCloseTo(219.6, 1)
  expect(Number(topLine.getAttribute('y1'))).toBeCloseTo(24 - 0.68 * 12, 1)
  expect(Number(topLine.getAttribute('x2')) - Number(topLine.getAttribute('x1'))).toBeCloseTo(6.8, 1)

  // The halo copy has no text-decoration overline and its line copy is stroke-only.
  const haloOverlines = [...container.querySelectorAll<SVGLineElement>('.sketch-labels [data-overline-line="halo"]')]
  expect(haloOverlines.length).toBeGreaterThan(0)
  for (const haloLine of haloOverlines) {
    expect(haloLine.getAttribute('fill')).toBe('none')
    expect(haloLine.getAttribute('stroke')).not.toBe(topLine.getAttribute('stroke'))
  }
  const haloText = container.querySelector<SVGElement>('.sketch-labels text[aria-hidden="true"] [data-overline]')!
  expect(haloText.getAttribute('style') ?? '').not.toContain('overline')

  const subs = [...container.querySelectorAll<SVGElement>('.sketch-labels text:not([aria-hidden="true"]) [data-script="sub"]')]
  expect(subs.map((node) => node.textContent)).toEqual(['α/2', 'n+1'])
  for (const sub of subs) {
    expect(sub.getAttribute('font-size')).toBe('0.72em')
    expect(Number(sub.getAttribute('dy'))).toBeGreaterThan(0)
  }

  const halos = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text[aria-hidden="true"]')]
  expect(halos).toHaveLength(readable.length)
  expect(halos.some((halo) => halo.querySelector('[data-overline]'))).toBe(true)
  expect(halos.some((halo) => halo.querySelector('[data-script="sub"]'))).toBe(true)
  expect(container.innerHTML.toLowerCase()).not.toContain('paint-order')
})

test('the full dy sequence includes the reset after a subscript', () => {
  const tool = sketchTool([{ kind: 'text', label: 'X_(n+1) (hits a floor)', x: 240, y: 100 }])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch-dy" value={1} change={() => {}} />)
  const text = container.querySelector('.sketch-labels text:not([aria-hidden="true"])')!
  const dy = [...text.querySelectorAll('tspan')].map((node) => Number(node.getAttribute('dy')))
  expect(dy).toEqual([0, 3, -3])
})

test('a very long sketch label is truncated with an ellipsis and keeps the full text in a hover title', () => {
  const full = 'A very long label '.repeat(5).trim()
  const tool = sketchTool([
    { kind: 'text', label: 'Short label', x: 120, y: 70 },
    { kind: 'text', label: full, x: 240, y: 100 },
  ])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch-long" value={1} change={() => {}} />)
  const labels = container.querySelector<SVGGElement>('.sketch-labels')!
  const readable = [...labels.querySelectorAll<SVGTextElement>('text:not([aria-hidden="true"])')]
  const longText = readable.find((node) => node.textContent?.endsWith('…'))!
  expect(longText).toBeTruthy()
  expect(longText.textContent!.length).toBeLessThan(full.length)
  const titles = labels.querySelectorAll('title')
  expect(titles).toHaveLength(1)
  expect(titles[0]!.textContent).toBe(full)
  const hoverTarget = titles[0]!.parentElement!
  expect(hoverTarget.tagName.toLowerCase()).toBe('rect')
  expect(hoverTarget.getAttribute('pointer-events')).toBe('all')
  expect(hoverTarget.closest('.sketch-labels')).toBe(labels)
  expect(Number(hoverTarget.getAttribute('width'))).toBeGreaterThan(0)
  expect(Number(hoverTarget.getAttribute('height'))).toBeGreaterThan(0)
  // Only the truncated label has a pointer-reachable hover target.
  expect(labels.querySelectorAll('[pointer-events="all"]')).toHaveLength(1)
  const handles = container.querySelector<SVGGElement>('.sketch-handles')!
  expect(labels.compareDocumentPosition(handles) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const runs = [...longText.querySelectorAll('tspan')]
  const firstX = Number(runs[0]!.getAttribute('data-run-x'))
  const last = runs[runs.length - 1]!
  const end = Number(last.getAttribute('data-run-x')) + Number(last.getAttribute('data-run-width'))
  expect(firstX).toBeGreaterThanOrEqual(-8)
  expect(end).toBeLessThanOrEqual(488)

  const shortOnly = sketchTool([{ kind: 'text', label: 'Short label', x: 120, y: 70 }])
  if (shortOnly.kind !== 'canvas') throw new Error('expected canvas')
  const shortView = render(<CanvasView tool={shortOnly} identity="sketch-short" value={1} change={() => {}} />)
  expect(shortView.container.querySelector('.sketch-labels title')).toBeNull()
  expect(shortView.container.querySelector('.sketch-labels [pointer-events="all"]')).toBeNull()
})

test('draggable sketch marks have a visible grip, an accessible slider name, CSS affordances and arrow-key dragging', () => {
  const tool = sketchTool([
    { kind: 'line', x: ['t'], y: 98, toX: 300, toY: 98, color: 'mint', label: '95% CI' },
  ])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const change = vi.fn()
  const { container } = render(<CanvasView tool={tool} identity="sketch-handle" value={1} change={change} />)
  const mark = container.querySelector<SVGGElement>('.move-mark')!
  expect(mark).toBeTruthy()
  expect(mark.getAttribute('role')).toBe('slider')
  expect(mark.getAttribute('aria-label')).toMatch(/drag, arrow keys/i)
  expect(mark.getAttribute('tabindex')).toBe('0')

  // A figure with interactive marks exposes group semantics so sliders are not flattened.
  const svg = container.querySelector('svg')!
  expect(svg.getAttribute('role')).toBe('group')
  expect(svg.getAttribute('aria-label')).toBeTruthy()
  expect(mark.closest('[data-wash]')).toBeNull()

  const grip = mark.querySelector('.move-grip')!
  expect(grip).toBeTruthy()
  expect(grip.getAttribute('aria-hidden')).toBe('true')
  expect(grip.querySelector('circle')?.getAttribute('fill')).toBe('var(--canvas)')
  expect(grip.querySelector('path')).toBeTruthy()
  expect(mark.querySelector('.move-ring')?.getAttribute('r')).not.toBe('21')

  fireEvent.keyDown(mark, { key: 'ArrowRight' })
  expect(change).toHaveBeenCalledWith(2)
  fireEvent.keyDown(mark, { key: 'ArrowLeft' })
  expect(change).toHaveBeenCalledWith(0)

  const here = new URL(import.meta.url)
  const css = readFileSync(new URL('../src/ui/illustration.css', here), 'utf8')
  expect(css).toMatch(/\.move-mark\s*\{[^}]*cursor:\s*grab/s)
  expect(css).not.toMatch(/cursor:\s*ew-resize/)
  expect(css).toMatch(/\.move-mark:active\s*\{[^}]*cursor:\s*grabbing/s)
  expect(css).toContain('.move-mark:hover .move-ring, .move-mark:focus-visible .move-ring')
  expect(css).toContain('.move-mark:hover .move-grip circle, .move-mark:focus-visible .move-grip circle')
  expect(css).toMatch(/prefers-reduced-motion:\s*reduce/)
  expect(css).toMatch(/forced-colors:\s*active/)
})

test('a vertical-only mark uses the neutral grab grip instead of a horizontal-only cursor and arrow', () => {
  const tool = sketchTool([{ kind: 'dot', x: 120, y: [100, 't', '+'], label: 'Point A', color: 'mint' }])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch-vertical" value={1} change={() => {}} />)
  const mark = container.querySelector<SVGGElement>('.move-mark')!
  expect(mark).toBeTruthy()
  expect(mark.getAttribute('data-motion')).toBe('vertical')
  const gripPath = mark.querySelector('.move-grip path')!.getAttribute('d')!
  expect(gripPath).toContain('h0.01')
  expect(gripPath).toContain('M120 98')
  expect(gripPath).toContain('M120 104')
  const svg = container.querySelector('svg')!
  expect(svg.getAttribute('role')).toBe('group')
})

test('interactive affordances stay outside the redraw wash and are filtered from animation clones', () => {
  const tool = sketchTool([{ kind: 'dot', x: ['t'], y: 100, label: 'Point A', color: 'mint' }])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch-wash" value={1} change={() => {}} />)
  for (const selector of ['.move-hit', '.move-ring', '.move-grip']) {
    expect(container.querySelector(selector)!.closest('[data-wash]')).toBeNull()
  }

  // Even if a data-wash subtree carries interactive affordances, clones omit them.
  const host = document.createElement('div')
  host.innerHTML =
    '<svg id="wash-test"><g data-wash=""><path d="M0 0h10v10Z"/><circle class="move-hit" r="5"/><circle class="move-ring" r="5"/><g class="move-grip"><path d="M0 0h1"/></g></g></svg>'
  document.body.append(host)
  const svg = host.querySelector('svg') as SVGSVGElement
  const cancel = vi.fn()
  Object.defineProperties(SVGElement.prototype, {
    animate: { configurable: true, value: () => ({ cancel }) },
    getTotalLength: { configurable: true, value: () => 20 },
  })
  try {
    const finish = animateSvg(svg)
    expect(svg.querySelector('.sketch .move-hit')).toBeNull()
    expect(svg.querySelector('.sketch .move-ring')).toBeNull()
    expect(svg.querySelector('.sketch .move-grip')).toBeNull()
    expect(svg.querySelector('.move-hit')).toBeTruthy()
    finish()
  } finally {
    Reflect.deleteProperty(SVGElement.prototype, 'animate')
    Reflect.deleteProperty(SVGElement.prototype, 'getTotalLength')
    host.remove()
  }
})


test('a sketch without draggable marks remains an img', () => {
  const tool = sketchTool([{ kind: 'dot', x: 100, y: 100, label: 'Fixed point' }])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch-static" value={1} change={() => {}} />)
  const svg = container.querySelector('svg')!
  expect(svg.getAttribute('role')).toBe('img')
})

test('overline geometry uses measured run advances and sits higher over uppercase bases', () => {
  const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getComputedTextLength')
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value: function (this: SVGElement) {
      const text = this.textContent ?? ''
      return [...text].reduce((sum, char) => sum + (char === 'W' ? 14 : char === 'i' ? 4 : 6), 0)
    },
  })
  try {
    const view = render(
      <svg>
        <FigureLabel text="\bar{W}" x={100} y={60} fill="var(--ink)" fontSize={12} />
        <FigureLabel text="\bar{i}" x={200} y={60} fill="var(--ink)" fontSize={12} />
      </svg>,
    )
    const lines = [...view.container.querySelectorAll<SVGLineElement>('[data-overline-line="top"]')]
    expect(lines).toHaveLength(2)
    const [upper, lower] = lines
    expect(Number(upper!.getAttribute('x2')) - Number(upper!.getAttribute('x1'))).toBeCloseTo(14, 1)
    expect(Number(lower!.getAttribute('x2')) - Number(lower!.getAttribute('x1'))).toBeCloseTo(4, 1)
    // Uppercase cap-height overline clears the taller glyph, so it sits above the lowercase bar.
    expect(Number(upper!.getAttribute('y1'))).toBeLessThan(Number(lower!.getAttribute('y1')))
  } finally {
    if (original) Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', original)
    else Reflect.deleteProperty(SVGElement.prototype, 'getComputedTextLength')
  }
})

test('standalone CI and PI captions render in full at normal and larger text sizes', () => {
  const ci = '95% CI for μ (shrinks toward 0)'
  const pi = '95% PI for X_(n+1) (hits a floor)'
  const tool = sketchTool([
    { kind: 'text', label: ci, x: 240, y: 76 },
    { kind: 'text', label: pi, x: 240, y: 156 },
  ])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  for (const scale of [1, 1.25]) {
    const { container, unmount } = render(
      <AccessScaleProvider scale={scale}>
        <CanvasView tool={tool} identity={`sketch-captions-${scale}`} value={1} change={() => {}} />
      </AccessScaleProvider>,
    )
    const readable = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text:not([aria-hidden="true"])')]
    const joined = readable.map((node) => node.textContent ?? '').join('|')
    expect(joined).toContain(ci)
    expect(joined).toContain('95% PI for Xn+1 (hits a floor)')
    expect(joined).not.toContain('…')
    expect(container.querySelector('.sketch-labels title')).toBeNull()
    expect(container.querySelector('.sketch-labels [pointer-events="all"]')).toBeNull()
    expect(readable.every((node) => node.style.fontSize === `${12 * scale}px`)).toBe(true)
    unmount()
  }
})

test('the actual CI and PI sketch keeps both captions on one line at normal and larger text sizes', () => {
  // The sketch from the learner's trial, inlined so the test does not depend on the
  // dev visual-check file, which changes every pass.
  const page = {
    blocks: [
      {
        kind: 'sketch',
        label: '95% CI for μ vs 95% PI for one future item (x̄ = 100, σ = 10)',
        marks: [
          { color: 'ink', kind: 'line', x: 240, y: 36, toX: 240, toY: 224 },
          { color: 'ink', kind: 'text', label: 'x̄ = 100', x: 240, y: 24 },
          { color: 'mint', kind: 'line', x: [240, 137.2, 't', 'sqrt', '/', '-'], y: 98, toX: [240, 137.2, 't', 'sqrt', '/', '+'], toY: 98 },
          { color: 'mint', kind: 'dot', radius: 4, x: 240, y: 98 },
          { color: 'mint', kind: 'text', label: '95% CI for μ (shrinks toward 0)', x: 240, y: 76 },
          { color: 'gold', kind: 'line', x: [240, 137.2, 1, 1, 't', '/', '+', 'sqrt', '*', '-'], y: 178, toX: [240, 137.2, 1, 1, 't', '/', '+', 'sqrt', '*', '+'], toY: 178 },
          { color: 'gold', kind: 'dot', radius: 4, x: 240, y: 178 },
          { color: 'gold', kind: 'text', label: '95% PI for X_(n+1) (hits a floor)', x: 240, y: 156 },
        ],
      },
    ] as unknown[],
  }
  const marks = (page!.blocks as Array<{ marks?: Array<{ kind: string; label?: string; x?: number }> }>)[0]!.marks!
  expect(
    marks
      .filter((mark) => mark.kind === 'text' && /^95% (CI|PI)/.test(mark.label ?? ''))
      .map((mark) => [mark.label, mark.x]),
  ).toEqual([
    ['95% CI for μ (shrinks toward 0)', 240],
    ['95% PI for X_(n+1) (hits a floor)', 240],
  ])
  const tool = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'CI and PI sketch',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: page!.blocks,
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  for (const scale of [1, 1.25]) {
    const { container, unmount } = render(
      <AccessScaleProvider scale={scale}>
        <CanvasView tool={tool} identity={`sketch-ci-pi-${scale}`} value={1} change={() => {}} />
      </AccessScaleProvider>,
    )
    const readable = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text:not([aria-hidden="true"])')]
    const texts = readable.map((node) => node.textContent ?? '')
    expect(texts).toContain('95% CI for μ (shrinks toward 0)')
    expect(texts).toContain('95% PI for Xn+1 (hits a floor)')
    expect(texts.filter((text) => text.includes('shrinks toward 0'))).toHaveLength(1)
    expect(texts.filter((text) => text.includes('hits a floor'))).toHaveLength(1)
    expect(texts.some((text) => text.includes('…'))).toBe(false)
    expect(container.querySelector('.sketch-labels title')).toBeNull()
    const captionNodes = readable.filter((node) => /95% (CI|PI)/.test(node.textContent ?? ''))
    expect(captionNodes).toHaveLength(2)
    for (const node of captionNodes) expect(Number(node.getAttribute('x'))).toBeCloseTo(240, 5)
    expect(container.querySelectorAll('.sketch-labels text[aria-hidden="true"]')).toHaveLength(readable.length)
    unmount()
  }
})

test('a constrained callout wraps onto two lines using the larger line spacing', () => {
  // Midpoint 100 leaves 188 units of room at scale 1, narrower than the 210.8-unit caption.
  const tool = sketchTool([{ kind: 'line', x: 70, y: 150, toX: 130, toY: 150, label: '95% CI for μ (shrinks toward 0)' }])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  for (const scale of [1, 1.16]) {
    const { container, unmount } = render(
      <AccessScaleProvider scale={scale}>
        <CanvasView tool={tool} identity={`sketch-wrap-${scale}`} value={1} change={() => {}} />
      </AccessScaleProvider>,
    )
    const readable = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text:not([aria-hidden="true"])')]
    const lines = readable.filter((node) => (node.textContent ?? '').includes('95% CI') || (node.textContent ?? '').includes('shrinks'))
    expect(lines.map((node) => node.textContent)).toEqual(['95% CI for μ', '(shrinks toward 0)'])
    const ys = lines.map((node) => Number(node.getAttribute('y')))
    expect(ys[1]! - ys[0]!).toBeCloseTo(16 * scale, 5)
    unmount()
  }
})

test('a long line callout keeps the whole label inside the sheet at normal and larger text sizes', () => {
  const label = '95% PI for X_(n+1) (hits a floor)'
  const tool = sketchTool([{ kind: 'line', x: 200, y: 180, toX: 280, toY: 180, color: 'gold', label }])
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  for (const scale of [1, 1.25]) {
    const { container, unmount } = render(
      <AccessScaleProvider scale={scale}>
        <CanvasView tool={tool} identity={`sketch-long-callout-${scale}`} value={1} change={() => {}} />
      </AccessScaleProvider>,
    )
    const readable = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text:not([aria-hidden="true"])')]
    const texts = readable.map((node) => node.textContent ?? '')
    expect(texts).toEqual(['95% PI for Xn+1 (hits a floor)'])
    expect(texts.some((text) => text.includes('…'))).toBe(false)
    expect(container.querySelector('.sketch-labels title')).toBeNull()
    const node = readable[0]!
    const tspans = [...node.querySelectorAll('tspan')]
    const firstX = Number(tspans[0]!.getAttribute('data-run-x'))
    const last = tspans[tspans.length - 1]!
    const end = Number(last.getAttribute('data-run-x')) + Number(last.getAttribute('data-run-width'))
    expect(firstX).toBeGreaterThanOrEqual(6 * scale - 1e-3)
    expect(end).toBeLessThanOrEqual(480 - 6 * scale + 1e-3)
    unmount()
  }
})
