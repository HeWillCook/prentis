import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { TodayPlan } from '../app'
import { TodayCard } from './TodayCard'

// The Today card as a learner meets it: one obvious primary action with focus, one plain
// why-now line, and everything else behind Other options. Every value is invented.

const due = { dueToday: 7, backlog: 7, estimateMinutes: 5 }

function plan(over: Partial<TodayPlan> = {}): TodayPlan {
  return {
    lead: {
      kind: 'step',
      stepId: 'first-order',
      title: 'First-order linear',
      task: 'Solve a first-order linear equation',
      reason: 'Not checked · midterm in 5 days',
      minutes: 12,
    },
    due,
    returns: [
      { id: 'p1', stepId: 'logistic', title: 'Logistic growth', reason: 'Stuck on the growth constant.', returnBy: '2026-12-12', minutes: 15 },
      { id: 'p2', title: 'Step 3', reason: 'Ran out of time.', returnBy: '2026-12-13' },
    ],
    ...over,
  }
}

const actions = () => ({
  focusLead: true,
  onLead: vi.fn(),
  onReviews: vi.fn(),
  onResume: vi.fn(),
  onKeepOffer: vi.fn(),
  onNotNow: vi.fn(),
  onNever: vi.fn(),
  onAsk: vi.fn(),
  onDismiss: vi.fn(),
})

test('the lead holds focus, so Enter starts it, and it is the only primary action', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(<TodayCard plan={plan()} {...act} />)
  const lead = screen.getByRole('button', { name: /Start: First-order linear/ })
  expect(lead.textContent).toContain('~12 min')
  await waitFor(() => expect(lead).toHaveFocus())
  expect(container.querySelectorAll('button.primary')).toHaveLength(1)
  expect(container.querySelector('.today-reason')!.textContent).toBe('Not checked · midterm in 5 days')
  await user.keyboard('{Enter}')
  expect(act.onLead).toHaveBeenCalledTimes(1)
  // Rendering and the lead gesture never contact the teacher: the card has no port to call.
  expect(act.onReviews).not.toHaveBeenCalled()
})

test('a saved draft keeps the composer: the lead does not take focus on open', () => {
  render(<TodayCard plan={plan()} {...actions()} focusLead={false} />)
  expect(screen.getByRole('button', { name: /Start: First-order linear/ })).not.toHaveFocus()
})

test('a focused button keeps focus when Today mounts', () => {
  render(<button type="button">Other control</button>)
  const other = screen.getByRole('button', { name: 'Other control' })
  other.focus()
  render(<TodayCard plan={plan()} {...actions()} />)
  expect(other).toHaveFocus()
  expect(screen.getByRole('button', { name: /Start: First-order linear/ })).not.toHaveFocus()
})

test('turning forceLeadFocus on after mount takes focus for the lead', async () => {
  const { rerender } = render(
    <>
      <input aria-label="Draft" autoFocus />
      <TodayCard plan={plan()} {...actions()} forceLeadFocus={false} />
    </>,
  )
  expect(screen.getByLabelText('Draft')).toHaveFocus()
  rerender(
    <>
      <input aria-label="Draft" autoFocus />
      <TodayCard plan={plan()} {...actions()} forceLeadFocus />
    </>,
  )
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /Start: First-order linear/ })).toHaveFocus(),
  )
})

test('an auto-opened card leaves focus in a field the learner already chose; /today can take it back', async () => {
  const first = render(
    <>
      <input aria-label="Draft" autoFocus />
      <TodayCard plan={plan()} {...actions()} />
    </>,
  )
  expect(screen.getByLabelText('Draft')).toHaveFocus()
  first.unmount()
  render(
    <>
      <input aria-label="Draft" autoFocus />
      <TodayCard plan={plan()} {...actions()} forceLeadFocus />
    </>,
  )
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /Start: First-order linear/ })).toHaveFocus(),
  )
})

