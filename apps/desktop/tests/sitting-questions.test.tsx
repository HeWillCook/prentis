import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  addModule,
  answer as saveSittingAnswer,
  createActivityModule,
  flag as saveSittingFlag,
  localEntry,
  newSubject,
  startSitting,
  subjectItems,
  toggleSittingClock,
} from '../src/app'
import { bankEntry, beat, type SittingRun, type Subject } from '../src/contracts'
import type { SittingClock } from '../src/ui/SittingQuestions'
import { SittingSurface } from '../src/ui/SittingSurface'

const NOW = Date.UTC(2026, 11, 14, 10)
const DAY = '2026-12-14'

afterEach(() => vi.useRealTimers())

const tool = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Exam practice',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'QUESTION-ONE-STEM',
          answerExpr: 'KEY-ONE-SECRET',
          why: 'WHY-ONE-SECRET',
          hints: ['HINT-ONE-SECRET'],
          walkthrough: {
            title: 'WALK-ONE-SECRET',
            steps: [{ how: 'STEP-ONE-SECRET', why: 'WALK-WHY-SECRET' }],
          },
          variants: [
            {
              prompt: 'QUESTION-TWO-STEM',
              answerExpr: 'KEY-TWO-SECRET',
              why: 'WHY-TWO-SECRET',
            },
          ],
        },
      ],
    },
  ],
})

const sheetEntry = bankEntry.parse({
  id: 'b-sheet',
  kind: 'formula',
  title: 'SHEET-ENTRY-TITLE',
  body: 'SHEET-ENTRY-BODY',
  topic: 'algebra',
  source: { kind: 'learner', label: 'Typed it in' },
  status: 'confirmed',
  by: 'learner',
  createdAt: 1,
  updatedAt: 1,
})

const offSheetEntry = bankEntry.parse({
  ...sheetEntry,
  id: 'b-off-sheet',
  title: 'OFF-SHEET-TITLE',
  body: 'OFF-SHEET-BODY',
})

function fixture({
  timing,
  clockVisible = false,
  sheet = 'One A4 page',
  itemCount = 2,
}: {
  timing?: { mode: 'timed'; minutes: number } | { mode: 'untimed' }
  clockVisible?: boolean
  sheet?: string
  itemCount?: 1 | 2
} = {}) {
  let data = newSubject('calc', 'Calculus')
  data = addModule(
    data,
    createActivityModule('beat-mod', tool, 3, [], 'agent', 'algebra', 0, { role: 'primary' }),
  )
  data = {
    ...data,
    topics: ['algebra'],
    contract: { exam: { date: '2026-12-20', sheet } },
    bank: [sheetEntry, offSheetEntry],
    sheet: { entryIds: ['b-sheet'], updatedAt: 1 },
    threads: [
      {
        ...data.threads[0]!,
        entries: [{ ...localEntry(tool), topicId: 'algebra' }],
        current: 0,
      },
    ],
  }
  const items = subjectItems(data).filter((item) => item.ref.kind === 'checkpoint')
  const chosen = items.slice(0, itemCount)
  const started = startSitting(
    data,
    { now: NOW, day: DAY, id: () => 'sit-questions' },
    {
      itemIds: chosen.map((item) => item.id),
      ...(timing ? { timing } : {}),
    },
  )
  expect(started.reason).toBeUndefined()
  const subject: Subject = {
    ...started.data,
    sitting: { ...started.data.sitting!, clockVisible },
  }
  return { data: subject, sitting: subject.sitting!, items: chosen }
}

function props(data: Subject, sitting: Subject['sitting']) {
  return {
    data,
    sitting: sitting!,
    answer: vi.fn(),
    flag: vi.fn(),
    toggleClock: vi.fn(),
    onSubmit: vi.fn(),
    onAbandon: vi.fn(),
  }
}

