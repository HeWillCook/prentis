import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { useState } from 'react'
import {
  addDays,
  beatTaskKey,
  changeMain,
  deferReview,
  dueReview,
  evidenceTaskId,
  localEntry,
  newSubject,
  recordReviewResult,
  type ReviewAttempt,
} from '../src/app'
import { beat, blankWork, subject, type Beat, type BeatWork, type EvidenceRecord, type Subject } from '../src/contracts'
import { Overview } from '../src/ui/Overview'
import { PracticeCard, type PracticeActions } from '../src/ui/PracticeCard'
import { localDay } from '../src/ui/clock'

// The Practice card serves the same local queue Progress counts, so every fixture here is
// invented and every day is the learner's own calendar day.

const dayMs = 86_400_000
const today = '2026-12-21'
const now = Date.UTC(2026, 11, 21, 12)
const dayAt = (daysAgo: number) => new Date(now - daysAgo * dayMs).toISOString().slice(0, 10)
// The learner's local day for a stored time. These fixtures are written in UTC, so this is
// the identity the clock wrote; the local-day rule itself is covered in learning/review.test.ts.
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10)
const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

const tool: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Linear models',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Find the residual for x = 2.',
          answerExpr: '1',
          why: 'The line gives 3, so 4 - 3 = 1.',
          variants: [
            { prompt: 'Find the residual for x = 3.', answerExpr: '2', why: 'The line gives 4, so 6 - 4 = 2.' },
            { prompt: 'Find the residual for x = 4.', answerExpr: '3', why: 'The line gives 5, so 8 - 5 = 3.' },
          ],
        },
      ],
    },
  ],
})

const second: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Linear models',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [{ kind: 'checkpoint', id: 'cp2', prompt: 'Find the slope.', answerExpr: '4', why: 'Rise over run.' }],
    },
  ],
})

const baseTask = evidenceTaskId(beatTaskKey(tool, 0, 0, 'Find the residual for x = 2.'))
const firstVariantTask = evidenceTaskId(beatTaskKey(tool, 0, 0, 'Find the residual for x = 3.'))
const secondVariantTask = evidenceTaskId(beatTaskKey(tool, 0, 0, 'Find the residual for x = 4.'))
const slopeTask = evidenceTaskId(beatTaskKey(second, 0, 0, 'Find the slope.'))

let nextId = 0
function record(patch: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'e' + nextId++,
    thread: 'first',
    at: now - 8 * dayMs,
    day: dayAt(8),
    topicId: 'original-0',
    board: 1,
    step: 0,
    task: baseTask,
    result: 'match',
    keyed: true,
    help: none,
    ...patch,
  }
}

function withTool(board: Beat, work: BeatWork = { stage: 0 }, records: EvidenceRecord[] = [record()]): Subject {
  const data = changeMain({ ...newSubject('a', 'Stats'), topics: ['Linear models'] }, {
    entries: [localEntry(), { ...localEntry(board), topicId: 'original-0', work: { ...blankWork, beat: work } }],
    current: 1,
  })
  return { ...data, evidence: records }
}

function withBeat(work: BeatWork = { stage: 0 }, records: EvidenceRecord[] = [record()]): Subject {
  return withTool(tool, work, records)
}

// A key the checker can name a mistake on: the answer is the right structure with the sign
// flipped, which is a named slip rather than a plain miss.
const sign: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Differentiate',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [{ kind: 'checkpoint', id: 's1', prompt: 'Differentiate x^2.', answerExpr: '2*x', why: 'Power rule.' }],
    },
  ],
})
const signTask = evidenceTaskId(beatTaskKey(sign, 0, 0, 'Differentiate x^2.'))

const entry = {
  id: 'b1',
  kind: 'formula' as const,
  title: 'MSE',
  body: 'MSE = SSE / (n - p)',
  source: { kind: 'learner' as const, label: 'My notes' },
  status: 'confirmed' as const,
  by: 'learner' as const,
  createdAt: now - 10 * dayMs,
  updatedAt: now - 10 * dayMs,
}

