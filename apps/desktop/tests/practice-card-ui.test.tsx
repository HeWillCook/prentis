import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  holdReview,
  learnerBrief,
  localEntry,
  newSubject,
  recordReviewResult,
  slipLedgerOf,
  startSitting,
  subjectItems,
  type ReviewAttempt,
} from '../src/app'
import { stepProgress, rollupEvidence } from '../src/learning'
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

// A prompt with no local key: the checker abstains, so review must show that plainly and
// let the learner mark the answer, as a drill does.
const openEnded: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Residuals',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'o1',
          prompt: 'Explain what a residual means.',
          why: 'Observed minus fitted.',
        },
      ],
    },
  ],
})
const openTask = evidenceTaskId(beatTaskKey(openEnded, 0, 0, 'Explain what a residual means.'))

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
function open(
  initial: Subject,
  props: { lookup?: PracticeActions['lookup']; deferReason?: string; openInBank?: PracticeActions['openInBank'] } = {},
) {
  const recorded: ReviewAttempt[] = []
  const deferred: string[] = []
  const held: string[] = []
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
          return result.retention ? { retention: true } : {}
        }}
        defer={(item) => {
          if (props.deferReason) return { reason: props.deferReason }
          deferred.push(item.id)
          const result = deferReview(live, item.id, addDays(today, 1), clock())
          if (result.reason) return { reason: result.reason }
          live = result.data
          setData(live)
          return {}
        }}
        // The room's own "I had it": no evidence, the item held for its rung's interval.
        hold={(item) => {
          held.push(item.id)
          const result = holdReview(live, item, clock())
          if (result.reason) return { reason: result.reason }
          live = result.data
          setData(live)
          return {}
        }}
        close={closed}
        lookup={lookup}
        closeLookup={vi.fn()}
        openInBank={props.openInBank}
      />
    )
  }
  const view = render(<View lookup={props.lookup} />)
  const rerender = (lookup?: PracticeActions['lookup']) => view.rerender(<View lookup={lookup} />)
  return { recorded, deferred, held, closed, live: () => live, rerender }
}