test('other options are a closed disclosure by default, holding reviews, returns, offer and Ask', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(
    <TodayCard
      plan={plan()}
      offer={{ text: 'Watch for: sign flips when moving terms across =', count: 3 }}
      {...act}
    />,
  )
  const more = container.querySelector('details.today-more')!
  expect(more.hasAttribute('open')).toBe(false)
  expect(screen.getByText('Other options')).toBeVisible()

  await user.click(screen.getByText('Other options'))
  expect(more.hasAttribute('open')).toBe(true)
  const review = screen.getByRole('button', { name: /Review 7 items/ })
  expect(review.textContent).toContain('~5 min')
  expect(screen.getAllByRole('button', { name: 'Resume' })).toHaveLength(2)
  expect(screen.getByRole('button', { name: /Ask for something new/ })).toBeVisible()
  await user.click(review)
  expect(act.onReviews).toHaveBeenCalledTimes(1)
  expect(act.onLead).not.toHaveBeenCalled()
})

test('Enter on the Other options summary toggles the disclosure and never starts the lead', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(<TodayCard plan={plan()} {...act} />)
  const more = container.querySelector('details.today-more')!
  const summary = screen.getByText('Other options')
  await waitFor(() => expect(screen.getByRole('button', { name: /Start: First-order linear/ })).toHaveFocus())
  await user.tab()
  expect(document.activeElement).toBe(summary)
  await user.keyboard('{Enter}')
  expect(more.hasAttribute('open')).toBe(true)
  expect(act.onLead).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  expect(more.hasAttribute('open')).toBe(false)
  expect(act.onLead).not.toHaveBeenCalled()
})

test('when reviews lead, the count and estimate live on the primary button and nothing duplicates them', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(
    <TodayCard
      plan={plan({
        lead: { kind: 'reviews', reason: 'Due today. Review them while they’re still fresh.' },
        returns: [],
        due: { dueToday: 4, backlog: 4, estimateMinutes: 3 },
      })}
      {...act}
    />,
  )
  const lead = screen.getByRole('button', { name: /Review 4 items/ })
  expect(lead.textContent).toContain('~3 min')
  expect(lead).toBeVisible()
  expect(container.querySelector('.today-reason')!.textContent).toBe('Due today. Review them while they’re still fresh.')
  expect(container.querySelectorAll('button.primary')).toHaveLength(1)
  await user.click(screen.getByText('Other options'))
  expect(container.querySelector('.today-due')).toBeNull()
  expect(container.querySelectorAll('[data-time]')).toHaveLength(1)
  expect(screen.queryByRole('button', { name: /Review 4 items/ })).toBe(lead)
})

test('a due review behind Other options is the first option, and mentions what waits later', async () => {
  const user = userEvent.setup()
  const { container } = render(
    <TodayCard
      plan={plan({
        lead: {
          kind: 'continue',
          title: 'Prediction intervals',
          task: 'Predict an interval',
          reason: 'You were part-way through this Beat.',
          minutes: 10,
          moduleId: 'mod-1',
        },
        due: { dueToday: 4, backlog: 9, estimateMinutes: 3 },
        returns: [],
      })}
      {...actions()}
    />,
  )
  const lead = screen.getByRole('button', { name: /Continue: Prediction intervals/ })
  expect(lead.textContent).toContain('~10 min')
  expect(lead).toBeVisible()
  await user.click(screen.getByText('Other options'))
  const body = container.querySelector('.today-more-body')!
  const buttons = [...body.querySelectorAll('button')].map((button) => button.textContent?.replace(/\s+/g, ' ').trim())
  expect(buttons[0]).toContain('Review 4 items')
  expect(body.textContent).toContain('5 more waiting')
  await user.click(screen.getByRole('button', { name: /Review 4 items/ }))
})

test('a reviews lead with a backlog says how much waits after today', async () => {
  const user = userEvent.setup()
  const { container } = render(
    <TodayCard
      plan={plan({
        lead: { kind: 'reviews', reason: 'Due today.' },
        due: { dueToday: 12, backlog: 30, estimateMinutes: 8 },
        returns: [],
      })}
      {...actions()}
    />,
  )
  await user.click(screen.getByText('Other options'))
  expect(container.querySelector('.today-more-body')!.textContent).toContain('18 more waiting')
})

