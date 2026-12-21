import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { VisualDeskLab } from '../src/ui/VisualDeskLab'

// The embedded labs for the Today, Access and Desk sections of review/visual-check.json.
// Each lab mounts the real TodayCard, TiledWorkspace and line-focus hook with invented
// content and disposable component state, so a reviewer can try the feature without a
// course, without the teacher and without touching saved data.

function splitOf() {
  return JSON.parse(screen.getByTestId('lab-split').textContent || 'null') as {
    main: number
    sides?: number[]
  } | null
}

function arrivalsOf() {
  return JSON.parse(screen.getByTestId('lab-arrivals').textContent || '[]') as string[]
}

test('it owns only the today, access and desk labs', () => {
  const { container } = render(<VisualDeskLab lab={{ kind: 'bank', mode: 'search' }} />)
  expect(container).toBeEmptyDOMElement()
})

test('today full: one lead with its why-now and time, and the composer keeps focus once the learner types', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'full' }} />)

  const lead = screen.getByRole('button', { name: /Start: First-order linear equations/ })
  await waitFor(() => expect(lead).toHaveFocus())
  expect(lead.textContent).toContain('~12 min')
  expect(document.querySelectorAll('.today-card button.primary')).toHaveLength(1)
  expect(document.querySelector('.today-reason')!.textContent).toBe('Not checked · midterm in 5 days')

  const composer = screen.getByLabelText('Ask the teacher')
  await user.click(composer)
  await user.type(composer, 'Why does this work?')
  expect(composer).toHaveFocus()
  expect(lead).not.toHaveFocus()

  // Erasing the draft does not take focus back from the composer.
  await user.clear(composer)
  expect(composer).toHaveFocus()
})

test('today bar: a slim bar over an open card, and Close hides it only for this lab visit', async () => {
  const user = userEvent.setup()
  const view = render(<VisualDeskLab lab={{ kind: 'today', mode: 'bar' }} />)

  expect(document.querySelector('.today-bar')).not.toBeNull()
  expect(document.querySelector('.today-card')).toBeNull()
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
  expect(screen.getByRole('button', { name: /Start: First-order linear equations/ })).not.toHaveFocus()
  // The bar sits above a real desk card, not a picture of one.
  expect(document.querySelectorAll('.desk-window')).toHaveLength(1)

  await user.click(screen.getByRole('button', { name: 'Close Today' }))
  expect(screen.queryByRole('region', { name: 'Today' })).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Show Today' }))
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()

  // The hidden state is disposable: a fresh mount starts with Today showing again.
  view.unmount()
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'bar' }} />)
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
})

test('today options: due review first, then a stale Beat with its left day and one offer', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'options' }} />)

  await user.click(screen.getByText('Other options'))
  const body = document.querySelector<HTMLElement>('.today-more-body')!
  const labels = [...body.querySelectorAll('button')].map((button) =>
    button.textContent?.replace(/\s+/g, ' ').trim(),
  )
  expect(labels[0]).toBe('Review 4 items · ~3 min')
  expect(body.textContent).toContain('5 more waiting')
  expect(body.textContent).toContain('left 2026-12-10')
  expect(within(body).getByRole('button', { name: 'Keep' })).toBeVisible()

  const resumes = within(body).getAllByRole('button', { name: 'Resume' })
  expect(resumes).toHaveLength(2)
  await user.click(resumes[0]!)
  expect(screen.getByRole('status')).toHaveTextContent('Resume: Prediction intervals')
})

test('today escape: the first Escape closes options and returns focus, the second hides Today', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'escape' }} />)

  const more = screen.getByRole('button', { name: /Other options/ })
  await user.click(more)
  const options = screen.getByRole('region', { name: 'Other options' })
  within(options).getByRole('button', { name: /Review 4 items/ }).focus()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('region', { name: 'Other options' })).toBeNull()
  expect(more).toHaveFocus()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('region', { name: 'Today' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Show Today' })).toBeVisible()
})

test('today line focus: Today still shows, prose joins the Tab order and labels carry no raw maths', async () => {
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'line-focus' }} />)

  expect(document.querySelector('.study-room')).toHaveAttribute('data-line-focus', 'on')
  expect(screen.getByRole('region', { name: 'Today' })).toBeVisible()
  const lead = screen.getByRole('button', { name: /Start: Two-sided/ })
  expect(lead).toHaveAttribute('title', 'Start: Two-sided t-interval')
  expect(lead.getAttribute('title')).not.toContain('$')

  await waitFor(() =>
    expect(document.querySelectorAll('.reading p[data-reading-block]').length).toBeGreaterThan(0),
  )
  for (const block of document.querySelectorAll('.reading p')) {
    expect(block).toHaveAttribute('tabindex', '0')
  }
  const first = document.querySelector<HTMLElement>('.reading p')!
  first.focus()
  expect(first).toHaveFocus()
  expect(first).not.toHaveAttribute('data-reading-dim')
})