function StatefulSitting({
  data: initialData,
  sitting: initialSitting,
  now,
  answer: onAnswer,
  flag: onFlag,
  toggleClock: onToggleClock,
}: {
  data: Subject
  sitting: SittingRun
  now?: SittingClock
  answer?: (itemId: string, input: string) => void
  flag?: (itemId: string, flagged?: boolean) => void
  toggleClock?: () => void
}) {
  const [data, setData] = useState<Subject>(() => ({ ...initialData, sitting: initialSitting }))
  const [notice, setNotice] = useState('')
  const at = () => (typeof now === 'function' ? now() : now ?? Date.now())
  const apply = (result: ReturnType<typeof saveSittingAnswer>) => {
    if (result.reason) {
      setNotice(result.reason)
      return
    }
    setNotice('')
    setData(result.data)
  }
  return (
    <>
      <p role="status">{notice}</p>
      <SittingSurface
        data={data}
        sitting={data.sitting!}
        answer={(itemId, input) => {
          onAnswer?.(itemId, input)
          apply(saveSittingAnswer(data, itemId, input, at()))
        }}
        flag={(itemId, flagged = true) => {
          onFlag?.(itemId, flagged)
          apply(saveSittingFlag(data, itemId, flagged, at()))
        }}
        toggleClock={() => {
          onToggleClock?.()
          apply(toggleSittingClock(data))
        }}
        onSubmit={() => {}}
        onAbandon={() => {}}
        now={now}
      />
    </>
  )
}

