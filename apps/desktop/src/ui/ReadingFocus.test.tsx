import { useRef } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { AnnotatedEquation } from './AnnotatedEquation'
import { MathText } from './MathText'
import { useReadingFocus } from './useReadingFocus'

function makeRects(lines: Array<[number, number, number, number]>) {
  return lines.map(([left, top, right, bottom]) => ({
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
    x: left,
    y: top,
    toJSON: () => ({}),
  })) as unknown as DOMRectList
}

const originalRects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects')
let firstOffset = 0

beforeEach(() => {
  firstOffset = 0
})

beforeAll(() => {
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: function (this: Range) {
      const node = this.commonAncestorContainer
      const element = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement
      const text = element?.textContent ?? ''
      if (text.startsWith('First readable'))
        return makeRects([
          [10, 20 + firstOffset, 200, 40 + firstOffset],
          [10, 42 + firstOffset, 180, 62 + firstOffset],
        ])
      if (text.startsWith('Second readable')) return makeRects([[10, 80, 200, 100], [10, 102, 190, 122]])
      if (text.startsWith('Nested scroller block'))
        return makeRects([
          [10, 320, 200, 340],
          [10, 342, 190, 362],
        ])
      return makeRects([])
    },
  })
})

afterAll(() => {
  if (originalRects) Object.defineProperty(Range.prototype, 'getClientRects', originalRects)
  else delete (Range.prototype as unknown as Record<string, unknown>).getClientRects
})

function Harness({ enabled }: { enabled: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, enabled)
  return (
    <div ref={ref}>
      <p className="beat-explain-say">First readable block has two lines.</p>
      <p className="beat-explain-say">Second readable block has two lines.</p>
      <p role="status">Feedback stays fully visible.</p>
    </div>
  )
}

test('off by default: no readable block enters the Tab order and no line band appears', () => {
  render(<Harness enabled={false} />)
  for (const block of screen.getAllByText(/readable block/)) {
    expect(block).not.toHaveAttribute('data-reading-block')
    expect(block).not.toHaveAttribute('tabindex')
  }
  expect(document.querySelector('.reading-line-band')).toBeNull()
})

test('keyboard path: Tab moves between readable blocks, which highlight their first line', async () => {
  const user = userEvent.setup()
  render(<Harness enabled />)
  const [first, second] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  expect(first).toHaveAttribute('tabindex', '0')
  expect(second).toHaveAttribute('tabindex', '0')
  // Questions, feedback and status blocks never become extra Tab stops.
  expect(screen.getByRole('status')).not.toHaveAttribute('data-reading-block')

  first!.focus()
  expect(first).toHaveAttribute('data-reading-current')
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band).not.toBeNull()
  expect(band.style.display).toBe('block')
  expect(band.style.top).toBe('20px')

  await user.tab()
  expect(second).toHaveFocus()
  expect(second).toHaveAttribute('data-reading-current')
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(band.style.top).toBe('80px')
})

test('arrow keys move the highlighted line inside the focused block', async () => {
  render(<Harness enabled />)
  const [first] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  first!.focus()
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band.style.top).toBe('20px')

  fireEvent.keyDown(first!, { key: 'ArrowDown' })
  expect(band.style.top).toBe('42px')

  fireEvent.keyDown(first!, { key: 'ArrowUp' })
  expect(band.style.top).toBe('20px')

  fireEvent.keyDown(first!, { key: 'End' })
  expect(band.style.top).toBe('42px')
})

test('pointer path: the highlighted line follows the line under the pointer', async () => {
  render(<Harness enabled />)
  const [, second] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(second).toHaveAttribute('data-reading-block'))
  fireEvent.pointerMove(second!, { clientX: 40, clientY: 90 })
  await waitFor(() => expect(second).toHaveAttribute('data-reading-current'))
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band.style.top).toBe('80px')

  fireEvent.pointerMove(second!, { clientX: 40, clientY: 112 })
  await waitFor(() => expect(band.style.top).toBe('102px'))
  expect(band.style.height).toBe('20px')
})

function ExclusionsHarness() {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <div className="beat-block">
        <p className="beat-prompt">
          <MathText>{'Prompt with $x$ and enough text.'}</MathText>
        </p>
        <div className="beat-prompt">
          <MathText>{'Checkpoint prompt with $y$.'}</MathText>
        </div>
        <div className="beat-deriv-row">
          <div className="beat-deriv-expr">
            <MathText>{'$y = x^2 + 1$'}</MathText>
          </div>
        </div>
        <AnnotatedEquation
          latex="y''+c\,y'+4y=0"
          parts={[
            { symbol: 'c', label: 'Damping', role: 'Controls decay', color: 'gold' },
            { symbol: '\\omega', label: 'Frequency', role: 'Sets the swing rate' },
          ]}
          label="Spring"
          onAsk={() => {}}
        />
        <p className="beat-explain-say">First readable block has two lines.</p>
      </div>
    </div>
  )
}

