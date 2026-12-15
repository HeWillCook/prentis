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

test('hovering a symbol in the equation says what it is, and clicking keeps it open with Ask', async () => {
  const ask = vi.fn()
  const view = render(<AnnotatedEquation latex="y''+c\,y'+4y=0" parts={parts} label="Spring" onAsk={ask} />)
  const term = view.container.querySelector<HTMLElement>('[data-part="0"]')!
  fireEvent.pointerOver(term)
  expect(view.container.querySelector('.eq-tip')?.textContent).toContain('Controls decay')
  expect(view.container.querySelector('.eq-tip button')).toBeNull()
  fireEvent.click(term)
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
  for (const [index, expected] of [
    [0, 'Critical value'],
    [1, 'Sample standard deviation'],
    [2, 'Prediction spread'],
  ] as const) {
    fireEvent.pointerOver(terms[index]!)
    expect(view.container.querySelector('.eq-tip')?.textContent).toContain(expected)
  }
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
