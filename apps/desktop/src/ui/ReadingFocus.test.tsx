import { useRef } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { AnnotatedEquation } from './AnnotatedEquation'
import { MathText } from './MathText'
import { ReferenceView } from './ReferenceView'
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

type MockLine = { start: number; end: number; left: number; right: number; top: number; bottom: number }

const originalRects = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects')
let firstLineEnd = 21
let rectCalls = 0
let customLayouts = new WeakMap<Element, MockLine[]>()

function mockLine(start: number, end: number, top: number, left = 10, right = 200): MockLine {
  return { start, end, left, right, top, bottom: top + 20 }
}

function defaultLayoutFor(block: Element): MockLine[] | null {
  const text = block.textContent ?? ''
  if (text.startsWith('First readable')) {
    return [mockLine(0, firstLineEnd, 20), mockLine(firstLineEnd, text.length, 42, 10, 180)]
  }
  if (text.startsWith('Second readable')) {
    return [mockLine(0, 22, 80), mockLine(22, text.length, 102, 10, 190)]
  }
  if (text.startsWith('Nested scroller block')) {
    return [mockLine(0, 22, 320), mockLine(22, text.length, 342, 10, 190)]
  }
  if (text.startsWith('First line words')) {
    return [mockLine(0, 17, 20), mockLine(17, text.length, 42, 10, 180)]
  }
  return null
}

function closestReadingBlock(element: Element): HTMLElement | null {
  return (
    element.closest<HTMLElement>('[data-reading-block]') ??
    element.closest<HTMLElement>('.beat-explain-say, .md-paragraph, p')
  )
}

function blockForTextNode(node: Text): HTMLElement | null {
  return node.parentElement ? closestReadingBlock(node.parentElement) : null
}

function offsetWithinBlock(block: Element, node: Text, offset: number) {
  let total = 0
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    if (current === node) return total + offset
    total += (current as Text).data.length
    current = walker.nextNode()
  }
  return total + offset
}

beforeEach(() => {
  firstLineEnd = 21
  rectCalls = 0
  customLayouts = new WeakMap()
  document.documentElement.style.removeProperty('--access-type')
})

beforeAll(() => {
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value: function (this: Range) {
      rectCalls++
      const node = this.commonAncestorContainer
      if (node.nodeType === Node.TEXT_NODE) {
        const textNode = node as Text
        const block = blockForTextNode(textNode)
        if (!block) return makeRects([])
        const lines = customLayouts.get(block) ?? defaultLayoutFor(block)
        if (!lines?.length) return makeRects([])
        const start = offsetWithinBlock(block, textNode, this.startOffset)
        const end = offsetWithinBlock(block, textNode, this.endOffset)
        if (end <= start) return makeRects([])
        const rects: Array<[number, number, number, number]> = []
        for (const line of lines) {
          if (Math.min(end, line.end) > Math.max(start, line.start)) {
            rects.push([line.left, line.top, line.right, line.bottom])
          }
        }
        return makeRects(rects)
      }
      const element =
        node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : (node.parentElement as HTMLElement | null)
      if (!element) return makeRects([])
      const block = closestReadingBlock(element) ?? element
      const lines = customLayouts.get(block) ?? defaultLayoutFor(block)
      if (!lines?.length) return makeRects([])
      return makeRects(lines.map((line) => [line.left, line.top, line.right, line.bottom]))
    },
  })
})

afterAll(() => {
  document.documentElement.style.removeProperty('--access-type')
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

test('keyboard path: Tab moves between readable blocks, showing each whole with no line highlight', async () => {
  const user = userEvent.setup()
  render(<Harness enabled />)
  const [first, second] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  expect(first).toHaveAttribute('tabindex', '0')
  expect(second).toHaveAttribute('tabindex', '0')
  // Questions, feedback and status blocks never become extra Tab stops.
  expect(screen.getByRole('status')).not.toHaveAttribute('data-reading-block')

  await user.tab()
  expect(first).toHaveFocus()
  expect(first).not.toHaveAttribute('data-reading-dim')
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()

  await user.tab()
  expect(second).toHaveFocus()
  expect(second).not.toHaveAttribute('data-reading-dim')
  expect(second).not.toHaveAttribute('data-reading-current')
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()
})

test('Tab focus highlights the whole block; mouse move afterwards restores the line highlight', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  try {
    const user = userEvent.setup()
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))

    await user.tab()
    expect(first).toHaveFocus()
    expect(first).not.toHaveAttribute('data-reading-dim')
    expect(first).not.toHaveAttribute('data-reading-current')
    expect(highlightedText()).toBeNull()
    expect(registry.has('reading-line')).toBe(false)

    // Arrow keys no longer paint a line under keyboard focus.
    fireEvent.keyDown(first!, { key: 'ArrowDown' })
    expect(first).not.toHaveAttribute('data-reading-dim')
    expect(highlightedText()).toBeNull()
    expect(document.querySelector('.reading-line-band')).toBeNull()

    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(first).toHaveAttribute('data-reading-dim'))
    expect(first).toHaveAttribute('data-reading-current')
    expect(highlightedText()?.trim()).toBe('First readable block')
    expect(document.querySelector('.reading-line-band')).toBeNull()

    fireEvent.pointerMove(first!, { clientX: 40, clientY: 50 })
    await waitFor(() => expect(highlightedText()).toBe('has two lines.'))
    view.unmount()
  } finally {
    restore()
  }
})