test('the default sitting surface renders answerable, flaggable questions without spoilers', async () => {
  const user = userEvent.setup()
  const { data, sitting, items } = fixture()
  const handlers = props(data, sitting)
  render(
    <StatefulSitting
      data={data}
      sitting={sitting!}
      answer={handlers.answer}
      flag={handlers.flag}
      toggleClock={handlers.toggleClock}
    />,
  )

  const slot = screen.getByRole('region', { name: 'Questions' })
  expect(within(slot).queryByText('Questions will appear here.')).not.toBeInTheDocument()
  expect(within(slot).getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible()
  expect(within(slot).getByText('QUESTION-ONE-STEM')).toBeVisible()
  expect(within(slot).queryByText('QUESTION-TWO-STEM')).not.toBeInTheDocument()

  for (const spoiler of [
    'KEY-ONE-SECRET',
    'WHY-ONE-SECRET',
    'HINT-ONE-SECRET',
    'WALK-ONE-SECRET',
    'STEP-ONE-SECRET',
    'WALK-WHY-SECRET',
    'KEY-TWO-SECRET',
    'WHY-TWO-SECRET',
    'SHEET-ENTRY-BODY',
    'OFF-SHEET-BODY',
  ]) {
    expect(screen.queryByText(spoiler)).not.toBeInTheDocument()
  }

  const answer = screen.getByLabelText('Answer question 1')
  await user.type(answer, 'KEY-ONE-SECRET')
  expect(handlers.answer).toHaveBeenLastCalledWith(items[0]!.id, 'KEY-ONE-SECRET')
  expect(answer).toHaveValue('KEY-ONE-SECRET')

  const flag = screen.getByRole('checkbox', { name: 'Flag question 1' })
  expect(flag).not.toBeChecked()
  await user.click(flag)
  expect(handlers.flag).toHaveBeenLastCalledWith(items[0]!.id, true)
  expect(screen.getByRole('checkbox', { name: 'Flag question 1' })).toBeChecked()
})

test('controlled answers and flags follow authoritative saved data', () => {
  const { data, sitting, items } = fixture({ itemCount: 1 })
  const handlers = props(data, sitting)
  const view = render(<SittingSurface {...handlers} />)
  expect(screen.getByLabelText('Answer question 1')).toHaveValue('')
  expect(screen.getByRole('checkbox', { name: 'Flag question 1' })).not.toBeChecked()

  const answered = {
    ...sitting!,
    answers: { [items[0]!.id]: { input: 'SAVED-ANSWER', at: NOW } },
  }
  view.rerender(<SittingSurface {...handlers} sitting={answered} />)
  expect(screen.getByLabelText('Answer question 1')).toHaveValue('SAVED-ANSWER')

  const flagged = { ...answered, flags: [items[0]!.id] }
  view.rerender(<SittingSurface {...handlers} sitting={flagged} />)
  expect(screen.getByRole('checkbox', { name: 'Flag question 1' })).toBeChecked()
  expect(screen.getByRole('button', { name: 'Question 1' })).toHaveAttribute('data-flagged', 'true')

  const cleared = { ...sitting!, answers: {}, flags: [] }
  view.rerender(<SittingSurface {...handlers} sitting={cleared} />)
  expect(screen.getByLabelText('Answer question 1')).toHaveValue('')
  expect(screen.getByRole('checkbox', { name: 'Flag question 1' })).not.toBeChecked()
  expect(screen.getByRole('button', { name: 'Question 1' })).not.toHaveAttribute('data-flagged')
})

test('questions are reachable by numbered navigation and Previous/Next buttons', async () => {
  const user = userEvent.setup()
  const { data, sitting, items } = fixture()
  render(<SittingSurface {...props(data, sitting)} />)

  const nav = screen.getByRole('navigation', { name: 'Question navigation' })
  const previous = within(nav).getByRole('button', { name: 'Previous question' })
  const next = within(nav).getByRole('button', { name: 'Next question' })
  const first = within(nav).getByRole('button', { name: 'Question 1' })
  const second = within(nav).getByRole('button', { name: 'Question 2' })
  expect(previous).toBeDisabled()
  expect(first).toHaveAttribute('aria-current', 'step')
  expect(second).not.toHaveAttribute('aria-current')

  await user.click(next)
  expect(screen.getByRole('heading', { name: 'Question 2 of 2' })).toBeVisible()
  expect(screen.getByText('QUESTION-TWO-STEM')).toBeVisible()
  expect(screen.getByLabelText('Answer question 2')).toBeVisible()
  expect(within(nav).getByRole('button', { name: 'Question 2' })).toHaveAttribute('aria-current', 'step')
  expect(within(nav).getByRole('button', { name: 'Next question' })).toBeDisabled()
  expect(within(nav).getByRole('button', { name: 'Previous question' })).toBeEnabled()

  await user.click(within(nav).getByRole('button', { name: 'Question 1' }))
  expect(screen.getByRole('heading', { name: 'Question 1 of 2' })).toBeVisible()
  expect(items[0]!.id).not.toBe(items[1]!.id)
})

test('the saved exam sheet opens only on request and never shows off-sheet entries', async () => {
  const user = userEvent.setup()
  const { data, sitting } = fixture()
  render(<SittingSurface {...props(data, sitting)} />)

  expect(screen.queryByText('SHEET-ENTRY-TITLE')).not.toBeInTheDocument()
  expect(screen.queryByText('SHEET-ENTRY-BODY')).not.toBeInTheDocument()
  expect(screen.queryByText('OFF-SHEET-TITLE')).not.toBeInTheDocument()
  expect(screen.queryByText('OFF-SHEET-BODY')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Show exam sheet' }))
  const sheet = screen.getByRole('region', { name: 'Exam sheet' })
  expect(within(sheet).getByText('SHEET-ENTRY-TITLE')).toBeVisible()
  expect(within(sheet).getByText('SHEET-ENTRY-BODY')).toBeVisible()
  expect(within(sheet).queryByText('OFF-SHEET-TITLE')).not.toBeInTheDocument()
  expect(within(sheet).queryByText('OFF-SHEET-BODY')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Hide exam sheet' }))
  expect(screen.queryByRole('region', { name: 'Exam sheet' })).not.toBeInTheDocument()
})

test('a closed-book class hides the saved sheet entirely', () => {
  const { data, sitting } = fixture({ sheet: 'Closed-book exam, no sheets' })
  render(<SittingSurface {...props(data, sitting)} />)
  expect(screen.queryByRole('button', { name: /exam sheet/i })).not.toBeInTheDocument()
  expect(screen.queryByText('SHEET-ENTRY-BODY')).not.toBeInTheDocument()
})

test('the clock starts hidden behind a clear Show clock button and ticks once shown', () => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  const { data, sitting } = fixture({ itemCount: 1 })
  const handlers = props(data, sitting)
  const view = render(<SittingSurface {...handlers} />)

  expect(screen.getByRole('button', { name: 'Show clock' })).toBeVisible()
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  expect(screen.queryByText(/elapsed/i)).not.toBeInTheDocument()
  expect(screen.queryByText(/remaining/i)).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Show clock' }))
  expect(handlers.toggleClock).toHaveBeenCalledTimes(1)

  const shown = { ...sitting, clockVisible: true }
  view.rerender(<SittingSurface {...handlers} sitting={shown} />)
  expect(screen.getByRole('button', { name: 'Hide clock' })).toBeVisible()
  expect(screen.getByRole('timer')).toBeVisible()
  expect(screen.getByText('Elapsed 0:00')).toBeVisible()

  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByText('Elapsed 0:01')).toBeVisible()
})

test('a synthetic clock function drives the timer without relying on the wall clock', () => {
  vi.useFakeTimers()
  let at = NOW
  const { data, sitting } = fixture({ itemCount: 1 })
  render(
    <SittingSurface
      {...props(data, sitting)}
      sitting={{ ...sitting, clockVisible: true }}
      now={() => at}
    />,
  )
  expect(screen.getByText('Elapsed 0:00')).toBeVisible()
  at += 5000
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByText('Elapsed 0:05')).toBeVisible()
})