test('today progress: Today and Progress name the same lead, and one failure offers Retry on both', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'progress' }} />)

  const progress = screen.getByRole('region', { name: 'Progress' })
  expect(progress.textContent).toContain('Start: First-order linear equations')
  await user.click(within(progress).getByRole('button', { name: 'Start' }))
  expect(screen.getByRole('status')).toHaveTextContent('Started: First-order linear equations')

  await user.click(screen.getByRole('checkbox', { name: 'Simulate ranking failure' }))
  expect(screen.getAllByRole('button', { name: 'Retry' })).toHaveLength(2)
  // Both surfaces name the same failure, so one Retry clears both without a reload.
  expect(screen.getAllByText("Today couldn't load.")).toHaveLength(2)
  await user.click(screen.getAllByRole('button', { name: 'Retry' })[0]!)
  expect(screen.queryByText("Today couldn't load.")).toBeNull()
})

test('today ending: a finished Beat offers its review, a teacher reply leaves it there, a new subject starts clean', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'ending' }} />)

  expect(screen.queryByRole('region', { name: 'Today' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Finish the Beat' }))
  await user.click(screen.getByRole('button', { name: 'Review 3 due' }))
  expect(screen.getByRole('status')).toHaveTextContent('Reviewing 3 due')

  await user.click(screen.getByRole('button', { name: 'Send a teacher reply' }))
  expect(screen.getByRole('button', { name: 'Review 3 due' })).toBeVisible()
  expect(screen.queryByRole('region', { name: 'Today' })).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Start a new subject' }))
  expect(screen.getByText('What do you want to learn?')).toBeVisible()
})

test('today timing: finishing the lead hands over to due review and re-reading leaves worked time alone', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'today', mode: 'timing' }} />)

  expect(screen.getByRole('button', { name: /Continue: Separable equations/ })).toBeVisible()
  const worked = document.querySelector('.lab-worked')!.textContent
  await user.click(screen.getByRole('button', { name: 'Re-read the old Beat' }))
  expect(document.querySelector('.lab-worked')!.textContent).toBe(worked)

  await user.click(screen.getByRole('button', { name: 'Finish the lead' }))
  expect(screen.getByRole('button', { name: /Review 3 items/ })).toBeVisible()
  await user.click(screen.getByText('Other options'))
  const body = document.querySelector<HTMLElement>('.today-more-body')!
  expect(body.textContent).toContain('left 2026-12-15')
})

test('access all: every choice lands on the room and the reset returns it to standard', async () => {
  const user = userEvent.setup()
  const { container } = render(<VisualDeskLab lab={{ kind: 'access', mode: 'all' }} />)
  const room = container.querySelector('.study-room')!

  await user.click(within(screen.getByRole('group', { name: 'Text size' })).getByRole('radio', { name: 'Larger' }))
  expect(room).toHaveAttribute('data-text-size', 'larger')
  await user.click(within(screen.getByRole('group', { name: 'Spacing' })).getByRole('radio', { name: 'Roomier' }))
  expect(room).toHaveAttribute('data-spacing', 'roomy')
  await user.click(within(screen.getByRole('group', { name: 'Line length' })).getByRole('radio', { name: 'Narrow' }))
  expect(room).toHaveAttribute('data-measure', 'narrow')
  await user.click(screen.getByRole('checkbox', { name: 'Line focus' }))
  expect(room).toHaveAttribute('data-line-focus', 'on')
  await user.click(within(screen.getByRole('group', { name: 'Motion' })).getByRole('radio', { name: 'Reduce motion' }))
  expect(room).toHaveAttribute('data-motion', 'reduced')

  await user.click(screen.getByRole('button', { name: 'Use standard settings' }))
  for (const name of ['data-text-size', 'data-spacing', 'data-measure', 'data-line-focus', 'data-motion']) {
    expect(room).not.toHaveAttribute(name)
  }
})

test('access line focus: the one control it has turns line focus on and puts prose in the Tab order', async () => {
  const user = userEvent.setup()
  const { container } = render(<VisualDeskLab lab={{ kind: 'access', mode: 'line-focus' }} />)
  const room = container.querySelector('.study-room')!

  expect(screen.queryByRole('group', { name: 'Text size' })).toBeNull()
  await user.click(screen.getByRole('checkbox', { name: 'Line focus' }))
  expect(room).toHaveAttribute('data-line-focus', 'on')

  await waitFor(() =>
    expect(container.querySelectorAll('.reading p[data-reading-block]').length).toBeGreaterThan(0),
  )
  const first = container.querySelector<HTMLElement>('.reading p')!
  first.focus()
  expect(first).toHaveFocus()
})

