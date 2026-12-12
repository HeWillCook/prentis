import { render, screen, fireEvent } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { createLesson } from '../app'
import { TraceFigure } from './TraceFigure'
import { animateFigure } from './figureMotion'

afterEach(() => vi.unstubAllGlobals())

test('the figure cannot reveal the outcome before prediction', () => {
  const { trace } = createLesson()
  const onPick = vi.fn()
  render(<TraceFigure trace={trace} onPick={onPick} />)
  expect(screen.getByRole('img', { name: /Step 2/ })).toBeVisible()
  expect(screen.getByRole('button', { name: 'A · Queue, 1 item' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'C · Signal, Not sent' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'B · Wait list, Empty' }))
  fireEvent.click(screen.getByText('Redraw'))
  expect(onPick.mock.calls).toEqual([['wait-list']])
  expect(trace.cursor).toBe(2)
  expect(screen.queryByText(/missed|asleep|delivered/i)).toBeNull()
})

test('missing animation APIs and reduced motion leave final art intact', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.innerHTML = '<g data-wash=""><path d="M0 0L5 5"/></g>'
  const original = svg.innerHTML
  animateFigure(svg)()
  const animate = vi.fn()
  svg.animate = animate
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  animateFigure(svg)()
  expect(animate).not.toHaveBeenCalled()
  expect(svg.innerHTML).toBe(original)
})