test('Tab focus tells the room to dim other blocks, and pointer movement hands focus back to the line', async () => {
  const user = userEvent.setup()
  const view = render(<Harness enabled />)
  const [first, second] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  const host = view.container.firstElementChild as HTMLElement
  expect(host).not.toHaveAttribute('data-reading-keyboard')

  await user.tab()
  expect(first).toHaveFocus()
  expect(host).toHaveAttribute('data-reading-keyboard')
  expect(first).not.toHaveAttribute('data-reading-dim')
  expect(first).not.toHaveAttribute('data-reading-current')

  // The pointer brings the line highlight back, so the keyboard-only dimming ends at once.
  fireEvent.pointerMove(second!, { clientX: 40, clientY: 90 })
  await waitFor(() => expect(host).not.toHaveAttribute('data-reading-keyboard'))
  await waitFor(() => expect(second).toHaveAttribute('data-reading-current'))

  // Leaving the blocks with Shift+Tab hands the room back to an unfocused state.
  await user.tab({ shift: true })
  await waitFor(() => expect(host).not.toHaveAttribute('data-reading-keyboard'))
})

test('mutations from a desk divider drag do not schedule reading-focus rescans', async () => {
  const frames = installManualFrames()
  function DeskDragHarness() {
    const ref = useRef<HTMLDivElement>(null)
    useReadingFocus(ref, true)
    return (
      <div ref={ref}>
        <div className="desk-stage rz">
          <p className="beat-explain-say">First readable block has two lines.</p>
        </div>
      </div>
    )
  }
  const view = render(<DeskDragHarness />)
  try {
    const host = view.container.firstElementChild as HTMLElement
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    const stage = view.container.querySelector<HTMLElement>('.desk-stage')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    frames.flush()
    const scanQuery = vi.spyOn(host, 'querySelectorAll')
    for (let i = 1; i <= 4; i++) {
      stage.style.setProperty('--dz', `${i * 4}px`)
      await new Promise((resolve) => setTimeout(resolve, 0))
      frames.flush()
    }
    expect(scanQuery).not.toHaveBeenCalled()
    // Letting go ends the pause: the blocks are measured again once.
    stage.classList.remove('rz')
    await new Promise((resolve) => setTimeout(resolve, 0))
    frames.flush()
    expect(scanQuery).toHaveBeenCalled()
    scanQuery.mockRestore()
  } finally {
    frames.restore()
    view.unmount()
  }
})

test('arrow keys under keyboard focus do not move or paint a line highlight', async () => {
  render(<Harness enabled />)
  const [first] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  first!.focus()
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()

  fireEvent.keyDown(first!, { key: 'ArrowDown' })
  fireEvent.keyDown(first!, { key: 'ArrowUp' })
  fireEvent.keyDown(first!, { key: 'End' })
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(first).not.toHaveAttribute('data-reading-dim')
  expect(document.querySelector('.reading-line-band')).toBeNull()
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

type FakeHighlightRegistry = Map<string, { ranges: Array<{ toString(): string }> }>

function installHighlights() {
  const registry: FakeHighlightRegistry = new Map()
  const api = {
    set(name: string, highlight: { ranges: Array<{ toString(): string }> }) {
      registry.set(name, highlight)
    },
    delete(name: string) {
      registry.delete(name)
    },
    get(name: string) {
      return registry.get(name)
    },
    clear() {
      registry.clear()
    },
  }
  const previousCSS = Object.getOwnPropertyDescriptor(globalThis, 'CSS')
  const previousHighlight = Object.getOwnPropertyDescriptor(globalThis, 'Highlight')
  class FakeHighlight {
    ranges: Range[]
    constructor(...ranges: Range[]) {
      this.ranges = ranges
    }
  }
  Object.defineProperty(globalThis, 'CSS', {
    configurable: true,
    writable: true,
    value: { ...((globalThis as { CSS?: object }).CSS ?? {}), highlights: api },
  })
  Object.defineProperty(globalThis, 'Highlight', { configurable: true, writable: true, value: FakeHighlight })
  const highlightedText = () =>
    registry
      .get('reading-line')
      ?.ranges.map((range) => range.toString())
      .join('') ?? null
  const restore = () => {
    registry.clear()
    if (previousCSS) Object.defineProperty(globalThis, 'CSS', previousCSS)
    else delete (globalThis as { CSS?: object }).CSS
    if (previousHighlight) Object.defineProperty(globalThis, 'Highlight', previousHighlight)
    else delete (globalThis as { Highlight?: object }).Highlight
  }
  return { registry, highlightedText, restore }
}

type MockResizeObserver = {
  callback: ResizeObserverCallback
  targets: Set<Element>
  observe: ReturnType<typeof vi.fn>
  unobserve: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

function installResizeObserver() {
  const instances: MockResizeObserver[] = []
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')
  class FakeResizeObserver {
    callback: ResizeObserverCallback
    targets = new Set<Element>()
    observe = vi.fn((target: Element) => {
      this.targets.add(target)
    })
    unobserve = vi.fn((target: Element) => {
      this.targets.delete(target)
    })
    disconnect = vi.fn()
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
      instances.push(this as unknown as MockResizeObserver)
    }
  }
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: FakeResizeObserver,
  })
  const notify = (
    instance: MockResizeObserver,
    entries: Array<{ target: Element; width?: number; height?: number }>,
  ) => {
    instance.callback(
      entries.map(({ target, width = 300, height = 40 }) => ({
        target,
        contentRect: { width, height } as DOMRectReadOnly,
      })) as unknown as ResizeObserverEntry[],
      {} as ResizeObserver,
    )
  }
  const restore = () => {
    if (previous) Object.defineProperty(globalThis, 'ResizeObserver', previous)
    else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver
  }
  return { instances, notify, restore }
}