function clock() {
  return { now, day: today, id: () => 'r' + nextId++ }
}

// A small host that applies each attempt exactly as the room does: through app/review, into
// the subject, with the same days the card was given.
function open(initial: Subject, props: { lookup?: PracticeActions['lookup'] } = {}) {
  const recorded: ReviewAttempt[] = []
  const deferred: string[] = []
  const closed = vi.fn()
  let live = initial
  function View({ lookup }: { lookup?: PracticeActions['lookup'] }) {
    const [data, setData] = useState(initial)
    return (
      <PracticeCard
        data={data}
        now={now}
        day={today}
        dayOf={dayOf}
        record={(item, attempt) => {
          recorded.push(attempt)
          const result = recordReviewResult(live, item, attempt, clock())
          if (result.reason) return { reason: result.reason }
          live = result.data
          setData(live)
          return attempt.kind === 'checkpoint' && !!result.data.evidence?.at(-1)?.retention
            ? { retention: true }
            : {}
        }}
        defer={(item) => {
          deferred.push(item.id)
          const result = deferReview(live, item.id, addDays(today, 1), clock())
          if (result.reason) return { reason: result.reason }
          live = result.data
          setData(live)
          return {}
        }}
        close={closed}
        lookup={lookup}
        closeLookup={vi.fn()}
      />
    )
  }
  const view = render(<View lookup={props.lookup} />)
  const rerender = (lookup?: PracticeActions['lookup']) => view.rerender(<View lookup={lookup} />)
  return { recorded, deferred, closed, live: () => live, rerender }
}

test('a fresh item serves its variant, records evidence, and notes retention quietly', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  expect(screen.getByText('Item 1 of 1')).toBeVisible()
  expect(screen.getByText(/Find the residual for x = 3/)).toBeVisible()
  expect(screen.queryByText(/Recall/)).not.toBeInTheDocument()

  await user.type(screen.getByLabelText('Final answer'), '2{Enter}')
  expect(await screen.findByText('Matches the key.')).toBeVisible()
  // The last success was eight days ago, so this clean fresh match is retention; the note is
  // a quiet line, not a celebration.
  expect(screen.getByText('Independent again after 7 days')).toBeVisible()
  const written = calls.live().evidence!.at(-1)!
  expect(written).toMatchObject({ task: firstVariantTask, result: 'match', retention: true })
  expect(calls.recorded).toEqual([{ kind: 'checkpoint', result: 'match', keyed: true, help: { ...none } }])
})

test('retention is only claimed when it was earned: a success three days ago is ordinary evidence', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat({ stage: 0 }, [record({ at: now - 3 * dayMs, day: dayAt(3) })]))
  await user.type(screen.getByLabelText('Final answer'), '2{Enter}')
  await screen.findByText('Matches the key.')
  expect(screen.queryByText('Independent again after 7 days')).not.toBeInTheDocument()
  const written = calls.live().evidence!.at(-1)!
  expect(written.result).toBe('match')
  expect(written.retention).toBeUndefined()
})

test('a recall item says it has been seen and can never write retention', async () => {
  const user = userEvent.setup()
  const data = withBeat({ stage: 0 }, [
    record({ at: now - 9 * dayMs, day: dayAt(9) }),
    record({ id: 'v1', task: firstVariantTask }),
    record({ id: 'v2', task: secondVariantTask }),
  ])
  const calls = open(data)
  expect(screen.getByText(/Recall · you’ve seen this one/)).toBeVisible()
  expect(screen.getByText(/Find the residual for x = 2/)).toBeVisible()

  await user.type(screen.getByLabelText('Final answer'), '1{Enter}')
  await screen.findByText('Matches the key.')
  expect(screen.queryByText('Independent again after 7 days')).not.toBeInTheDocument()
  const written = calls.live().evidence!.at(-1)!
  expect(written.task).toBe(baseTask)
  expect(written.retention).toBeUndefined()
})

