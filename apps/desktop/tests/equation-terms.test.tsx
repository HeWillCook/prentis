import { fireEvent, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { AnnotatedEquation } from '../src/ui/AnnotatedEquation'

const parts = [
  { symbol: 'c', label: 'Damping', role: 'Controls decay', color: 'gold' },
  { symbol: '\\omega', label: 'Frequency', role: 'Sets the swing rate' },
]

const focusStops = (root: HTMLElement) =>
  [root, ...root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')].filter(
    (el) => el.tabIndex >= 0 && !el.hasAttribute('disabled'),
  )

function escapeOn(target: Element, global: ReturnType<typeof vi.fn>) {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  fireEvent(target, event)
  return { event, globalReached: global.mock.calls.length > 0 }
}

function box(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

function mockTermRects(terms: HTMLElement[], rects: DOMRect[]) {
  terms.forEach((term, i) => {
    const rect = rects[i]!
    term.getBoundingClientRect = () => rect
  })
}

test('hovering a symbol in the equation says what it is, and clicking keeps it open with Ask', async () => {
  const ask = vi.fn()
  const view = render(<AnnotatedEquation latex="y''+c\,y'+\omega y=0" parts={parts} label="Spring" onAsk={ask} />)
  const terms = [...view.container.querySelectorAll<HTMLElement>('.katex-html .eq-term[data-part]')]
  expect(terms).toHaveLength(2)
  mockTermRects(terms, [box(100, 20, 10, 20), box(120, 20, 14, 20)])
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  fireEvent.pointerMove(math, { clientX: 104, clientY: 30 })
  expect(view.container.querySelector('.eq-tip')?.textContent).toContain('Controls decay')
  expect(view.container.querySelector('.eq-tip button')).toBeNull()
  fireEvent.click(math, { clientX: 104, clientY: 30 })
  expect(view.container.querySelector('.eq-tip button')).not.toBeNull()
  await userEvent.setup().click(view.container.querySelector<HTMLElement>('.eq-tip button')!)
  expect(ask).toHaveBeenCalledWith(parts[0])
})

test('the equation is one accessible control that announces every term, including one the equation does not show', async () => {
  const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={() => {}} />)
  // ω is not in this equation: it is listed underneath rather than lost.
  expect(view.container.querySelector('.eq-also')?.textContent).toContain('Frequency')
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  expect(math).toHaveAttribute('tabindex', '0')
  const user = userEvent.setup()
  await user.tab()
  expect(math).toHaveFocus()
  expect(view.container.querySelector('.eq-live')?.textContent).toBe('Damping: Controls decay')
  await user.keyboard('{ArrowRight}')
  expect(view.container.querySelector('.eq-live')?.textContent).toBe('Frequency: Sets the swing rate')
  await user.keyboard('{ArrowRight}')
  expect(view.container.querySelector('.eq-live')?.textContent).toBe('Damping: Controls decay')
  await user.keyboard('{Escape}')
  expect(view.container.querySelector('.eq-tip')).toBeNull()
})

test('there is one tab stop for the equation and no tab stop sits inside KaTeX aria-hidden layers', async () => {
  const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={() => {}} />)
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  // Every marked term inside the equation stays out of the tab order.
  expect(math.querySelectorAll('[data-part]').length).toBeGreaterThan(0)
  expect(focusStops(math)).toEqual([math])
  const stops = focusStops(view.container.querySelector<HTMLElement>('.eq-annotated')!)
  expect(stops.length).toBeGreaterThan(1)
  for (const stop of stops) expect(stop.closest('[aria-hidden="true"]')).toBeNull()
  // Tab leaves the equation for the legend chip, not for a hidden term.
  const user = userEvent.setup()
  await user.tab()
  expect(math).toHaveFocus()
  await user.tab()
  expect(view.container.querySelector<HTMLElement>('.eq-also .eq-also-term')).toHaveFocus()
})

test('Enter and Space pin the part the tooltip shows, not the first part', async () => {
  for (const pinKey of ['{Enter}', ' ']) {
    const ask = vi.fn()
    const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={ask} />)
    const user = userEvent.setup()
    await user.tab()
    await user.keyboard('{ArrowRight}')
    expect(view.container.querySelector('.eq-live')?.textContent).toBe('Frequency: Sets the swing rate')
    await user.keyboard(pinKey)
    const tip = view.container.querySelector<HTMLElement>('.eq-tip')
    expect(tip).not.toBeNull()
    expect(tip!.textContent).toContain('Frequency')
    await user.click(tip!.querySelector<HTMLElement>('button')!)
    expect(ask).toHaveBeenCalledWith(parts[1])
    view.unmount()
  }
})