function installManualFrames() {
  const previousRaf = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame')
  const previousCancel = Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame')
  const queued = new Map<number, FrameRequestCallback>()
  let nextId = 1
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    writable: true,
    value: (callback: FrameRequestCallback) => {
      const id = nextId++
      queued.set(id, callback)
      return id
    },
  })
  Object.defineProperty(globalThis, 'cancelAnimationFrame', {
    configurable: true,
    writable: true,
    value: (id: number) => {
      queued.delete(id)
    },
  })
  return {
    pending: () => queued.size,
    flush: () => {
      const callbacks = [...queued.values()]
      queued.clear()
      for (const callback of callbacks) callback(0)
    },
    restore: () => {
      if (previousRaf) Object.defineProperty(globalThis, 'requestAnimationFrame', previousRaf)
      else delete (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame
      if (previousCancel) Object.defineProperty(globalThis, 'cancelAnimationFrame', previousCancel)
      else delete (globalThis as { cancelAnimationFrame?: unknown }).cancelAnimationFrame
    },
  }
}

test('CSS custom highlights dim the hovered block and paint the current line ink without a band', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const [first, second] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))

    const host = view.container.firstElementChild as HTMLElement
    expect(host).toHaveAttribute('data-reading-focus', 'highlight')
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(first).toHaveAttribute('data-reading-current'))
    expect(document.querySelector('.reading-line-band')).toBeNull()
    expect(first).toHaveAttribute('data-reading-dim')
    expect(second).not.toHaveAttribute('data-reading-dim')
    expect(highlightedText()?.trim()).toBe('First readable block')
    expect(registry.get('reading-line')?.ranges).toHaveLength(1)

    fireEvent.pointerMove(first!, { clientX: 40, clientY: 50 })
    await waitFor(() => expect(highlightedText()).toBe('has two lines.'))

    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First readable block'))

    fireEvent.pointerMove(second!, { clientX: 40, clientY: 90 })
    await waitFor(() => expect(second).toHaveAttribute('data-reading-current'))
    expect(first).not.toHaveAttribute('data-reading-dim')
    expect(first).not.toHaveAttribute('data-reading-current')
    expect(second).toHaveAttribute('data-reading-dim')
    expect(highlightedText()?.trim()).toBe('Second readable block')

    fireEvent.pointerMove(second!, { clientX: 40, clientY: 112 })
    await waitFor(() => expect(highlightedText()).toBe('has two lines.'))
    expect(document.querySelector('.reading-line-band')).toBeNull()
  } finally {
    restore()
  }
})

test('CSS highlight ranges span inline elements on the measured line', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  function InlineHarness() {
    const ref = useRef<HTMLDivElement>(null)
    useReadingFocus(ref, true)
    return (
      <div ref={ref}>
        <p className="beat-explain-say">
          First line words <strong>second line</strong> ends here.
        </p>
      </div>
    )
  }
  try {
    const view = render(<InlineHarness />)
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    const strong = block.querySelector('strong')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First line words'))
    const line0 = (registry.get('reading-line') as unknown as { ranges: Range[] }).ranges
    expect(line0.map((range) => range.toString())).toEqual(['First line words '])
    expect(line0.every((range) => range.startContainer.parentElement !== strong)).toBe(true)

    fireEvent.pointerMove(block, { clientX: 40, clientY: 50 })
    await waitFor(() => expect(highlightedText()).toBe('second line ends here.'))
    const line1 = (registry.get('reading-line') as unknown as { ranges: Range[] }).ranges
    expect(line1.map((range) => range.toString())).toEqual(['second line', ' ends here.'])
    expect((line1[0]!.startContainer as Text).parentElement).toBe(strong)
    view.unmount()
  } finally {
    restore()
  }
})

test('leaving the reading block clears the dim attribute and CSS highlight', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(first).toHaveAttribute('data-reading-dim'))
    expect(highlightedText()?.trim()).toBe('First readable block')

    fireEvent.pointerLeave(view.container.firstElementChild!)
    await waitFor(() => expect(first).not.toHaveAttribute('data-reading-dim'))
    expect(first).not.toHaveAttribute('data-reading-current')
    expect(highlightedText()).toBeNull()
    expect(registry.has('reading-line')).toBe(false)
  } finally {
    restore()
  }
})

test('turning line focus off removes the CSS highlight and dim attribute', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(first).toHaveAttribute('data-reading-dim'))
    expect(highlightedText()).not.toBeNull()

    view.rerender(<Harness enabled={false} />)
    await waitFor(() => expect(first).not.toHaveAttribute('data-reading-block'))
    expect(first).not.toHaveAttribute('data-reading-dim')
    expect(first).not.toHaveAttribute('data-reading-current')
    expect(highlightedText()).toBeNull()
    expect(registry.has('reading-line')).toBe(false)
    expect(view.container.firstElementChild).not.toHaveAttribute('data-reading-focus')
  } finally {
    restore()
  }
})

test('without CSS.highlights the band fallback still renders the pointer line and leaves keyboard focus whole', async () => {
  const view = render(<Harness enabled />)
  const [first] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  first!.focus()
  expect(first).not.toHaveAttribute('data-reading-dim')
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()

  fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
  await waitFor(() => expect(first).toHaveAttribute('data-reading-current'))
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band).not.toBeNull()
  expect(band.style.display).toBe('block')
  expect(band.style.top).toBe('20px')
  expect(first).not.toHaveAttribute('data-reading-dim')
  expect(view.container.firstElementChild).toHaveAttribute('data-reading-focus', 'band')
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
  fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
  await waitFor(() => expect(block).toHaveAttribute('data-reading-current'))

  view.rerender(<ExclusionToggle excluded />)
  await waitFor(() => expect(block).not.toHaveAttribute('data-reading-block'))
  expect(block).not.toHaveAttribute('tabindex')
  expect(block).not.toHaveAttribute('data-reading-current')
})