test('a timed clock counts down live, then stops answers and flags with a time-up notice', () => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  const { data, sitting } = fixture({ timing: { mode: 'timed', minutes: 1 }, clockVisible: true, itemCount: 1 })
  render(<SittingSurface {...props(data, sitting)} />)

  expect(screen.getByText('Time remaining 1:00')).toBeVisible()
  expect(screen.getByText('Elapsed 0:00')).toBeVisible()

  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByText('Time remaining 0:59')).toBeVisible()
  expect(screen.getByText('Elapsed 0:01')).toBeVisible()

  act(() => vi.advanceTimersByTime(59_000))
  expect(screen.getByRole('alert')).toHaveTextContent('Time is up. Submit your sitting.')
  expect(screen.getByText('Time remaining 0:00')).toBeVisible()
  expect(screen.getByLabelText('Answer question 1')).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Flag question 1' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
})

test('a hidden timed sitting still handles time-up without showing the clock', () => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  const { data, sitting } = fixture({ timing: { mode: 'timed', minutes: 1 }, itemCount: 1 })
  render(<SittingSurface {...props(data, sitting)} />)

  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  act(() => vi.advanceTimersByTime(60_000))
  expect(screen.getByRole('alert')).toHaveTextContent('Time is up. Submit your sitting.')
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Answer question 1')).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Flag question 1' })).toBeDisabled()
})

test('a hidden time-up refusal never displays a refused answer', () => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  const { data, sitting } = fixture({ timing: { mode: 'timed', minutes: 1 }, itemCount: 1 })
  render(<StatefulSitting data={data} sitting={sitting!} />)

  const answer = screen.getByLabelText('Answer question 1')
  fireEvent.change(answer, { target: { value: 'SAVED-BEFORE-EXPIRY' } })
  expect(answer).toHaveValue('SAVED-BEFORE-EXPIRY')

  // Move past the deadline without running the hidden expiry timeout, so the stale render
  // still offers enabled controls while the saved model refuses the late edit.
  vi.setSystemTime(NOW + 60_001)
  fireEvent.change(answer, { target: { value: 'REFUSED-AFTER-EXPIRY' } })
  expect(answer).toHaveValue('SAVED-BEFORE-EXPIRY')
  expect(screen.getByRole('status')).toHaveTextContent('Time is up. Submit your sitting.')
})

test('a hidden time-up refusal never displays a refused flag', () => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  const { data, sitting } = fixture({ timing: { mode: 'timed', minutes: 1 }, itemCount: 1 })
  render(<StatefulSitting data={data} sitting={sitting!} />)

  const flag = screen.getByRole('checkbox', { name: 'Flag question 1' })
  expect(flag).not.toBeChecked()
  vi.setSystemTime(NOW + 60_001)
  fireEvent.click(flag)
  expect(flag).not.toBeChecked()
  expect(screen.getByRole('status')).toHaveTextContent('Time is up. Submit your sitting.')
})

test('an expiry timeout that fires early re-arms until the true deadline', () => {
  vi.useFakeTimers()
  let at = NOW
  const { data, sitting } = fixture({ timing: { mode: 'timed', minutes: 1 }, itemCount: 1 })
  render(<SittingSurface {...props(data, sitting)} now={() => at} />)

  at = NOW + 20_000
  act(() => vi.advanceTimersByTime(60_000))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Answer question 1')).toBeEnabled()

  at = NOW + 40_000
  act(() => vi.advanceTimersByTime(40_000))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Answer question 1')).toBeEnabled()

  at = NOW + 60_000
  act(() => vi.advanceTimersByTime(20_000))
  expect(screen.getByRole('alert')).toHaveTextContent('Time is up. Submit your sitting.')
  expect(screen.getByLabelText('Answer question 1')).toBeDisabled()
  expect(screen.getByRole('checkbox', { name: 'Flag question 1' })).toBeDisabled()
})
