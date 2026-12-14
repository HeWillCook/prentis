import { readFileSync } from 'node:fs'
import { fireEvent, render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { activity } from '../src/contracts'
import { CanvasView } from '../src/ui/CanvasView'

test('sketch labels render a centred overline and real subscript tspans with the halo kept intact', () => {
  const tool = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Sketch labels',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'Interval labels',
        marks: [
          { kind: 'line', x: 240, y: 36, toX: 240, toY: 224 },
          { kind: 'text', label: 'x̄ = 100', x: 240, y: 24 },
          { kind: 'text', label: 't_{α/2}', x: 80, y: 40 },
          { kind: 'line', x: 200, y: 180, toX: 280, toY: 180, color: 'gold', label: '95% PI for X_(n+1) (hits a floor)' },
        ],
      },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const { container } = render(<CanvasView tool={tool} identity="sketch-labels" value={1} change={() => {}} />)

  const readable = [...container.querySelectorAll<SVGTextElement>('.sketch-labels text:not([aria-hidden="true"])')]
  const labels = readable.map((node) => node.textContent ?? '')
  expect(labels).toContain('x = 100')
  expect(labels).toContain('tα/2')
  expect(labels.join(' ')).not.toContain('\u0304')

  const overline = container.querySelector<SVGElement>('.sketch-labels text:not([aria-hidden="true"]) [data-overline]')!
  expect(overline).toBeTruthy()
  expect(overline.textContent).toBe('x')
  expect(overline.style.textDecoration).toContain('overline')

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

test('draggable sketch marks have a visible grip, an accessible slider name, CSS affordances and arrow-key dragging', () => {
  const tool = activity.parse({
    kind: 'canvas',
    version: 1,
    title: 'Draggable line',
    control: { label: 't', min: 0, max: 2, start: 1, step: 1 },
    blocks: [
      {
        kind: 'sketch',
        label: 'Moving interval',
        marks: [{ kind: 'line', x: ['t'], y: 98, toX: 300, toY: 98, color: 'mint', label: '95% CI' }],
      },
    ],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  const change = vi.fn()
  const { container } = render(<CanvasView tool={tool} identity="sketch-handle" value={1} change={change} />)
  const mark = container.querySelector<SVGGElement>('.move-mark')!
  expect(mark).toBeTruthy()
  expect(mark.getAttribute('role')).toBe('slider')
  expect(mark.getAttribute('aria-label')).toMatch(/drag, arrow keys/i)
  expect(mark.getAttribute('tabindex')).toBe('0')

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
  expect(css).toMatch(/\.move-mark\s*\{[^}]*cursor:\s*ew-resize/s)
  expect(css).toMatch(/\.move-mark:active\s*\{[^}]*cursor:\s*grabbing/s)
  expect(css).toContain('.move-mark:hover .move-ring, .move-mark:focus-visible .move-ring')
  expect(css).toContain('.move-mark:hover .move-grip circle, .move-mark:focus-visible .move-grip circle')
  expect(css).toMatch(/prefers-reduced-motion:\s*reduce/)
})