test('the pointer line highlight clears when the pointer leaves and keyboard focus never adds one', async () => {
  const view = render(<Harness enabled />)
  const [first, second] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  first!.focus()
  expect(first).not.toHaveAttribute('data-reading-current')

  fireEvent.pointerMove(second!, { clientX: 40, clientY: 90 })
  await waitFor(() => expect(second).toHaveAttribute('data-reading-current'))
  expect(first).not.toHaveAttribute('data-reading-current')
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band.style.top).toBe('80px')

  fireEvent.pointerLeave(view.container.firstElementChild!)
  await waitFor(() => expect(second).not.toHaveAttribute('data-reading-current'))
  expect(first).not.toHaveAttribute('data-reading-current')
  const cleared = document.querySelector<HTMLElement>('.reading-line-band')
  expect(cleared).not.toBeNull()
  expect(cleared!.style.display).toBe('none')

  fireEvent.keyDown(first!, { key: 'ArrowDown' })
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(cleared!.style.display).toBe('none')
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

test('arrow keys under keyboard focus leave scrolling and line highlighting alone', async () => {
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
  expect(scroller.scrollTop).toBe(0)
  expect(block).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()
})

test('document scroll repositions the active line band from cached line boxes', async () => {
  render(<Harness enabled />)
  const [first] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
  await waitFor(() => expect(first).toHaveAttribute('data-reading-current'))
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band.style.top).toBe('20px')

  // Scrolling moves the block in the viewport; the block-relative line mapping is reused.
  first!.getBoundingClientRect = () =>
    ({ top: 100, bottom: 140, left: 0, right: 300, width: 300, height: 40, x: 0, y: 100, toJSON: () => ({}) }) as DOMRect
  const before = rectCalls
  fireEvent.scroll(document)
  await waitFor(() => expect(band.style.top).toBe('120px'))
  expect(rectCalls).toBe(before)
})

test('a text-size layout change repaints the active highlight without new input', async () => {
  const { highlightedText, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First readable block'))

    // Larger type rewraps the block; changing the root factor must invalidate and repaint.
    firstLineEnd = 6
    const before = rectCalls
    document.documentElement.style.setProperty('--access-type', '1.16')
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First'))
    expect(rectCalls).toBeGreaterThan(before)
    expect(first).toHaveAttribute('data-reading-dim')
    expect(first).toHaveAttribute('data-reading-current')
    view.unmount()
  } finally {
    document.documentElement.style.removeProperty('--access-type')
    restore()
  }
})

test.each([
  ['data-spacing', 'roomy'],
  ['data-measure', 'narrow'],
])('a host %s layout change invalidates and repaints the active highlight', async (attribute, value) => {
  const { highlightedText, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const host = view.container.firstElementChild as HTMLElement
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First readable block'))

    firstLineEnd = 6
    const before = rectCalls
    host.setAttribute(attribute!, value!)
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First'))
    expect(rectCalls).toBeGreaterThan(before)
    expect(first).toHaveAttribute('data-reading-dim')
    expect(first).toHaveAttribute('data-reading-current')
    view.unmount()
  } finally {
    restore()
  }
})

test('an unrelated root style write does not invalidate measured blocks', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First readable block'))
    const before = rectCalls
    const activeHighlight = registry.get('reading-line')

    document.documentElement.style.setProperty('--unrelated-root', '1')
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(rectCalls).toBe(before)
    expect(registry.get('reading-line')).toBe(activeHighlight)
    expect(highlightedText()?.trim()).toBe('First readable block')

    document.documentElement.style.removeProperty('--unrelated-root')
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(rectCalls).toBe(before)
    expect(registry.get('reading-line')).toBe(activeHighlight)
    view.unmount()
  } finally {
    document.documentElement.style.removeProperty('--unrelated-root')
    restore()
  }
})

test('the initial ResizeObserver notification does not clear the active highlight', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  const resize = installResizeObserver()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First readable block'))
    const activeHighlight = registry.get('reading-line')
    const ro = resize.instances[0]!
    expect(ro.targets.has(first!)).toBe(true)
    const before = rectCalls

    resize.notify(ro, [{ target: first!, width: 300, height: 40 }])
    expect(registry.get('reading-line')).toBe(activeHighlight)
    expect(highlightedText()?.trim()).toBe('First readable block')
    expect(rectCalls).toBe(before)
    expect(first).toHaveAttribute('data-reading-dim')
    expect(first).toHaveAttribute('data-reading-current')
    view.unmount()
  } finally {
    resize.restore()
    restore()
  }
})

test('a resized block keeps its highlight registered until the next refresh frame replaces it', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  const resize = installResizeObserver()
  const frames = installManualFrames()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    frames.flush()
    expect(highlightedText()?.trim()).toBe('First readable block')
    const ro = resize.instances[0]!
    const initialHighlight = registry.get('reading-line')
    resize.notify(ro, [{ target: first!, width: 300, height: 40 }])
    expect(registry.get('reading-line')).toBe(initialHighlight)

    firstLineEnd = 6
    resize.notify(ro, [{ target: first!, width: 180, height: 40 }])
    // Before the scheduled frame, the old active highlight stays registered (no blink to dim).
    expect(registry.get('reading-line')).toBe(initialHighlight)
    expect(highlightedText()?.trim()).toBe('First readable block')
    expect(first).toHaveAttribute('data-reading-dim')
    expect(frames.pending()).toBeGreaterThan(0)

    frames.flush()
    expect(highlightedText()?.trim()).toBe('First')
    expect(registry.get('reading-line')).not.toBe(initialHighlight)
    expect(first).toHaveAttribute('data-reading-dim')
    expect(first).toHaveAttribute('data-reading-current')
    view.unmount()
  } finally {
    frames.restore()
    resize.restore()
    restore()
  }
})