test('Escape closes the tooltip from a legend chip or Ask without reaching the window handler', () => {
  const global = vi.fn()
  window.addEventListener('keydown', global)
  try {
    const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={() => {}} />)
    const chip = view.container.querySelector<HTMLElement>('.eq-also .eq-also-term')!
    fireEvent.click(chip)
    expect(view.container.querySelector('.eq-tip')).not.toBeNull()
    const fromChip = escapeOn(chip, global)
    expect(view.container.querySelector('.eq-tip')).toBeNull()
    expect(fromChip.event.defaultPrevented).toBe(true)
    expect(fromChip.globalReached).toBe(false)

    fireEvent.click(view.container.querySelector<HTMLElement>('[data-part="0"]')!)
    const ask = view.container.querySelector<HTMLElement>('.eq-tip button')!
    expect(ask).not.toBeNull()
    const fromAsk = escapeOn(ask, global)
    expect(view.container.querySelector('.eq-tip')).toBeNull()
    expect(fromAsk.event.defaultPrevented).toBe(true)
    expect(fromAsk.globalReached).toBe(false)
  } finally {
    window.removeEventListener('keydown', global)
  }
})

test('adjacent annotated terms each keep their own separate hit box and hover target', () => {
  const adjacent = [
    { symbol: 't', label: 'Critical value', role: 'From the t table', color: 'clay' },
    { symbol: 's', label: 'Sample standard deviation', role: 'Spread of the sample', color: 'sky' },
    { symbol: '\\sqrt{1+1/n}', label: 'Prediction spread', role: 'One future item', color: 'violet' },
  ]
  const view = render(
    <AnnotatedEquation
      latex={'\\bar{x} \\pm t_{\\alpha/2,n-1}\\,s\\sqrt{1+1/n}'}
      parts={adjacent}
      label="Prediction interval"
    />,
  )
  const terms = [...view.container.querySelectorAll<HTMLElement>('.katex-html .eq-term[data-part]')]
  expect(terms).toHaveLength(3)
  // No term is nested inside another, and adjacent terms are distinct spans.
  for (const term of terms) {
    expect(term.querySelector('[data-part]')).toBeNull()
    for (const other of terms) if (other !== term) expect(term.contains(other)).toBe(false)
  }
  mockTermRects(terms, [box(100, 20, 10, 18), box(116, 20, 12, 18), box(132, 20, 30, 18)])
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  for (const [index, expected] of [
    [0, 'Critical value'],
    [1, 'Sample standard deviation'],
    [2, 'Prediction spread'],
  ] as const) {
    const rect = [box(100, 20, 10, 18), box(116, 20, 12, 18), box(132, 20, 30, 18)][index]!
    fireEvent.pointerMove(math, { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 })
    expect(view.container.querySelector('.eq-tip')?.textContent).toContain(expected)
  }
})

test('geometric hover picks the nearest term within 6px, ties by centre, and none far away', () => {
  const labelled = [
    { symbol: 't', label: 'Critical value', role: 'From the t table', color: 'clay' },
    { symbol: 's', label: 'Sample standard deviation', role: 'Spread of the sample', color: 'sky' },
  ]
  const view = render(
    <AnnotatedEquation latex={'t\\,s'} parts={labelled} label="Symbols" />,
  )
  const terms = [...view.container.querySelectorAll<HTMLElement>('.katex-html .eq-term[data-part]')]
  expect(terms).toHaveLength(2)
  const t = box(100, 20, 10, 18)
  const s = box(116, 20, 20, 18)
  mockTermRects(terms, [t, s])
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  const tip = () => view.container.querySelector('.eq-tip')?.textContent ?? ''

  // 3px right of s still picks s even though the pointer is outside its glyph box.
  fireEvent.pointerMove(math, { clientX: s.right + 3, clientY: 30 })
  expect(tip()).toContain('Sample standard deviation')

  // Between the two terms the nearer one wins (2px from t, 4px from s).
  fireEvent.pointerMove(math, { clientX: 112, clientY: 30 })
  expect(tip()).toContain('Critical value')
  // 4px from t, 2px from s -> s.
  fireEvent.pointerMove(math, { clientX: 114, clientY: 30 })
  expect(tip()).toContain('Sample standard deviation')

  // A tie in edge distance goes to the nearer centre: x=113 is 3px from both edges but
  // closer to t's centre (105 vs 126).
  fireEvent.pointerMove(math, { clientX: 113, clientY: 30 })
  expect(tip()).toContain('Critical value')

  // 20px away from every term picks nothing and clears the unpinned tip.
  fireEvent.pointerMove(math, { clientX: 200, clientY: 100 })
  expect(view.container.querySelector('.eq-tip')).toBeNull()
})

