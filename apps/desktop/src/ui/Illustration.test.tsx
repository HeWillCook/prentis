import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { DrawingSession, Illustration } from './Illustration'
import * as motion from './figureMotion'

test('each drawing plays once per workspace, with independent redraw and immediate cleanup', () => {
  const finish = vi.fn()
  const play = vi.spyOn(motion, 'animateFigure').mockReturnValue(finish)
  const view = (identity: string, step: number) => <DrawingSession>
    {identity && <Illustration identity={identity} viewBox="0 0 20 20" label={'Step ' + step}>
      <g data-wash=""><circle cx="10" cy="10" r={step} /></g>
    </Illustration>}
  </DrawingSession>
  const { rerender } = render(view('first', 1))
  rerender(view('first', 2))
  expect(play).toHaveBeenCalledTimes(1)
  fireEvent.keyDown(document, { key: 'Tab' })
  expect(finish).toHaveBeenCalledTimes(1)
  rerender(view('', 2))
  rerender(view('first', 2))
  expect(play).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Redraw'))
  fireEvent.pointerDown(document)
  expect(play).toHaveBeenCalledTimes(2)
  rerender(view('second', 1))
  expect(play).toHaveBeenCalledTimes(3)
  play.mockRestore()
})

test('contours stay in the same coordinate system without duplicating live identifiers', () => {
  const { container } = render(<svg id="page">
    <g transform="translate(100 40)">
      <g id="badge" data-wash=""><path id="outline" d="M0 0h20v10Z"/></g>
    </g>
  </svg>)
  const svg = container.querySelector('svg')!
  const original = svg.innerHTML
  const cancel = vi.fn()
  // jsdom lacks Web Animations and SVG geometry measurements.
  Object.defineProperties(SVGElement.prototype, {
    animate: { configurable: true, value: () => ({ cancel }) },
    getTotalLength: { configurable: true, value: () => 50 },
  })
  vi.useFakeTimers()
  try {
    const finish = motion.animateFigure(svg)
    expect(svg.querySelector('[transform] .sketch path')).toBeTruthy()
    expect(svg.querySelectorAll('#badge, #outline')).toHaveLength(2)
    expect(svg.querySelectorAll('[data-wash]')).toHaveLength(1)
    // A background WebKit view may never fire animation.onfinish.
    vi.advanceTimersByTime(2500)
    expect(svg.innerHTML).toBe(original)
    expect(cancel).toHaveBeenCalled()
    const count = cancel.mock.calls.length
    finish()
    expect(cancel).toHaveBeenCalledTimes(count)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    motion.animateFigure(svg)
    expect(svg.innerHTML).toBe(original)
  } finally {
    vi.useRealTimers()
    vi.restoreAllMocks()
    Reflect.deleteProperty(SVGElement.prototype, 'animate')
    Reflect.deleteProperty(SVGElement.prototype, 'getTotalLength')
  }
})