test('a bank item is checked by the drill and moves its rung', async () => {
  const user = userEvent.setup()
  const data: Subject = { ...withBeat({ stage: 0 }, []), bank: [entry] }
  expect(subject.safeParse(data).success).toBe(true)
  const calls = open(data)
  expect(screen.getByText('Recall · from your bank')).toBeVisible()
  expect(screen.getByText('MSE')).toBeVisible()

  await user.type(screen.getByLabelText('Your answer'), 'MSE = SSE / (n - p){Enter}')
  await screen.findByText('Correct')
  expect(calls.recorded).toEqual([{ kind: 'bank', outcome: 'correct' }])
  expect(calls.live().bank?.[0]?.drill).toMatchObject({ outcome: 'correct', step: 1 })
  // A drill is a memory aid, not evidence.
  expect(calls.live().evidence).toEqual([])
})

test('a definition is marked by the learner, and their own mark never climbs the rung', async () => {
  const user = userEvent.setup()
  const definition = { ...entry, kind: 'definition' as const, title: 'Residual', body: 'observed minus fitted' }
  const calls = open({ ...withBeat({ stage: 0 }, []), bank: [definition] })
  // A definition has no field, so the Check button holds the focus and Enter checks it.
  await user.keyboard('{Enter}')
  expect(await screen.findByText('Did you have it?')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'I didn’t' }))
  expect(calls.recorded).toEqual([{ kind: 'bank', outcome: 'self-wrong' }])
  expect(calls.live().bank?.[0]?.drill).toMatchObject({ outcome: 'self-wrong', step: 0 })
})

test('a named slip is shown on a miss, and the attempt is still ordinary evidence', async () => {
  const user = userEvent.setup()
  const calls = open(withTool(sign, { stage: 0 }, [record({ task: signTask })]))
  await user.type(screen.getByLabelText('Final answer'), '-2*x{Enter}')
  expect(await screen.findByText(/Sign flipped/)).toBeVisible()
  expect(screen.getByText(/check your overall sign/i)).toBeVisible()
  expect(calls.live().evidence!.at(-1)).toMatchObject({ task: signTask, result: 'mismatch' })
})

test('Later writes no evidence and moves to the next item', async () => {
  const user = userEvent.setup()
  const first = withBeat({ stage: 0 }, [record()])
  const both = changeMain(first, {
    entries: [...first.threads[0]!.entries, { ...localEntry(second), topicId: 'original-0' }],
    current: 2,
  })
  const data: Subject = {
    ...both,
    evidence: [...(first.evidence ?? []), record({ id: 'cp2', board: 2, task: slopeTask })],
  }
  const due = dueReview(data, now, today, dayOf)
  expect(due.items).toHaveLength(2)
  const calls = open(data)
  expect(screen.getByText('Item 1 of 2')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Later' }))
  expect(await screen.findByText('Item 2 of 2')).toBeVisible()
  expect(calls.deferred).toEqual([due.items[0]!.id])
  // Nothing was answered, so nothing was written; the queue itself moved the item.
  expect(calls.live().evidence).toHaveLength(2)
})

test('Enter checks, Enter moves on, and Escape closes with the work already saved', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  await user.type(screen.getByLabelText('Final answer'), '2')
  await user.keyboard('{Enter}')
  const line = await screen.findByText('Matches the key.')
  // The result line is announced to assistive technology, not only drawn.
  expect(line.closest('[role="status"]')).not.toBeNull()
  await user.keyboard('{Enter}')
  expect(await screen.findByText('Done')).toBeVisible()
  await user.keyboard('{Escape}')
  expect(calls.closed).toHaveBeenCalledTimes(1)
  expect(calls.live().evidence).toHaveLength(2)
})

test('Done names what happened and the next day anything comes back', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  await user.type(screen.getByLabelText('Final answer'), '2{Enter}')
  await screen.findByText('Matches the key.')
  await user.keyboard('{Enter}')
  // Monday plus the ladder's next rung is Thursday. The line counts what happened, once.
  expect(await screen.findByText('1 done · 1 right · next review Thu')).toBeVisible()
  expect(calls.live().evidence).toHaveLength(2)
})