function HiddenChildrenHarness() {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <p className="beat-explain-say">
        Before <span hidden>hidden words</span>
        <span style={{ display: 'none' }}> display words</span>
        <span style={{ visibility: 'hidden' }}> visibility words</span> after.
      </p>
    </div>
  )
}

test('generic hidden nodes are excluded from measurement and highlight ranges', async () => {
  const { registry, restore } = installHighlights()
  try {
    const view = render(<HiddenChildrenHarness />)
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    customLayouts.set(block, [mockLine(0, (block.textContent ?? '').length, 20, 10, 400)])
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(registry.get('reading-line')).toBeTruthy())
    const highlight = (registry.get('reading-line') as unknown as { ranges: Range[] }).ranges
    const text = highlight.map((range) => range.toString()).join('')
    expect(text).toContain('Before')
    expect(text).toContain('after')
    for (const hiddenText of ['hidden words', 'display words', 'visibility words']) {
      expect(text).not.toContain(hiddenText)
    }
    const hiddenTextNodes = new Set<Node>()
    for (const span of block.querySelectorAll('span')) {
      if (span.firstChild) hiddenTextNodes.add(span.firstChild)
    }
    expect(highlight.every((range) => !hiddenTextNodes.has(range.startContainer))).toBe(true)
    view.unmount()
  } finally {
    restore()
  }
})

function HiddenAttributeHarness() {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <p className="beat-explain-say">
        Before <span data-testid="toggle" hidden>secret words</span> after.
      </p>
    </div>
  )
}

test('toggling hidden inside the active block refreshes ranges on the next frame', async () => {
  const { highlightedText, restore } = installHighlights()
  try {
    const view = render(<HiddenAttributeHarness />)
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    customLayouts.set(block, [mockLine(0, (block.textContent ?? '').length, 20, 10, 400)])
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()).toContain('Before'))
    expect(highlightedText()).not.toContain('secret words')

    const span = view.getByTestId('toggle')
    const before = rectCalls
    span.removeAttribute('hidden')
    await waitFor(() => expect(highlightedText()).toContain('secret words'))
    expect(rectCalls).toBeGreaterThan(before)

    span.setAttribute('hidden', '')
    await waitFor(() => expect(highlightedText()).not.toContain('secret words'))
    expect(highlightedText()).toContain('Before')
    expect(highlightedText()).toContain('after')
    expect(block).toHaveAttribute('data-reading-dim')
    expect(block).toHaveAttribute('data-reading-current')
    view.unmount()
  } finally {
    restore()
  }
})

function RoomFocusHarness({ lineFocus, visible }: { lineFocus: boolean; visible: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, visible && lineFocus)
  return (
    <div ref={ref} hidden={!visible}>
      <p className="beat-explain-say">First readable block has two lines.</p>
    </div>
  )
}

function trackObservers() {
  const observed = new Map<MutationObserver, Node>()
  const disconnected = new Set<MutationObserver>()
  const originalObserve = MutationObserver.prototype.observe
  const originalDisconnect = MutationObserver.prototype.disconnect
  const observeSpy = vi
    .spyOn(MutationObserver.prototype, 'observe')
    .mockImplementation(function (this: MutationObserver, target: Node, options?: MutationObserverInit) {
      observed.set(this, target)
      return originalObserve.call(this, target, options)
    })
  const disconnectSpy = vi
    .spyOn(MutationObserver.prototype, 'disconnect')
    .mockImplementation(function (this: MutationObserver) {
      disconnected.add(this)
      return originalDisconnect.call(this)
    })
  const restore = () => {
    observeSpy.mockRestore()
    disconnectSpy.mockRestore()
  }
  return { observed, disconnected, restore }
}

test('turning line focus off disconnects the resize and both mutation observers', async () => {
  const resize = installResizeObserver()
  const tracked = trackObservers()
  try {
    const view = render(<RoomFocusHarness lineFocus visible />)
    const host = view.container.firstElementChild as HTMLElement
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(resize.instances[0]!.targets.has(block)).toBe(true))
    expect(resize.instances).toHaveLength(1)
    const hookObservers = [...tracked.observed].filter(
      ([observer, target]) =>
        !tracked.disconnected.has(observer) &&
        (target === host || target === document.documentElement),
    )
    expect(hookObservers).toHaveLength(2)

    view.rerender(<RoomFocusHarness lineFocus={false} visible />)
    await waitFor(() => expect(block).not.toHaveAttribute('data-reading-block'))
    expect(resize.instances[0]!.disconnect).toHaveBeenCalledTimes(1)
    expect(hookObservers.every(([observer]) => tracked.disconnected.has(observer))).toBe(true)
    view.unmount()
  } finally {
    tracked.restore()
    resize.restore()
  }
})

test('hiding the room disconnects the resize and both mutation observers', async () => {
  const resize = installResizeObserver()
  const tracked = trackObservers()
  try {
    const view = render(<RoomFocusHarness lineFocus visible />)
    const host = view.container.firstElementChild as HTMLElement
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(resize.instances[0]!.targets.has(block)).toBe(true))
    expect(resize.instances).toHaveLength(1)
    const hookObservers = [...tracked.observed].filter(
      ([observer, target]) =>
        !tracked.disconnected.has(observer) &&
        (target === host || target === document.documentElement),
    )
    expect(hookObservers).toHaveLength(2)

    view.rerender(<RoomFocusHarness lineFocus visible={false} />)
    await waitFor(() => expect(block).not.toHaveAttribute('data-reading-block'))
    expect(resize.instances[0]!.disconnect).toHaveBeenCalledTimes(1)
    expect(hookObservers.every(([observer]) => tracked.disconnected.has(observer))).toBe(true)
    expect(block).not.toHaveAttribute('data-reading-current')
    view.unmount()
  } finally {
    tracked.restore()
    resize.restore()
  }
})