// Two checkpoints due on the same day: one to set aside, one still to answer.
function bothDue(): Subject {
  const first = withBeat({ stage: 0 }, [record()])
  const both = changeMain(first, {
    entries: [...first.threads[0]!.entries, { ...localEntry(second), topicId: 'original-0' }],
    current: 2,
  })
  return {
    ...both,
    evidence: [...(first.evidence ?? []), record({ id: 'cp2', board: 2, task: slopeTask })],
  }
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

test('a bank entry is checked by the drill and moves its rung', async () => {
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

test('Show it on a bank entry is a miss: the rung returns to zero and it is due tomorrow', async () => {
  const user = userEvent.setup()
  const climbed = { ...entry, drill: { at: now - 10 * dayMs, outcome: 'correct' as const, step: 2 } }
  const calls = open({ ...withBeat({ stage: 0 }, []), bank: [climbed] })
  expect(screen.getByText('Recall · from your bank')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Show it' }))
  expect(await screen.findByText(/Shown, so it counts as a miss/)).toBeVisible()
  expect(calls.recorded).toEqual([{ kind: 'bank', outcome: 'self-wrong' }])
  // The same miss a checked wrong answer is: the entry's own rung resets to zero.
  expect(calls.live().bank?.[0]?.drill).toMatchObject({ outcome: 'self-wrong', step: 0 })
  expect(dueReview(calls.live(), now + dayMs, dayAt(-1), dayOf).items[0]).toMatchObject({
    ref: { kind: 'bank', entry: 'b1' },
    due: dayAt(-1),
    step: 0,
  })
})

test('Show it on a bank entry typesets bare LaTeX in the shown body', async () => {
  const user = userEvent.setup()
  const bare = { ...entry, body: 'Use z_{\\alpha/2} when \\sigma is known' }
  open({ ...withBeat({ stage: 0 }, []), bank: [bare] })
  await user.click(screen.getByRole('button', { name: 'Show it' }))
  await screen.findByText(/Shown, so it counts as a miss/)
  const fact = document.querySelector('.practice-fact')!
  expect(fact.querySelector('.katex')).toBeTruthy()
  const visible = fact.cloneNode(true) as HTMLElement
  visible.querySelectorAll('.katex').forEach((node) => node.remove())
  expect(visible.textContent).not.toContain('\\alpha')
  expect(visible.textContent).not.toContain('_{')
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

test('a named slip is shown on a miss, recorded raw, and appears in the ledger', async () => {
  const user = userEvent.setup()
  const calls = open(withTool(sign, { stage: 0 }, [record({ task: signTask })]))
  await user.type(screen.getByLabelText('Final answer'), '-2*x{Enter}')
  expect(await screen.findByText(/Sign flipped/)).toBeVisible()
  expect(screen.getByText(/check your overall sign/i)).toBeVisible()
  expect(calls.recorded).toEqual([
    { kind: 'checkpoint', result: 'mismatch', keyed: true, help: { ...none }, slip: 'sign' },
  ])
  expect(calls.live().evidence!.at(-1)).toMatchObject({ task: signTask, result: 'mismatch', slip: 'sign' })
  // The ledger reads the same record the card wrote.
  expect(slipLedgerOf(calls.live()).totals).toEqual([expect.objectContaining({ slip: 'sign', count: 1 })])
})

test('an unreadable answer on a keyed prompt is shown, not silently dropped', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  await user.type(screen.getByLabelText('Final answer'), 'the residual is 1{Enter}')
  expect(await screen.findByText(/can’t check that form here/)).toBeVisible()
  expect(screen.getByText(/mark it yourself/)).toBeVisible()
  // Nothing was read, so nothing is written and the item stays where it is.
  expect(calls.recorded).toEqual([])
  expect(screen.getByText('Item 1 of 1')).toBeVisible()
})

test('a prompt with no local key says so and leaves the learner the field', async () => {
  const user = userEvent.setup()
  const calls = open(withTool(openEnded, { stage: 0 }, [record({ task: openTask })]))
  const field = screen.getByLabelText('Final answer')
  await user.type(field, 'observed minus fitted{Enter}')
  expect(await screen.findByText(/no local key/)).toBeVisible()
  expect(calls.recorded).toEqual([])
  // Enter must not land on "I had it": the field keeps the focus, as it does in a drill.
  expect(field).toHaveFocus()
})

test('the learner’s own "I had it" writes no evidence and holds the item at its rung', async () => {
  const user = userEvent.setup()
  // Two clean successes on two variants: rung 1, due two days ago. A self-mark must not
  // look like teacher review, so it writes nothing and puts the item off for the rung's own
  // interval (three days), not tomorrow.
  const data = withBeat({ stage: 0 }, [
    record(),
    record({ id: 'v1', task: firstVariantTask, at: now - 5 * dayMs, day: dayAt(5) }),
  ])
  const before = open(data)
  const level = stepProgress(data.evidence!, now).get('original-0')!
  const rollup = rollupEvidence(data.evidence!)
  const brief = learnerBrief(data, undefined, now, today, 'lesson')

  await user.type(screen.getByLabelText('Final answer'), 'the residual is 2{Enter}')
  expect(await screen.findByText(/can’t check that form here/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'I had it' }))
  expect(await screen.findByText(/Marked as yours/)).toBeVisible()

  // No attempt, no record, and the level, the rollup and the brief are exactly as they were.
  expect(before.recorded).toEqual([])
  expect(before.live().evidence).toHaveLength(2)
  expect(stepProgress(before.live().evidence!, now).get('original-0')).toEqual(level)
  expect(rollupEvidence(before.live().evidence!)).toEqual(rollup)
  expect(learnerBrief(before.live(), undefined, now, today, 'lesson')).toBe(brief)
  // Held, not due tomorrow: the rung it already reached says when it comes back.
  expect(before.held).toHaveLength(1)
  expect(dueReview(before.live(), now + dayMs, dayAt(-1), dayOf).items).toEqual([])
  expect(dueReview(before.live(), now + 3 * dayMs, dayAt(-3), dayOf).items[0]?.id).toBe(before.held[0])

  // Done says it was self-marked, never right.
  await user.keyboard('{Enter}')
  const line = await screen.findByText('1 done · 0 right · 1 self-marked')
  expect(line.textContent).toBe('1 done · 0 right · 1 self-marked · next review Thu')
  expect(line).toBeVisible()
})

test('the learner’s own "I didn’t" is an unkeyed miss that resets the ladder', async () => {
  const user = userEvent.setup()
  // A helped success on the original prompt: the step reads "with help" and is due today.
  const data = withTool(openEnded, { stage: 0 }, [record({ task: openTask, help: { ...none, hint: 1 } })])
  const calls = open(data)
  await user.type(screen.getByLabelText('Final answer'), 'something else{Enter}')
  expect(await screen.findByText(/no local key/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'I didn’t' }))
  expect(await screen.findByText('Marked as not this time.')).toBeVisible()

  expect(calls.recorded).toEqual([
    { kind: 'checkpoint', result: 'mismatch', keyed: false, help: { ...none } },
  ])
  const written = calls.live().evidence!.at(-1)!
  expect(written).toMatchObject({ task: openTask, result: 'mismatch', keyed: false })
  expect(written.slip).toBeUndefined()
  // Still with help: a learner-reported miss is not a success, so the level cannot rise.
  expect(stepProgress(calls.live().evidence!, now).get('original-0')?.level).toBe('with help')
  // A miss returns to the first rung, so it is due in one day.
  expect(dueReview(calls.live(), now + dayMs, dayAt(-1), dayOf).items[0]).toMatchObject({
    due: dayAt(-1),
    overdue: 0,
    step: 0,
  })
})

test('Later writes no evidence and moves to the next item', async () => {
  const user = userEvent.setup()
  const data = bothDue()
  const due = dueReview(data, now, today, dayOf)
  expect(due.items).toHaveLength(2)
  const calls = open(data)
  expect(screen.getByText('Item 1 of 2')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Later' }))
  expect(await screen.findByText('Item 2 of 2')).toBeVisible()
  expect(calls.deferred).toEqual([due.items[0]!.id])
  // A set-aside item is not done: the rail keeps it open and quiet, apart from the rest.
  const rail = document.querySelectorAll('.practice-rail li')
  expect(rail[0]).toHaveAttribute('data-state', 'later')
  expect(rail[1]).toHaveAttribute('data-state', 'now')
  // Nothing was answered, so nothing was written; the queue itself moved the item.
  expect(calls.live().evidence).toHaveLength(2)
})

test('a refused Later says why and keeps the item', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat(), { deferReason: 'That item is no longer in the review queue.' })
  await user.click(screen.getByRole('button', { name: 'Later' }))
  expect(await screen.findByText('That item is no longer in the review queue.')).toBeVisible()
  expect(screen.getByText('Item 1 of 1')).toBeVisible()
  expect(calls.deferred).toEqual([])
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
  const line = await screen.findByText('1 done · 1 right')
  expect(line.textContent).toBe('1 done · 1 right · next review Thu')
  expect(line).toBeVisible()
  // The next day is a time: its own hook keeps the separator inside, so clock off hides the
  // whole phrase rather than leaving a dot.
  expect(line.querySelector('[data-time]')?.textContent).toBe(' · next review Thu')
  // Done is announced once: the progress line stops speaking when the summary does.
  const card = line.closest('section')!
  expect(within(card).getAllByRole('status')).toHaveLength(1)
  expect(calls.live().evidence).toHaveLength(2)
})

test('two fast clicks on Check settle one result instead of recording twice', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  await user.type(screen.getByLabelText('Final answer'), '2')
  await user.dblClick(screen.getByRole('button', { name: 'Check' }))
  // The attempt settles once. The second click is not a second attempt: a settled result
  // cannot check again, so the evidence holds one new record.
  expect(await screen.findByText('Matches the key.')).toBeVisible()
  expect(calls.recorded).toHaveLength(1)
  expect(calls.live().evidence).toHaveLength(2)
})

test('a quick click on the button that replaced the one just pressed still works', async () => {
  const user = userEvent.setup()
  const calls = open(withTool(openEnded, { stage: 0 }, [record({ task: openTask })]))
  await user.type(screen.getByLabelText('Final answer'), 'observed minus fitted{Enter}')
  await screen.findByText(/no local key/)
  // A fast pair of clicks reports the second one with detail 2, even on the button that
  // appeared under the pointer. That is a click on Next, and Next must do its one job.
  fireEvent.click(screen.getByRole('button', { name: 'I had it' }), { detail: 2 })
  await screen.findByText(/Marked as yours/)
  fireEvent.click(screen.getByRole('button', { name: 'Next' }), { detail: 2 })
  expect(await screen.findByText('Done')).toBeVisible()
  // "I had it" holds the item rather than recording it, and Next moved on exactly once.
  expect(calls.recorded).toHaveLength(0)
  expect(calls.held).toHaveLength(1)
  expect(calls.live().evidence).toHaveLength(1)
})

test('two fast clicks on Later set aside one item, never two', async () => {
  const user = userEvent.setup()
  const calls = open(bothDue())
  await user.dblClick(screen.getByRole('button', { name: 'Later' }))
  expect(await screen.findByText('Item 2 of 2')).toBeVisible()
  expect(calls.deferred).toHaveLength(1)
})

test('a bank entry read beside the answer can open in the Bank module from the card', async () => {
  const user = userEvent.setup()
  const openInBank = vi.fn()
  open(withBeat(), { lookup: { entry, countsAsHelp: true }, openInBank })
  const card = await screen.findByRole('complementary', { name: /Bank · MSE/ })
  await user.click(within(card).getByRole('button', { name: 'Open in Bank' }))
  expect(openInBank).toHaveBeenCalledWith('b1')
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
  // A right that read the bank is reference-assisted: it is counted there, never as right.
  expect(await screen.findByText(/1 done · 0 right · 1 with reference/)).toBeVisible()
})

test('a free bank entry is not reference help and does not block retention', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  await user.type(screen.getByLabelText('Final answer'), '2')
  calls.rerender({ entry, countsAsHelp: false })
  await screen.findByRole('complementary', { name: /Bank · MSE/ })
  calls.rerender(undefined)
  await user.click(screen.getByLabelText('Final answer'))
  await user.keyboard('{Enter}')
  await screen.findByText('Matches the key.')
  expect(calls.recorded[0]).toEqual({ kind: 'checkpoint', result: 'match', keyed: true, help: { ...none } })
  // The exam's parity sheet is free: the attempt is as clean as if nothing was read.
  expect(calls.live().evidence!.at(-1)!.help.reference).toBeUndefined()
  expect(calls.live().evidence!.at(-1)!.retention).toBe(true)
  expect(screen.getByText('Independent again after 7 days')).toBeVisible()
})