test('a bank entry read beside the answer is reference help for that attempt only', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  await user.type(screen.getByLabelText('Final answer'), '2')
  calls.rerender({ entry, countsAsHelp: true })
  await screen.findByRole('complementary', { name: /Bank · MSE/ })
  calls.rerender(undefined)
  await user.click(screen.getByLabelText('Final answer'))
  await user.keyboard('{Enter}')
  await screen.findByText('Matches the key.')
  expect(calls.recorded[0]).toMatchObject({ kind: 'checkpoint', help: { ...none, reference: true } })
  // A reference is help, so it is never retention, and it counts once in the summary.
  expect(screen.queryByText('Independent again after 7 days')).not.toBeInTheDocument()
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/1 done · 1 right · 1 with reference/)).toBeVisible()
})

test('an empty queue says so calmly instead of opening a blank card', () => {
  open(withBeat({ stage: 0 }, []))
  expect(screen.getByText('Nothing due today.')).toBeVisible()
  expect(screen.getByText('Nothing due')).toBeVisible()
})

test('a backlog the ceiling held back is counted honestly at the end', async () => {
  const user = userEvent.setup()
  const many = Array.from({ length: 13 }, (_, i) => ({ ...entry, id: 'b' + i, title: 'Fact ' + i }))
  const calls = open({ ...withBeat({ stage: 0 }, []), bank: many })
  expect(screen.getByText('Item 1 of 12')).toBeVisible()
  for (let at = 0; at < 12; at++) await user.click(screen.getByRole('button', { name: 'Later' }))
  // Twelve were served, so the thirteenth is the backlog the ceiling held back, said plainly.
  expect(await screen.findByText(/1 more waiting · they’ll come back over the next days/)).toBeVisible()
  expect(screen.getByText(/0 done · 0 right/)).toBeVisible()
  expect(calls.deferred).toHaveLength(12)
})

// Progress keeps the same count the card serves. The estimate carries `data-time`, so the
// learner's clock-off setting hides it with every other estimate.
function progressData(count: number): Subject {
  const realNow = Date.now()
  const entries = Array.from({ length: count }, (_, i) => ({
    ...entry,
    id: 'b' + i,
    title: 'Fact ' + i,
    createdAt: realNow - 10 * dayMs,
    updatedAt: realNow - 10 * dayMs,
  }))
  expect(localDay(new Date(realNow - 10 * dayMs))).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  return { ...withBeat({ stage: 0 }, []), bank: entries }
}

test('Progress carries the due count, an honest backlog and the shared data-time hook', async () => {
  const user = userEvent.setup()
  const openReview = vi.fn()
  const view = render(
    <Overview data={progressData(2)} edit={vi.fn()} go={vi.fn()} openParked={vi.fn()} openReview={openReview} />,
  )
  const line = screen.getByRole('button', { name: /Review/ })
  expect(line).toHaveTextContent('Review · 2 due')
  expect(line).toHaveTextContent('~2 min')
  expect(line.querySelector('[data-time]')).not.toBeNull()
  await user.click(line)
  expect(openReview).toHaveBeenCalledTimes(1)
  view.unmount()

  // Thirteen due with a twelve-item ceiling: twelve are served and one waits, and the line
  // says both rather than pretending the queue is twelve long.
  render(
    <Overview data={progressData(13)} edit={vi.fn()} go={vi.fn()} openParked={vi.fn()} openReview={openReview} />,
  )
  expect(screen.getByRole('button', { name: /Review/ })).toHaveTextContent('12 today · 1 waiting')
})

test('with nothing due Progress has no review line at all', () => {
  render(
    <Overview data={withBeat({ stage: 0 }, [])} edit={vi.fn()} go={vi.fn()} openParked={vi.fn()} openReview={vi.fn()} />,
  )
  expect(screen.queryByRole('button', { name: /Review/ })).not.toBeInTheDocument()
})