test('content mutation in the active block refreshes the highlight on the next frame', async () => {
  const { registry, highlightedText, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(highlightedText()?.trim()).toBe('First readable block'))

    first!.textContent = 'Second readable block has two lines.'
    await waitFor(() => expect(highlightedText()?.trim()).toBe('Second readable block'))
    expect(registry.get('reading-line')).toBeTruthy()
    expect(first).toHaveAttribute('data-reading-dim')
    view.unmount()
  } finally {
    restore()
  }
})

test('unmount deletes only a highlight this hook owns', async () => {
  const { registry, restore } = installHighlights()
  try {
    const view = render(<Harness enabled />)
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(registry.get('reading-line')).toBeTruthy())

    const HighlightCtor = (globalThis as unknown as { Highlight: new () => { ranges: Range[] } }).Highlight
    const foreign = new HighlightCtor()
    registry.set('reading-line', foreign)
    view.unmount()
    expect(registry.get('reading-line')).toBe(foreign)

    const ownedView = render(<Harness enabled />)
    const [second] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(second).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(second!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(second).toHaveAttribute('data-reading-dim'))
    expect(registry.get('reading-line')).not.toBe(foreign)
    ownedView.unmount()
    expect(registry.has('reading-line')).toBe(false)
  } finally {
    restore()
  }
})

test('KaTeX MathML and annotation text is excluded from measurement and ranges', async () => {
  const { registry, restore } = installHighlights()
  function MathHarness() {
    const ref = useRef<HTMLDivElement>(null)
    useReadingFocus(ref, true)
    return (
      <div ref={ref}>
        <p className="beat-explain-say">
          <MathText>{'Before $\\frac{a}{b}$ after.'}</MathText>
        </p>
      </div>
    )
  }
  try {
    const view = render(<MathHarness />)
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    await waitFor(() => {
      expect(block).toHaveAttribute('data-reading-block')
      expect(block.querySelector('.katex-mathml')).not.toBeNull()
      expect(block.querySelector('.katex-html')).not.toBeNull()
    })
    expect(block.querySelector('.katex-mathml')!.textContent).toContain('frac')
    const fullText = block.textContent ?? ''
    customLayouts.set(block, [mockLine(0, fullText.length, 20, 10, 400)])
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(registry.get('reading-line')).toBeTruthy())
    const highlight = (registry.get('reading-line') as unknown as { ranges: Range[] }).ranges
    expect(highlight.length).toBeGreaterThan(0)
    const text = highlight.map((range) => range.toString()).join('')
    expect(text).toContain('Before')
    expect(text).toContain('after')
    expect(text).not.toContain('\\frac')
    expect(text).not.toContain('frac')
    // The visible KaTeX HTML copy (aria-hidden on .katex-html itself) is still measured.
    expect(
      highlight.some((range) => (range.startContainer as Text).parentElement?.closest('.katex-html')),
    ).toBe(true)
    for (const range of highlight) {
      const container = range.startContainer
      const element = container.nodeType === Node.TEXT_NODE ? (container as Text).parentElement : (container as Element)
      expect(element?.closest('.katex-mathml, annotation')).toBeNull()
      const ariaHidden = element?.closest('[aria-hidden="true"]')
      if (ariaHidden) expect(ariaHidden.classList.contains('katex-html')).toBe(true)
    }
    view.unmount()
  } finally {
    restore()
  }
})

test('whitespace-only and zero-width nodes create no spurious line ranges', async () => {
  const { registry, restore } = installHighlights()
  function ZeroWidthHarness() {
    const ref = useRef<HTMLDivElement>(null)
    useReadingFocus(ref, true)
    return (
      <div ref={ref}>
        <p className="beat-explain-say">
          Visible words<span>   </span>
          <span>{'\u200b'}</span>
        </p>
      </div>
    )
  }
  try {
    const view = render(<ZeroWidthHarness />)
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    customLayouts.set(block, [mockLine(0, (block.textContent ?? '').length, 20)])
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(registry.get('reading-line')).toBeTruthy())
    const highlight = (registry.get('reading-line') as unknown as { ranges: Range[] }).ranges
    expect(highlight).toHaveLength(1)
    expect(highlight[0]!.toString()).toBe('Visible words')
    view.unmount()
  } finally {
    restore()
  }
})

test('a line containing only non-text content stays dimmed with an empty highlight', async () => {
  const { registry, restore } = installHighlights()
  function NonTextHarness() {
    const ref = useRef<HTMLDivElement>(null)
    useReadingFocus(ref, true)
    return (
      <div ref={ref}>
        <p className="beat-explain-say">
          First line words <img alt="" />
        </p>
      </div>
    )
  }
  try {
    const view = render(<NonTextHarness />)
    const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
    const img = block.querySelector('img')!
    await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
    Object.defineProperty(img, 'getClientRects', {
      configurable: true,
      value: () => makeRects([[10, 60, 50, 80]]),
    })
    customLayouts.set(block, [mockLine(0, (block.textContent ?? '').length, 20)])
    fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
    await waitFor(() =>
      expect((registry.get('reading-line') as unknown as { ranges: Range[] } | undefined)?.ranges.length).toBeGreaterThan(0),
    )

    fireEvent.pointerMove(block, { clientX: 40, clientY: 75 })
    await waitFor(() =>
      expect((registry.get('reading-line') as unknown as { ranges: Range[] } | undefined)?.ranges).toHaveLength(0),
    )
    expect(block).toHaveAttribute('data-reading-dim')
    expect(block).toHaveAttribute('data-reading-current')
    view.unmount()
  } finally {
    restore()
  }
})

