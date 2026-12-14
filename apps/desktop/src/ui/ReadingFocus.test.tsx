import { useRef } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, expect, test } from 'vitest'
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

beforeAll(() => {
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: function (this: Range) {
      const node = this.commonAncestorContainer
      const element = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement
      const text = element?.textContent ?? ''
      if (text.startsWith('First readable')) return makeRects([[10, 20, 200, 40], [10, 42, 180, 62]])
      if (text.startsWith('Second readable')) return makeRects([[10, 80, 200, 100], [10, 102, 190, 122]])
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