test('Tab reaches Other options, and once open the due review, returns, offer and Ask in order', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(
    <TodayCard
      plan={plan()}
      offer={{ text: 'Watch for: sign flips when moving terms across =', count: 3 }}
      {...act}
    />,
  )
  await waitFor(() => expect(screen.getByRole('button', { name: /Start: First-order linear/ })).toHaveFocus())
  await user.tab()
  expect(document.activeElement).toBe(screen.getByText('Other options'))
  await user.keyboard('{Enter}')
  const order: string[] = []
  for (let i = 0; i < 7; i++) {
    await user.tab()
    order.push((document.activeElement as HTMLElement).textContent ?? '')
  }
  expect(order.map((text) => text.replace(/\s+/g, ' ').trim())).toEqual([
    'Review 7 items · ~5 min',
    'Resume',
    'Resume',
    'Keep',
    'Not now',
    "Don't suggest again",
    'Ask for something new',
  ])
})

test('a return whose day has passed offers Resume; the lead’s own park is not listed twice', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(
    <TodayCard
      plan={plan({
        lead: {
          kind: 'resume',
          parkId: 'p1',
          stepId: 'logistic',
          title: 'Logistic growth',
          reason: 'Its return day has passed.',
          returnBy: '2026-12-12',
          minutes: 15,
        },
      })}
      {...act}
    />,
  )
  await user.click(screen.getByText('Other options'))
  const items = container.querySelectorAll('.today-returns li')
  expect(items).toHaveLength(1)
  expect(items[0]!.textContent).toContain('Step 3')
  await user.click(screen.getByRole('button', { name: 'Resume' }))
  expect(act.onResume).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' }))
})

test('a stale Beat return offers Resume with its module and says when it was left, not a past back date', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(
    <TodayCard
      plan={plan({
        returns: [
          {
            id: 'beat:act-1',
            moduleId: 'act-1',
            stepId: 'logistic',
            title: 'Logistic growth',
            reason: 'You were part-way through this Beat.',
            leftDay: '2026-12-10',
            minutes: 15,
          },
        ],
      })}
      {...act}
    />,
  )
  await user.click(screen.getByText('Other options'))
  const row = document.querySelector('.today-returns li')!
  expect(row.textContent).toContain('left 2026-12-10')
  expect(row.textContent).not.toContain('back 2026-12-10')
  await user.click(screen.getByRole('button', { name: 'Resume' }))
  expect(act.onResume).toHaveBeenCalledWith(expect.objectContaining({ id: 'beat:act-1', moduleId: 'act-1' }))
})

test('three returned parks and a stale Beat are all reachable from Other options', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(
    <TodayCard
      plan={plan({
        returns: [
          { id: 'p1', stepId: 'logistic', title: 'Logistic growth', reason: 'Stuck.', returnBy: '2026-12-12' },
          { id: 'p2', title: 'Step 3', reason: 'Ran out.', returnBy: '2026-12-13' },
          { id: 'p3', title: 'Step 4', reason: 'Later.', returnBy: '2026-12-13' },
          {
            id: 'beat:act-1',
            moduleId: 'act-1',
            title: 'Prediction intervals',
            reason: 'You were part-way through this Beat.',
            leftDay: '2026-12-10',
          },
        ],
      })}
      {...act}
    />,
  )
  await user.click(screen.getByText('Other options'))
  expect(document.querySelectorAll('.today-returns li')).toHaveLength(4)
  expect(screen.getAllByRole('button', { name: 'Resume' })).toHaveLength(4)
})

test('the offer is a suggestion inside Other options with the slips feature’s three answers', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(
    <TodayCard
      plan={plan()}
      offer={{ text: 'Watch for: sign flips when moving terms across =', count: 3 }}
      {...act}
    />,
  )
  await user.click(screen.getByText('Other options'))
  expect(container.querySelector('.today-offer')!.textContent).toContain('sign flips')
  expect(container.querySelector('.today-offer')!.textContent).toContain('3 times')
  await user.click(screen.getByRole('button', { name: 'Keep' }))
  await user.click(screen.getByRole('button', { name: 'Not now' }))
  await user.click(screen.getByRole('button', { name: "Don't suggest again" }))
  expect(act.onKeepOffer).toHaveBeenCalledTimes(1)
  expect(act.onNotNow).toHaveBeenCalledTimes(1)
  expect(act.onNever).toHaveBeenCalledTimes(1)
})