test('measuring a 3,000-character block scales with words, not characters', async () => {
  function LongBlockHarness() {
    const ref = useRef<HTMLDivElement>(null)
    useReadingFocus(ref, true)
    return (
      <div ref={ref}>
        <p className="beat-explain-say">{'alpha '.repeat(500)}</p>
      </div>
    )
  }
  const view = render(<LongBlockHarness />)
  const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
  await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
  expect(block.textContent).toHaveLength(3000)
  const lines: MockLine[] = []
  for (let i = 0; i < 50; i++) lines.push(mockLine(i * 60, (i + 1) * 60, 20 + i * 22))
  customLayouts.set(block, lines)
  const words = block.textContent!.trim().split(/\s+/).length
  rectCalls = 0
  fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
  await waitFor(() => expect(rectCalls).toBeGreaterThan(0))
  expect(rectCalls).toBeLessThanOrEqual(words + lines.length)
  expect(rectCalls).toBeLessThan(block.textContent!.length / 2)
})

test('turning line focus off restores the original Tab order and removes the band', async () => {
  const view = render(<Harness enabled />)
  const [first] = screen.getAllByText(/readable block/)
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
  await waitFor(() => expect(document.querySelector('.reading-line-band')).not.toBeNull())
  view.rerender(<Harness enabled={false} />)
  await waitFor(() => expect(first).not.toHaveAttribute('data-reading-block'))
  expect(first).not.toHaveAttribute('tabindex')
  expect(first).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()
})

function ProseHarness() {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <ReferenceView
        sections={[{ heading: 'Rules', body: 'A reference body with $x$ and enough prose.' }]}
        notes={[{ id: 'n1', target: 1, text: 'A module note body with prose.', createdAt: 0 }]}
      />
      <div className="viewer-notebook">
        <article className="viewer-nb-md">
          <MathText>{'Notebook markdown cell with plain prose.'}</MathText>
        </article>
      </div>
      <div className="beat-inline-walkthrough">
        <p className="beat-walk-how">
          <MathText>{'Walkthrough step how prose.'}</MathText>
        </p>
        <p className="beat-deriv-why">
          <MathText>{'Derivation line reason prose.'}</MathText>
        </p>
      </div>
      <section className="note-board">
        <MathText>{'Notebook body from the board.'}</MathText>
      </section>
      <div className="beat-solution">
        <strong>Why it works</strong>
        <p>
          <MathText>{'Worked solution prose.'}</MathText>
        </p>
      </div>
      <section className="walkthrough">
        <div aria-live="polite" data-reading-live="">
        <div className="method-how">
          <MathText>{'Method how prose.'}</MathText>
        </div>
        <div className="method-why">
          <MathText>{'Method why prose.'}</MathText>
        </div>
        </div>
        <div aria-live="polite" className="status-wrap">
          <p className="beat-walk-how">Status prose inside a plain live region.</p>
        </div>
      </section>
      <div className="past-why">
        <MathText>{'Earlier step reason prose.'}</MathText>
      </div>
    </div>
  )
}

test('reference, notebook, walkthrough and method prose are reading blocks', async () => {
  const view = render(<ProseHarness />)
  const reference = view.container.querySelector<HTMLElement>('.reference-section-body')!
  await waitFor(() => expect(reference).toHaveAttribute('data-reading-block'))
  expect(reference.querySelector('.md-paragraph')).not.toBeNull()
  expect(reference.querySelector('.md-paragraph')).not.toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.module-note-content p')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.viewer-nb-md .math-copy')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector('.viewer-nb-md .md-paragraph')).toBeNull()
  expect(view.container.querySelector<HTMLElement>('.beat-walk-how')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.beat-deriv-why')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.note-board > .math-copy')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.beat-solution p')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.method-how')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.method-why')).toHaveAttribute('data-reading-block')
  expect(view.container.querySelector<HTMLElement>('.past-why')).toHaveAttribute('data-reading-block')
})

test('an announced method step stays a live region, and a plain live region is never a reading block', async () => {
  const view = render(<ProseHarness />)
  const how = view.container.querySelector<HTMLElement>('.method-how')!
  await waitFor(() => expect(how).toHaveAttribute('data-reading-block'))
  expect(how.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite')
  // A real reading candidate inside a status region stays out: only an announced step opts in.
  const status = view.container.querySelector<HTMLElement>('.status-wrap .beat-walk-how')!
  expect(status).not.toHaveAttribute('data-reading-block')
})

function AriaHiddenHarness({ hidden }: { hidden: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <div aria-hidden={hidden ? 'true' : undefined}>
        <p className="beat-explain-say">First readable block has two lines.</p>
      </div>
    </div>
  )
}

test('a block under an aria-hidden ancestor is excluded and returns when the ancestor unhides', async () => {
  const view = render(<AriaHiddenHarness hidden={false} />)
  const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
  await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
  expect(block).toHaveAttribute('tabindex', '0')

  view.rerender(<AriaHiddenHarness hidden />)
  await waitFor(() => expect(block).not.toHaveAttribute('data-reading-block'))
  expect(block).not.toHaveAttribute('tabindex')

  view.rerender(<AriaHiddenHarness hidden={false} />)
  await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
  expect(block).toHaveAttribute('tabindex', '0')
})

function InteractiveHarness() {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, true)
  return (
    <div ref={ref}>
      <div className="beat-explain-say">
        First readable block has two lines.
        <button type="button">Action</button>
        <a href="#details">Details</a>
        <input aria-label="Field" />
        <textarea aria-label="Notes" />
        <select aria-label="Choice">
          <option>One</option>
        </select>
        <span contentEditable suppressContentEditableWarning>
          Editable
        </span>
      </div>
    </div>
  )
}