test('a bank answer read from the bank holds its rung, counts as reference, never right', async () => {
  const user = userEvent.setup()
  const drilled = { ...entry, drill: { at: now - 10 * dayMs, outcome: 'correct' as const, step: 1 } }
  const calls = open({ ...withBeat({ stage: 0 }, []), bank: [drilled] })
  const field = screen.getByLabelText('Your answer')
  await user.type(field, 'MSE = SSE / (n - p)')
  calls.rerender({ entry: drilled, countsAsHelp: true })
  await screen.findByRole('complementary', { name: /Bank · MSE/ })
  calls.rerender(undefined)
  await user.click(field)
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/with the entry open/)).toBeVisible()
  // Not a clean right: the drill records the learner's own hold and the rung does not climb.
  expect(calls.recorded).toEqual([{ kind: 'bank', outcome: 'self-correct' }])
  expect(calls.live().bank?.[0]?.drill).toMatchObject({ outcome: 'self-correct', step: 1 })
  await user.keyboard('{Enter}')
  expect(await screen.findByText(/1 done · 0 right · 1 with reference/)).toBeVisible()
})

test('with nothing due the card says so once and Close holds the focus', () => {
  open(withBeat({ stage: 0 }, []))
  expect(screen.getByText('Nothing due today.')).toBeVisible()
  // One message, not a second "Nothing due" in the header.
  expect(screen.queryByText('Nothing due')).not.toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Close' }).at(-1)).toHaveFocus()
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

test('Enter in the Symbols dialog inserts a symbol and never checks the stale answer', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  const field = screen.getByLabelText('Final answer')
  await user.type(field, '2')
  await user.click(screen.getByRole('button', { name: 'Symbols' }))
  const dialog = await screen.findByRole('dialog', { name: 'Symbols and templates' })
  await user.type(within(dialog).getByLabelText('Search symbols'), '{Enter}')
  // The key belonged to the symbol list. The card behind it must not settle the stale "2".
  expect(calls.recorded).toEqual([])
  expect(screen.getByText('Item 1 of 1')).toBeVisible()
  expect(field).not.toHaveValue('2')
})

test('Escape in the Symbols dialog closes only it and keeps the typed answer', async () => {
  const user = userEvent.setup()
  const calls = open(withBeat())
  const field = screen.getByLabelText('Final answer')
  await user.type(field, '2')
  await user.click(screen.getByRole('button', { name: 'Symbols' }))
  await screen.findByRole('dialog', { name: 'Symbols and templates' })
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Symbols and templates' })).not.toBeInTheDocument())
  // The card did not close under the dialog: the answer and the item are still there.
  expect(calls.closed).not.toHaveBeenCalled()
  expect(field).toHaveValue('2')
  expect(screen.getByText('Item 1 of 1')).toBeVisible()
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

test('an off-sheet bank item during a sitting refuses the lookup without revealing the fact', async () => {
  const user = userEvent.setup()
  const base: Subject = { ...withBeat({ stage: 0 }, []), bank: [entry] }
  const item = subjectItems(base).find((candidate) => candidate.ref.kind === 'bank')!
  const active = startSitting(
    { ...base, contract: { exam: { date: '2026-12-20' } } },
    { now, day: today, id: () => 'sit-bank' },
    { itemIds: [item.id] },
  )
  expect(active.reason).toBeUndefined()
  const calls = open(active.data)
  const refusal = 'During a sitting you can only look up entries on your exam sheet.'
  expect(screen.getAllByText(refusal).length).toBeGreaterThan(0)
  expect(screen.queryByText(/no longer in your bank/)).not.toBeInTheDocument()
  expect(screen.queryByText(entry.body)).not.toBeInTheDocument()

  fireEvent.keyDown(screen.getByLabelText('Review'), { key: 'Enter' })
  expect(await screen.findByRole('button', { name: 'Next' })).toBeVisible()
  expect(screen.getAllByText(refusal).length).toBeGreaterThan(0)
  expect(screen.queryByText('I had it')).not.toBeInTheDocument()
  expect(screen.queryByText(entry.body)).not.toBeInTheDocument()
  expect(calls.recorded).toEqual([])
  await user.keyboard('{Escape}')
})

test('an active sitting refusal is not mistaken for an item no longer on the board', async () => {
  const user = userEvent.setup()
  const base = withBeat()
  const item = subjectItems(base).find((entry) => entry.ref.kind === 'checkpoint' && entry.ref.variant === 0)!
  const active = startSitting(
    { ...base, contract: { exam: { date: '2026-12-20' } } },
    { now, day: today, id: () => 'sit-1' },
    { itemIds: [item.id] },
  )
  expect(active.reason).toBeUndefined()
  const calls = open(active.data)
  await user.type(screen.getByLabelText('Final answer'), '2{Enter}')
  expect(await screen.findByText('Review is unavailable during a sitting.')).toBeVisible()
  expect(screen.queryByText(/no longer on the board/)).not.toBeInTheDocument()
  expect(calls.recorded).toEqual([])
})
