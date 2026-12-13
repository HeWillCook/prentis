import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import { activity } from '../src/contracts'
import { CanvasView } from '../src/ui/CanvasView'

function draw(a: number, b: number, c: number, d: number) {
  const tool = activity.parse({
    kind: 'canvas', version: 1, title: 'Portrait',
    control: { label: 'k', min: 0, max: 1, start: 0, step: 1 },
    blocks: [{ kind: 'field', label: 'Phase portrait', a, b, c, d }],
  })
  if (tool.kind !== 'canvas') throw new Error('expected canvas')
  return render(<CanvasView tool={tool} identity="p" value={0} change={() => {}} />).container
}

test('a saddle shows a family of trajectories, its straight-line solutions with their eigenvalues, and the direction of time', () => {
  const view = draw(1, 0, 0, -2)
  expect(view.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 380 360')
  expect(view.querySelectorAll('[data-trajectory]').length).toBeGreaterThanOrEqual(8)
  const eigen = [...view.querySelectorAll('[data-eigenline]')].map((g) => g.textContent)
  expect(eigen).toEqual(['λ = −2', 'λ = 1'])
  expect(view.querySelectorAll('[data-time-arrow]').length).toBeGreaterThanOrEqual(8)
  expect(view.querySelector('.canvas-values')!.textContent).toContain('Saddle')
  expect(view.querySelector('.canvas-values')!.textContent).toContain('λ = −2, 1')
})

test('a spiral names its eigenvalues and turning direction and draws no straight-line solutions', () => {
  const view = draw(-1, -2, 2, -1)
  const values = view.querySelector('.canvas-values')!.textContent!
  expect(values).toContain('Stable spiral')
  expect(values).toContain('λ = −1 ± 2i')
  expect(values).toContain('counterclockwise')
  expect(view.querySelectorAll('[data-eigenline]')).toHaveLength(0)
  expect(view.querySelector('svg')!.getAttribute('aria-label')).toContain('counterclockwise')
})