test('keyboard focus shows the whole block and leaves interactive descendants their keys', async () => {
  const view = render(<InteractiveHarness />)
  const block = view.container.querySelector<HTMLElement>('.beat-explain-say')!
  await waitFor(() => expect(block).toHaveAttribute('data-reading-block'))
  block.focus()
  expect(block).not.toHaveAttribute('data-reading-current')
  expect(document.querySelector('.reading-line-band')).toBeNull()

  // Interactive descendants keep their own keys.
  const interactive = block.querySelectorAll<HTMLElement>('a, button, input, textarea, select, [contenteditable]')
  expect(interactive).toHaveLength(6)
  for (const target of interactive) {
    expect(fireEvent.keyDown(target, { key: 'ArrowDown' })).toBe(true)
    expect(document.querySelector('.reading-line-band')).toBeNull()
  }

  fireEvent.pointerMove(block, { clientX: 40, clientY: 25 })
  await waitFor(() => expect(block).toHaveAttribute('data-reading-current'))
  const band = document.querySelector('.reading-line-band') as HTMLElement
  expect(band.style.top).toBe('20px')
})

function ExistingTabIndexHarness({ enabled, excluded }: { enabled: boolean; excluded?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useReadingFocus(ref, enabled)
  return (
    <div ref={ref}>
      <p className="beat-explain-say" tabIndex={-1}>
        First readable block has two lines.
      </p>
      <p className={excluded ? 'beat-explain-say beat-prompt' : 'beat-explain-say'} tabIndex={-1}>
        Second readable block has two lines.
      </p>
    </div>
  )
}

test('a pre-existing tabindex is restored when a block is unmarked or line focus is disabled', async () => {
  const view = render(<ExistingTabIndexHarness enabled />)
  const [first, second] = [...view.container.querySelectorAll<HTMLElement>('.beat-explain-say')]
  await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
  expect(first).toHaveAttribute('tabindex', '0')
  expect(second).toHaveAttribute('tabindex', '0')

  view.rerender(<ExistingTabIndexHarness enabled excluded />)
  await waitFor(() => expect(second).not.toHaveAttribute('data-reading-block'))
  expect(second).toHaveAttribute('tabindex', '-1')
  expect(first).toHaveAttribute('tabindex', '0')

  view.rerender(<ExistingTabIndexHarness enabled={false} excluded />)
  await waitFor(() => expect(first).not.toHaveAttribute('data-reading-block'))
  expect(first).toHaveAttribute('tabindex', '-1')
  expect(second).toHaveAttribute('tabindex', '-1')
})

test('disabling removes every reading-focus listener and a later scroll recreates nothing', async () => {
  const originalAdd = EventTarget.prototype.addEventListener
  const originalRemove = EventTarget.prototype.removeEventListener
  const listenerIds = new Map<unknown, number>()
  const active = new Map<string, { target: EventTarget; type: string }>()
  const watchedTypes = new Set(['pointermove', 'pointerleave', 'focusin', 'focusout', 'keydown', 'scroll', 'resize'])
  let nextId = 1
  const idFor = (value: unknown) => {
    let id = listenerIds.get(value)
    if (!id) {
      id = nextId++
      listenerIds.set(value, id)
    }
    return id
  }
  const keyFor = (target: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null) =>
    listener ? `${idFor(target)}:${type}:${idFor(listener)}` : ''
  const addSpy = vi
    .spyOn(EventTarget.prototype, 'addEventListener')
    .mockImplementation(function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
      if (watchedTypes.has(type) && listener) {
        active.set(keyFor(this, type, listener), { target: this, type })
      }
      return originalAdd.call(this, type, listener, options)
    })
  const removeSpy = vi
    .spyOn(EventTarget.prototype, 'removeEventListener')
    .mockImplementation(function (this: EventTarget, type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
      active.delete(keyFor(this, type, listener))
      return originalRemove.call(this, type, listener, options)
    })
  try {
    const view = render(<Harness enabled />)
    const host = view.container.firstElementChild as HTMLElement
    const [first] = screen.getAllByText(/readable block/)
    await waitFor(() => expect(first).toHaveAttribute('data-reading-block'))
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    await waitFor(() => expect(document.querySelector('.reading-line-band')).not.toBeNull())
    const relevant = () =>
      [...active.values()].filter((entry) => entry.target === host || entry.target === window)
    expect(relevant().length).toBeGreaterThan(0)

    view.rerender(<Harness enabled={false} />)
    await waitFor(() => expect(first).not.toHaveAttribute('data-reading-block'))
    expect(document.querySelector('.reading-line-band')).toBeNull()
    expect(relevant()).toEqual([])

    fireEvent.scroll(document)
    first!.focus()
    fireEvent.pointerMove(first!, { clientX: 40, clientY: 25 })
    fireEvent.keyDown(first!, { key: 'ArrowDown' })
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(document.querySelector('.reading-line-band')).toBeNull()
    expect(first).not.toHaveAttribute('data-reading-current')
  } finally {
    addSpy.mockRestore()
    removeSpy.mockRestore()
  }
})