test('Ask in Other options focuses the composer; the card never sends anything itself', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(<TodayCard plan={plan()} {...act} />)
  await user.click(screen.getByText('Other options'))
  await user.click(screen.getByRole('button', { name: /Ask for something new/ }))
  expect(act.onAsk).toHaveBeenCalledTimes(1)
  expect(act.onLead).not.toHaveBeenCalled()
})

test('Esc dismisses the card for this visit', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(<TodayCard plan={plan()} {...act} />)
  await waitFor(() => expect(screen.getByRole('button', { name: /Start: First-order linear/ })).toHaveFocus())
  await user.keyboard('{Escape}')
  expect(act.onDismiss).toHaveBeenCalledTimes(1)
  // Dismissing is not an action: no lead, no reviews, no teacher.
  expect(act.onLead).not.toHaveBeenCalled()
  expect(act.onReviews).not.toHaveBeenCalled()
})

test('Close is a plain button on the card, not a dialog dismissal', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(<TodayCard plan={plan()} {...act} />)
  await user.click(screen.getByRole('button', { name: 'Close Today' }))
  expect(act.onDismiss).toHaveBeenCalledTimes(1)
  expect(act.onLead).not.toHaveBeenCalled()
})

test('a lead with no known estimate shows no time at all, and Ask is the lead itself', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(
    <TodayCard
      plan={plan({
        lead: { kind: 'ask', reason: 'Nothing is due and nothing is waiting.' },
        due: undefined,
        returns: [],
      })}
      {...act}
    />,
  )
  expect(container.querySelector('[data-time]')).toBeNull()
  expect(container.querySelector('.today-more')).toBeNull()
  const ask = screen.getByRole('button', { name: /Ask for something new/ })
  expect(ask).toBeVisible()
  await waitFor(() => expect(ask).toHaveFocus())
  await user.keyboard('{Enter}')
  expect(act.onLead).toHaveBeenCalledTimes(1)
  expect(act.onAsk).not.toHaveBeenCalled()
})

test('every estimate sits inside the room’s clock-off hook', async () => {
  const user = userEvent.setup()
  const { container } = render(
    <div className="study-room" data-clock="off">
      <TodayCard plan={plan()} {...actions()} />
    </div>,
  )
  await user.click(screen.getByText('Other options'))
  const times = [...container.querySelectorAll('[data-time]')]
  expect(times.length).toBeGreaterThan(1)
  for (const time of times) expect(time.textContent).toMatch(/~\d+ min|back \d{4}-\d{2}-\d{2}/)
})


test('the Today bar shows one line of lead, why-now, Other options and Close without taking focus', async () => {
  const user = userEvent.setup()
  const act = { ...actions(), focusLead: false, forceLeadFocus: false }
  const served = vi.fn()
  const { rerender } = render(<TodayCard variant="bar" plan={plan()} {...act} focusRequest={0} onFocusServed={served} />)
  const lead = screen.getByRole('button', { name: /Start: First-order linear/ })
  expect(lead.textContent).toContain('~12 min')
  expect(lead).not.toHaveFocus()
  expect(document.querySelector('.today-bar-reason')!.textContent).toBe('Not checked · midterm in 5 days')
  expect(screen.getByRole('button', { name: /Other options/ })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Close Today' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: /Other options/ }))
  expect(screen.getByRole('button', { name: /Review 7 items/ })).toBeVisible()
  expect(screen.getAllByRole('button', { name: 'Resume' })).toHaveLength(2)
  expect(screen.getByRole('button', { name: /Ask for something new/ })).toBeVisible()

  // A /today request focuses the bar lead, and confirms so the room clears its pending flag.
  rerender(<TodayCard variant="bar" plan={plan()} {...act} focusRequest={1} onFocusServed={served} />)
  await waitFor(() => expect(lead).toHaveFocus())
  expect(served).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Close Today' }))
  expect(act.onDismiss).toHaveBeenCalledTimes(1)
})

test('the Today bar shows a failed load with Retry and Close', async () => {
  const user = userEvent.setup()
  const act = actions()
  const retry = vi.fn()
  render(<TodayCard variant="bar" failed retry={retry} {...act} />)
  expect(screen.getByText("Today couldn't load.")).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Close Today' }))
  expect(act.onDismiss).toHaveBeenCalledTimes(1)
})