test('beat prompts, derivation expressions and equation tooltips are never reading blocks', async () => {
  const view = render(<ExclusionsHarness />)
  await waitFor(() => expect(view.container.querySelector('.beat-explain-say')).toHaveAttribute('data-reading-block'))
  const term = view.container.querySelector<HTMLElement>('[data-part="0"]')!
  fireEvent.click(term)
  const tip = view.container.querySelector<HTMLElement>('.eq-tip')!
  expect(tip).not.toBeNull()
  expect(tip.querySelector('.md-paragraph')).not.toBeNull()
  for (const el of view.container.querySelectorAll<HTMLElement>('.beat-prompt, .beat-deriv-expr, .eq-annotated, .eq-tip')) {
    expect(el).not.toHaveAttribute('data-reading-block')
    expect(el.querySelector('[data-reading-block]')).toBeNull()
  }
  for (const el of view.container.querySelectorAll<HTMLElement>('.beat-prompt, .beat-deriv-expr, .eq-tip')) {
    expect(el).not.toHaveAttribute('tabindex')
    expect(el.querySelector('[tabindex]')).toBeNull()
  }
  expect(view.container.querySelectorAll('.md-paragraph[data-reading-block]')).toHaveLength(0)
})

function ExclusionToggle({ excluded }: { excluded: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <p className={excluded ? 'beat-explain-say beat-prompt' : 'beat-explain-say'}>First readable block has two lines.</p>
    </div>
  )
}

test('a block that becomes excluded loses its reading-focus marks and tab stop', async () => {
  const view = render(<ExclusionToggle excluded={false} />)
  const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
  await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
  expect(block).toHaveAttribute('tabindex', '0')
  block.focus()
  expect(block).toHaveAttribute('data-reading-current')

  view.rerender(<ExclusionToggle excluded />)
  await waitFor(() => expect(block).not.toHaveAttribute('data-reading-block'))
  expect(block).not.toHaveAttribute('tabindex')
  expect(block).not.toHaveAttribute('data-reading-current')
})

test('hovering another block does not steal the focused block’s line after the pointer leaves', async () => {
  const view = render(<Harness enabled />)
  const [first, second] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  first!.focus()
  expect(first).toHaveAttribute('data-reading-current')
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band.style.top).toBe('20px')

  fireEvent.pointerMove(second!, { clientX: 40, clientY: 90 })
  await waitFor(() => expect(second).toHaveAttribute('data-reading-current'))
  expect(first).not.toHaveAttribute('data-reading-current')

  fireEvent.pointerLeave(view.container.firstElementChild!)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-current'))
  expect(second).not.toHaveAttribute('data-reading-current')
  expect(band.style.top).toBe('20px')

  fireEvent.keyDown(first!, { key: 'ArrowDown' })
  expect(band.style.top).toBe('42px')
  expect(first).toHaveAttribute('data-reading-current')
})

function NestedScrollerHarness() {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <div className="nested-scroller" style={{ overflowY: 'auto' }}>
        <p className="beat-explain-say">Nested scroller block has two lines.</p>
      </div>
    </div>
  )
}

test('arrow keys scroll the nearest nested scroller by the delta needed to show the active line', async () => {
  const view = render(<NestedScrollerHarness />)
  const scroller = view.container.querySelector<HTMLElement>('.nested-scroller')!
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 1000 })
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 200 })
  scroller.getBoundingClientRect = () =>
    ({ top: 100, bottom: 300, left: 0, right: 300, width: 300, height: 200, x: 0, y: 100, toJSON: () => ({}) }) as DOMRect
  scroller.scrollTop = 0
  const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
  await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
  block.focus()
  fireEvent.keyDown(block, { key: 'ArrowDown' })
  // Second line's bottom is 362; its nearest scroller ends at 300 with an 8px margin.
  expect(scroller.scrollTop).toBe(70)
})

test('document scroll repositions the active line band', async () => {
  render(<Harness enabled />)
  const [first] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  first!.focus()
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band.style.top).toBe('20px')

  firstOffset = 100
  fireEvent.scroll(document)
  await waitFor(() => expect(band.style.top).toBe('120px'))
})

test('turning line focus off restores the original Tab order and removes the band', async () => {
  const view = render(<Harness enabled />)
  const [first] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  first!.focus()
  expect(document.querySelector('.reading-line-band')).not.toBeNull()
  view.rerender(<Harness enabled={false} />)
  await waitFor(() => expect(first).not.toHaveAttribute('data-reading-block'))
  expect(first).not.toHaveAttribute('tabindex')
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()
})