test('pointer moves reuse cached term rects and resize recomputes them', () => {
  const liveParts = [
    { symbol: 't', label: 'Critical value', color: 'clay' },
    { symbol: 's', label: 'Sample standard deviation', color: 'sky' },
  ]
  const view = render(<AnnotatedEquation latex="t\\,s" parts={liveParts} label="Symbols" />)
  const terms = [...view.container.querySelectorAll<HTMLElement>('.katex-html .eq-term[data-part]')]
  expect(terms).toHaveLength(2)
  const rects = [box(100, 20, 10, 18), box(116, 20, 10, 18)]
  const calls = rects.map((rect, i) => {
    const spy = vi.fn(() => rect)
    terms[i]!.getBoundingClientRect = spy
    return spy
  })
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  fireEvent.pointerEnter(view.container.querySelector('.eq-annotated')!)
  const measured = calls.map((spy) => spy.mock.calls.length)
  expect(measured.every((count) => count > 0)).toBe(true)
  const before = calls.map((spy) => spy.mock.calls.length)
  for (let n = 0; n < 5; n++) {
    fireEvent.pointerMove(math, { clientX: 104 + n, clientY: 30 })
  }
  expect(calls.map((spy) => spy.mock.calls.length)).toEqual(before)
  fireEvent(window, new Event('resize'))
  const afterResize = calls.map((spy) => spy.mock.calls.length)
  expect(afterResize.every((count, i) => count > before[i]!)).toBe(true)
})

test('scrolling a nested container invalidates cached term rects', () => {
  const liveParts = [
    { symbol: 't', label: 'Critical value', color: 'clay' },
    { symbol: 's', label: 'Sample standard deviation', color: 'sky' },
  ]
  const view = render(
    <div data-testid="scroller" style={{ overflow: 'auto', height: '100px' }}>
      <AnnotatedEquation latex="t\\,s" parts={liveParts} label="Symbols" />
    </div>,
  )
  const terms = [...view.container.querySelectorAll<HTMLElement>('.katex-html .eq-term[data-part]')]
  const rects = [box(100, 20, 10, 18), box(116, 20, 10, 18)]
  const calls = rects.map((rect, i) => {
    const spy = vi.fn(() => rect)
    terms[i]!.getBoundingClientRect = spy
    return spy
  })
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  fireEvent.pointerEnter(view.container.querySelector('.eq-annotated')!)
  const before = calls.map((spy) => spy.mock.calls.length)
  fireEvent.pointerMove(math, { clientX: 104, clientY: 30 })
  expect(calls.map((spy) => spy.mock.calls.length)).toEqual(before)
  fireEvent.scroll(view.getByTestId('scroller'))
  fireEvent.pointerMove(math, { clientX: 105, clientY: 30 })
  const afterScroll = calls.map((spy) => spy.mock.calls.length)
  expect(afterScroll.every((count, i) => count > before[i]!)).toBe(true)
})

test('tabbing from the equation to a chip clears an unpinned tooltip', async () => {
  const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={() => {}} />)
  const user = userEvent.setup()
  await user.tab()
  expect(view.container.querySelector<HTMLElement>('.eq-math')).toHaveFocus()
  const hint = view.container.querySelector('.eq-tip')
  expect(hint).not.toBeNull()
  expect(hint!.querySelector('button')).toBeNull()
  await user.tab()
  expect(view.container.querySelector<HTMLElement>('.eq-also .eq-also-term')).toHaveFocus()
  expect(view.container.querySelector('.eq-tip')).toBeNull()
})

test('the shaded fraction uses the full stacked box including the denominator', () => {
  const fraction = String.raw`\frac{s}{\sqrt n}`
  const view = render(<AnnotatedEquation latex={fraction} parts={[{symbol: fraction, label: 'Error'}]} label="Error" />)
  expect(view.container.querySelector('.eq-term .mfrac')?.closest('.eq-term')).toHaveClass('eq-stacked')
})

test('a small symbol inside a fraction reports hover and accepts a paired external highlight without rebuilding KaTeX', () => {
  const fractionParts = [
    { symbol: 's', label: 'Sample standard deviation', color: 'gold' },
    { symbol: '\\sqrt{n}', label: 'Root of the sample size', color: 'violet' },
  ]
  const active = vi.fn()
  const view = render(
    <AnnotatedEquation
      latex={String.raw`\frac{s}{\sqrt{n}}`}
      parts={fractionParts}
      label="Standard error"
      onActivePart={active}
    />,
  )
  const small = view.container.querySelector<HTMLElement>('.katex-html .eq-term[data-part="0"]')!
  const root = view.container.querySelector<HTMLElement>('.katex-html .eq-term[data-part="1"]')!
  expect(small).not.toHaveClass('eq-stacked')
  expect(root).toHaveClass('eq-stacked')
  mockTermRects([small, root], [box(100, 10, 6, 10), box(110, 10, 20, 34)])
  const math = view.container.querySelector<HTMLElement>('.eq-math')!
  fireEvent.pointerMove(math, { clientX: 103, clientY: 15 })
  expect(active).toHaveBeenLastCalledWith(0)
  expect(small).toHaveClass('active')
  expect(root).not.toHaveClass('active')

  view.rerender(
    <AnnotatedEquation
      latex={String.raw`\frac{s}{\sqrt{n}}`}
      parts={fractionParts.map((part) => ({ ...part }))}
      label="Standard error"
      activePart={1}
      onActivePart={active}
    />,
  )
  expect(view.container.querySelector('.katex-html .eq-term[data-part="0"]')).toBe(small)
  expect(view.container.querySelector('.katex-html .eq-term[data-part="1"]')).toBe(root)
  expect(small).not.toHaveClass('active')
  expect(root).toHaveClass('active')
})
