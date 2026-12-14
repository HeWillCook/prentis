import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { TodayPlan } from '../app'
import { TodayCard } from './TodayCard'

// The Today card as a learner meets it: one lead with focus, one due line, the returns, at
// most one offer, and Ask. Every value is invented.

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

test('the lead holds focus, so Enter starts it', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(<TodayCard plan={plan()} {...act} />)
  const lead = screen.getByRole('button', { name: /First-order linear/ })
  await waitFor(() => expect(lead).toHaveFocus())
  await user.keyboard('{Enter}')
  expect(act.onLead).toHaveBeenCalledTimes(1)
  // Rendering and the lead gesture never contact the teacher: the card has no port to call.
  expect(act.onReviews).not.toHaveBeenCalled()
})

test('a saved draft keeps the composer: the lead does not take focus on open', () => {
  render(<TodayCard plan={plan()} {...actions()} focusLead={false} />)
  expect(screen.getByRole('button', { name: /First-order linear/ })).not.toHaveFocus()
})

test('one due line, a rough estimate in the shared time hook, and Start reviews below the lead', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(<TodayCard plan={plan()} {...act} />)
  const line = container.querySelector('.today-due')!
  expect(line.textContent).toContain('Review · 7 due')
  expect(line.querySelector('[data-time]')!.textContent).toContain('~5 min')
  expect(container.querySelector('.today-reason')!.textContent).toBe('Not checked · midterm in 5 days')
  await user.click(screen.getByRole('button', { name: 'Start reviews' }))
  expect(act.onReviews).toHaveBeenCalledTimes(1)
})

test('when reviews lead, the count and estimate live on the button and no second due line is drawn', () => {
  const { container } = render(
    <TodayCard
      plan={plan({
        lead: { kind: 'reviews', reason: 'Due today.' },
        returns: [],
      })}
      {...actions()}
    />,
  )
  expect(screen.getByRole('button', { name: /Review · 7 due/ })).toBeVisible()
  expect(container.querySelector('.today-due')).toBeNull()
  // Exactly one estimate, so a clock-off room hides one thing, not a duplicate.
  expect(container.querySelectorAll('[data-time]')).toHaveLength(1)
})

test('Tab reaches Start reviews, the returns, the offer and Ask in that order', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(
    <TodayCard
      plan={plan()}
      offer={{ text: 'Watch for: sign flips when moving terms across =', count: 3 }}
      {...act}
    />,
  )
  await waitFor(() => expect(screen.getByRole('button', { name: /First-order linear/ })).toHaveFocus())
  const order: string[] = []
  for (let i = 0; i < 7; i++) {
    await user.tab()
    order.push((document.activeElement as HTMLElement).textContent ?? '')
  }
  expect(order.map((text) => text.replace(/\s+/g, ' ').trim())).toEqual([
    'Start reviews',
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
  const items = container.querySelectorAll('.today-returns li')
  expect(items).toHaveLength(1)
  expect(items[0]!.textContent).toContain('Step 3')
  await user.click(screen.getByRole('button', { name: 'Resume' }))
  expect(act.onResume).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' }))
})

test('the offer is a suggestion with the slips feature’s three answers', async () => {
  const user = userEvent.setup()
  const act = actions()
  const { container } = render(
    <TodayCard
      plan={plan()}
      offer={{ text: 'Watch for: sign flips when moving terms across =', count: 3 }}
      {...act}
    />,
  )
  expect(container.querySelector('.today-offer')!.textContent).toContain('sign flips')
  expect(container.querySelector('.today-offer')!.textContent).toContain('3 times')
  await user.click(screen.getByRole('button', { name: 'Keep' }))
  await user.click(screen.getByRole('button', { name: 'Not now' }))
  await user.click(screen.getByRole('button', { name: "Don't suggest again" }))
  expect(act.onKeepOffer).toHaveBeenCalledTimes(1)
  expect(act.onNotNow).toHaveBeenCalledTimes(1)
  expect(act.onNever).toHaveBeenCalledTimes(1)
})

test('Ask is a button that focuses the composer; the card never sends anything itself', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(<TodayCard plan={plan()} {...act} />)
  await user.click(screen.getByRole('button', { name: /Ask for something new/ }))
  expect(act.onAsk).toHaveBeenCalledTimes(1)
  expect(act.onLead).not.toHaveBeenCalled()
})

test('Esc dismisses the card for this visit', async () => {
  const user = userEvent.setup()
  const act = actions()
  render(<TodayCard plan={plan()} {...act} />)
  await waitFor(() => expect(screen.getByRole('button', { name: /First-order linear/ })).toHaveFocus())
  await user.keyboard('{Escape}')
  expect(act.onDismiss).toHaveBeenCalledTimes(1)
  // Dismissing is not an action: no lead, no reviews, no teacher.
  expect(act.onLead).not.toHaveBeenCalled()
  expect(act.onReviews).not.toHaveBeenCalled()
})

test('a lead with no known estimate shows no time at all', () => {
  const { container } = render(
    <TodayCard
      plan={plan({
        lead: { kind: 'ask', reason: 'Nothing is due and nothing is waiting.' },
        due: undefined,
        returns: [],
      })}
      {...actions()}
    />,
  )
  expect(container.querySelector('[data-time]')).toBeNull()
  expect(screen.getByRole('button', { name: /Ask for something new/ })).toBeVisible()
})

test('every estimate sits inside the room’s clock-off hook', () => {
  const { container } = render(
    <div className="study-room" data-clock="off">
      <TodayCard plan={plan()} {...actions()} />
    </div>,
  )
  const times = [...container.querySelectorAll('[data-time]')]
  expect(times.length).toBeGreaterThan(0)
  for (const time of times) expect(time.textContent).toMatch(/~\d+ min|back \d{4}-\d{2}-\d{2}/)
})