test('desk drag: the real dividers resize the desk and the split lives only in the lab', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'desk', mode: 'drag' }} />)

  const divider = await screen.findByRole('separator', { name: 'Resize columns' })
  expect(divider).toHaveAttribute('aria-valuenow', '61')
  expect(splitOf()).toBeNull()

  fireEvent.keyDown(divider, { key: 'ArrowRight' })
  await waitFor(() => expect(divider).toHaveAttribute('aria-valuenow', '63'))
  expect(splitOf()).toEqual({ main: 0.63, sides: [1] })

  // A drag cancelled by Escape is not committed.
  const stage = document.querySelector<HTMLElement>('.desk-stage')!
  fireEvent.pointerDown(divider, { button: 0, clientX: 400, clientY: 100, pointerId: 1 })
  fireEvent.pointerMove(window, { clientX: 450, clientY: 100, pointerId: 1 })
  fireEvent.keyDown(stage, { key: 'Escape' })
  fireEvent.pointerUp(window, { clientX: 450, clientY: 100, pointerId: 1 })
  expect(splitOf()).toEqual({ main: 0.63, sides: [1] })

  await user.click(screen.getByRole('button', { name: 'Reset split' }))
  expect(splitOf()).toBeNull()
  expect(divider).toHaveAttribute('aria-valuenow', '61')
})

test('desk limits: an out of range saved split is clamped and the desk still opens', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'desk', mode: 'limits' }} />)

  await user.click(screen.getByRole('button', { name: 'Load odd saved split' }))
  const divider = await screen.findByRole('separator', { name: 'Resize columns' })
  const now = Number(divider.getAttribute('aria-valuenow'))
  expect(now).toBeLessThanOrEqual(Number(divider.getAttribute('aria-valuemax')))
  expect(now).toBeGreaterThanOrEqual(Number(divider.getAttribute('aria-valuemin')))
  expect(splitOf()!.main).toBeLessThanOrEqual(0.65)
  expect(splitOf()!.main).toBeGreaterThanOrEqual(0.35)
})

test('desk limits: a narrow window stacks the cards with no resize dividers', () => {
  const original = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 700 })
  try {
    render(<VisualDeskLab lab={{ kind: 'desk', mode: 'limits' }} />)
    expect(document.querySelector('.desk-stack-list')).not.toBeNull()
    expect(screen.queryAllByRole('separator')).toHaveLength(0)
    expect(document.querySelectorAll('.desk-stack-item').length).toBeGreaterThan(0)
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: original })
  }
})

test('desk motion: a new card arrives once, is consumed, and reduced motion lands on the room', async () => {
  const user = userEvent.setup()
  render(<VisualDeskLab lab={{ kind: 'desk', mode: 'motion' }} />)

  expect(document.querySelectorAll('.module-tile')).toHaveLength(2)
  expect(arrivalsOf()).toEqual([])
  await user.click(screen.getByRole('button', { name: 'Add a card' }))
  await waitFor(() => expect(document.querySelectorAll('.module-tile')).toHaveLength(3))
  expect(screen.getByText('Extra card 1')).toBeVisible()
  await waitFor(() => expect(arrivalsOf()).toEqual([]))

  await user.click(screen.getByRole('checkbox', { name: 'Reduce motion' }))
  expect(document.querySelector('.study-room')).toHaveAttribute('data-motion', 'reduced')
})

test('desk keyboard: line focus starts on and Tab moves between whole blocks', async () => {
  const user = userEvent.setup()
  const { container } = render(<VisualDeskLab lab={{ kind: 'desk', mode: 'keyboard' }} />)

  expect(container.querySelector('.study-room')).toHaveAttribute('data-line-focus', 'on')
  await waitFor(() =>
    expect(container.querySelectorAll('.reading p[data-reading-block]').length).toBeGreaterThan(1),
  )
  const blocks = [...container.querySelectorAll<HTMLElement>('.reading p[data-reading-block]')]
  blocks[0]!.focus()
  expect(blocks[0]).toHaveFocus()
  await user.tab()
  expect(blocks[1]).toHaveFocus()
})

test('desk reading: line focus and a text size change hold together', async () => {
  const user = userEvent.setup()
  const { container } = render(<VisualDeskLab lab={{ kind: 'desk', mode: 'reading' }} />)
  const room = container.querySelector('.study-room')!

  await user.click(screen.getByRole('checkbox', { name: 'Line focus' }))
  expect(room).toHaveAttribute('data-line-focus', 'on')
  await user.click(within(screen.getByRole('group', { name: 'Text size' })).getByRole('radio', { name: 'Larger' }))
  expect(room).toHaveAttribute('data-text-size', 'larger')
  expect(room).toHaveAttribute('data-line-focus', 'on')
  await waitFor(() =>
    expect(container.querySelectorAll('.reading p[data-reading-block]').length).toBeGreaterThan(0),
  )
})

test('desk quiet: the active card is marked, and paper stock switches then restores on unmount', async () => {
  const user = userEvent.setup()
  const before = document.documentElement.dataset.theme
  const view = render(<VisualDeskLab lab={{ kind: 'desk', mode: 'quiet' }} />)

  expect(document.querySelectorAll('.module-tile.focused')).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Focus the other card' }))
  expect(document.querySelector('.module-tile.focused')).toHaveAttribute('data-tile-id', 'beat')

  await user.click(screen.getByRole('button', { name: 'Paper' }))
  expect(document.documentElement.dataset.theme).toBe('light')

  view.unmount()
  expect(document.documentElement.dataset.theme).toBe(before)
})
