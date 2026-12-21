import { expect, test } from 'vitest'
import {
  beatTaskKey,
  changeMain,
  deferReview,
  dueReview,
  evidenceTaskId,
  holdReview,
  learnerBrief,
  localEntry,
  newSubject,
  openKeyDispute,
  pathLevels,
  recordReviewResult,
  reviewCandidates,
  type Clock,
  type ReviewAttempt,
} from '../src/app'
import { deriveRollupProgress, rollupEvidence, stepProgress } from '../src/learning'
import {
  beat,
  blankWork,
  subject,
  type Beat,
  type BeatWork,
  type EvidenceRecord,
  type Subject,
} from '../src/contracts'

const dayMs = 86_400_000
const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
const today = '2026-12-20'
const now = Date.UTC(2026, 11, 20, 12)
const dayAt = (daysAgo: number) => new Date(now - daysAgo * dayMs).toISOString().slice(0, 10)
// The learner's local day for a stored time. These fixtures are built in UTC, so this is
// the identity the clock wrote; the timezone itself is covered in learning/review.test.ts.
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10)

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
          kind: 'explain',
          steps: [{ say: 'A residual is the observed value minus the fitted one.' }],
        },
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

const baseTask = evidenceTaskId(beatTaskKey(tool, 0, 1, 'Find the residual for x = 2.'))
const firstVariantTask = evidenceTaskId(beatTaskKey(tool, 0, 1, 'Find the residual for x = 3.'))
const secondVariantTask = evidenceTaskId(beatTaskKey(tool, 0, 1, 'Find the residual for x = 4.'))

// The same Beat with one more explain block ahead of its checkpoint. Inserting a block
// shifts every later block's position, which must not shift the item's own identity.
const inserted: Beat = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Linear models',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        { kind: 'explain', steps: [{ say: 'One more idea before the question.' }] },
        { kind: 'explain', steps: [{ say: 'A residual is the observed value minus the fitted one.' }] },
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
const insertedTask = evidenceTaskId(beatTaskKey(inserted, 0, 2, 'Find the residual for x = 2.'))

let count = 0
function record(patch: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'e' + count++,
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

function withBeat(
  beatWork: BeatWork = { stage: 0 },
  records: EvidenceRecord[] = [record()],
  boardTool: Beat = tool,
): Subject {
  const data = changeMain({ ...newSubject('a', 'Stats'), topics: ['Linear models'] }, {
    entries: [localEntry(), { ...localEntry(boardTool), topicId: 'original-0', work: { ...blankWork, beat: beatWork } }],
    current: 1,
  })
  return { ...data, evidence: records }
}

function clock(at = now, day = today): Clock {
  return { now: at, day, id: () => 'c' + at }
}

const done = { hint: 0, walkthrough: false, visual: false, revealed: false }
const cleanAttempt: ReviewAttempt = { kind: 'checkpoint', result: 'match', keyed: true, help: { ...done } }

test('an attempted checkpoint is a fresh item at its next variant', () => {
  const data = withBeat()
  expect(subject.safeParse(data).success).toBe(true)
  const review = dueReview(data, now, today, dayOf)
  expect(review.ceiling).toBe(12)
  expect(review.dueToday).toBe(1)
  expect(review.backlog).toBe(1)
  expect(review.estimateMinutes).toBe(1)
  expect(review.items[0]).toMatchObject({
    kind: 'fresh',
    variant: 1,
    // The served prompt, so the Practice card can render it without decoding the Beat.
    title: 'Find the residual for x = 3.',
    ref: { kind: 'checkpoint', thread: 'first', board: 1, block: '0:1' },
  })
})

test('a checkpoint with no variant left is a recall prompt on the block’s own prompt', () => {
  const used = withBeat({ stage: 0 }, [
    record(),
    record({ id: 'v1', task: firstVariantTask }),
    record({ id: 'v2', task: secondVariantTask }),
  ])
  expect(dueReview(used, now, today, dayOf).items[0]).toMatchObject({
    kind: 'recall',
    title: 'Find the residual for x = 2.',
  })
  expect(dueReview(used, now, today, dayOf).items[0]?.variant).toBeUndefined()
  // One variant still unused is still fresh, even though the Beat's index says none were.
  const one = withBeat({ stage: 0 }, [record(), record({ id: 'v1', task: firstVariantTask })])
  expect(dueReview(one, now, today, dayOf).items[0]).toMatchObject({ kind: 'fresh', variant: 2 })
})

test('a clean fresh variant a week later records retention, and levels agree', () => {
  const data = withBeat()
  const item = dueReview(data, now, today, dayOf).items[0]!
  const result = recordReviewResult(data, item, cleanAttempt, clock())
  const written = result.data.evidence!.at(-1)!
  expect(written).toMatchObject({ task: firstVariantTask, result: 'match', retention: true, topicId: 'original-0' })
  // The card reads the flag from the result, not from the subject's last record.
  expect(result.retention).toBe(true)
  expect(pathLevels(result.data, now).get('original-0')).toBe('retained')
  expect(stepProgress(result.data.evidence!, now).get('original-0')).toMatchObject({
    level: 'independent',
    retained: true,
  })
  const rollup = rollupEvidence(result.data.evidence!)
  expect(rollup.topics['original-0']?.retained).toBe(true)
  expect(deriveRollupProgress(rollup, [], now).get('original-0')?.retained).toBe(true)
  // The brief carries the count, not a list, and derives it from the same evidence.
  expect(JSON.parse(learnerBrief(result.data, undefined, now, today, 'lesson')).retention).toBe(1)
  // A later ordinary clean success returns the label to plain independence; three days after
  // the last one it is too soon to be retention. The queue serves the next fresh variant
  // with its own prompt, which the card records as served.
  const item2 = dueReview(result.data, now + 3 * dayMs, dayAt(-3), dayOf).items[0]!
  expect(item2).toMatchObject({ variant: 2, title: 'Find the residual for x = 4.' })
  const later = recordReviewResult(
    result.data,
    item2,
    cleanAttempt,
    clock(now + 3 * dayMs, dayAt(-3)),
  )
  expect(later.data.evidence!.at(-1)!.retention).toBeUndefined()
  expect(later.retention).toBe(false)
  expect(pathLevels(later.data, now + 3 * dayMs).get('original-0')).toBe('independent')
})

test('retention is never earned early, with help, or on a seen answer', () => {
  const work = { stage: 0 } as BeatWork
  const clean = (data: Subject) =>
    recordReviewResult(data, dueReview(data, now, today, dayOf).items[0]!, cleanAttempt, clock())
  // Three days after the last success: not a week yet.
  const early = withBeat(work, [record({ at: now - 3 * dayMs, day: dayAt(3) })])
  expect(clean(early).data.evidence!.at(-1)!.retention).toBeUndefined()
  // A success with a reference is help, so it is neither independent nor retention.
  const withReference = withBeat()
  const looked = recordReviewResult(
    withReference,
    dueReview(withReference, now, today, dayOf).items[0]!,
    { kind: 'checkpoint', result: 'match', keyed: true, help: { ...done, reference: true } },
    clock(),
  )
  expect(looked.data.evidence!.at(-1)!.retention).toBeUndefined()
  expect(looked.data.evidence!.at(-1)!.help.reference).toBe(true)
  // A seen answer is never independent, so it can never be retention either. Every variant
  // is used, so the item is a recall on the prompt the learner saw.
  const seen = withBeat(work, [
    record({ at: now - 9 * dayMs, day: dayAt(9), result: 'revealed', help: { ...none, revealed: true } }),
    record({ id: 'v1', task: firstVariantTask }),
    record({ id: 'v2', task: secondVariantTask }),
  ])
  const recalled = clean(seen).data.evidence!.at(-1)!
  expect(recalled.retention).toBeUndefined()
  expect(recalled.help.revealed).toBe(true)
})

test('a recall prompt can never write retention', () => {
  const data = withBeat({ stage: 0 }, [
    record(),
    record({ id: 'v1', task: firstVariantTask }),
    record({ id: 'v2', task: secondVariantTask }),
  ])
  const item = dueReview(data, now, today, dayOf).items[0]!
  expect(item.kind).toBe('recall')
  const result = recordReviewResult(data, item, cleanAttempt, clock())
  expect(result.data.evidence!.at(-1)).toMatchObject({ task: baseTask, result: 'match' })
  expect(result.data.evidence!.at(-1)!.retention).toBeUndefined()
})

test('retention is decided on the merged help, so pending help blocks it', () => {
  // The Beat's own pending hint covers this board, and recordBeatEvidence merges it into
  // the record after this module has checked the attempt.
  const data: Subject = {
    ...withBeat(),
    pendingHelp: { thread: 'first', board: 1, step: 0, hint: 2, walkthrough: false, visual: false },
  }
  expect(subject.safeParse(data).success).toBe(true)
  const item = dueReview(data, now, today, dayOf).items[0]!
  expect(item).toMatchObject({ kind: 'fresh', variant: 1 })
  const result = recordReviewResult(data, item, cleanAttempt, clock())
  const written = result.data.evidence!.at(-1)!
  expect(written.retention).toBeUndefined()
  expect(written.help.hint).toBe(2)
  // The pure invariant is in the contract too: retention never rides with help. A stray flag
  // in loaded data is dropped, so the subject still loads without the claim.
  const helped = subject.parse({ ...data, evidence: [record({ retention: true, help: { ...none, hint: 1 } })] })
  expect(helped.evidence![0]!.retention).toBeUndefined()
  const clean = subject.parse({ ...data, evidence: [record({ retention: true })] })
  expect(clean.evidence![0]!.retention).toBe(true)
})

test('each review cycle consumes its variant, and a recall never retains', () => {
  const first = withBeat()
  const item1 = dueReview(first, now, today, dayOf).items[0]!
  expect(item1).toMatchObject({ kind: 'fresh', variant: 1, title: 'Find the residual for x = 3.' })
  const afterFirst = recordReviewResult(first, item1, cleanAttempt, clock()).data
  // Three days on, variant 1 is used, so the next cycle serves variant 2. Too soon for
  // retention: the last success was three days ago.
  const day2 = dayAt(-3)
  const at2 = now + 3 * dayMs
  const item2 = dueReview(afterFirst, at2, day2, dayOf).items[0]!
  expect(item2).toMatchObject({ kind: 'fresh', variant: 2, title: 'Find the residual for x = 4.' })
  const afterSecond = recordReviewResult(afterFirst, item2, cleanAttempt, clock(at2, day2)).data
  expect(afterSecond.evidence!.at(-1)!.retention).toBeUndefined()
  // Every variant is used: the item is a recall on the original prompt, and never retains.
  const day3 = dayAt(-10)
  const at3 = now + 10 * dayMs
  const item3 = dueReview(afterSecond, at3, day3, dayOf).items[0]!
  expect(item3).toMatchObject({ kind: 'recall', title: 'Find the residual for x = 2.' })
  expect(item3.variant).toBeUndefined()
  const afterThird = recordReviewResult(afterSecond, item3, cleanAttempt, clock(at3, day3)).data
  expect(afterThird.evidence!.at(-1)!.retention).toBeUndefined()
})

test('Later writes no evidence and does not move the ladder', () => {
  const data = withBeat()
  const item = dueReview(data, now, today, dayOf).items[0]!
  const deferred = deferReview(data, item.id, '2026-12-22', clock())
  expect(deferred.reason).toBeUndefined()
  expect(deferred.saved).toMatchObject({ kind: 'review', label: 'Review set aside until 2026-12-22' })
  // No Undo, so the History chip promises none.
  expect(deferred.saved?.undo).toBeUndefined()
  expect(deferred.data.evidence).toBe(data.evidence)
  expect(deferred.data.review).toEqual({ deferred: [{ item: item.id, until: '2026-12-22' }] })
  expect(dueReview(deferred.data, now, today, dayOf).items).toEqual([])
  const back = dueReview(deferred.data, Date.UTC(2026, 11, 22, 12), '2026-12-22', dayOf).items[0]!
  expect(back).toMatchObject({ step: 0, lastSuccess: dayAt(8), due: '2026-12-22', overdue: 0 })
  // A day before today is not a deferral; it would silently hide the item.
  expect(deferReview(data, item.id, '2026-12-19', clock()).reason).toBe('Later needs a day from today onwards.')
})

test('Later refuses an item that is not in the queue and prunes stale deferrals', () => {
  const data = withBeat()
  const item = dueReview(data, now, today, dayOf).items[0]!
  const stranger = 'checkpoint:first:1:9:9'
  expect(deferReview(data, stranger, '2026-12-22', clock()).reason).toBe(
    'That item is no longer in the review queue.',
  )
  const stale: Subject = {
    ...data,
    review: {
      deferred: [
        // Its day has passed.
        { item: item.id, until: '2026-12-19' },
        // Its item is gone.
        { item: stranger, until: '2026-12-22' },
      ],
    },
  }
  expect(subject.safeParse(stale).success).toBe(true)
  const result = deferReview(stale, item.id, '2026-12-23', clock())
  expect(result.data.review).toEqual({ deferred: [{ item: item.id, until: '2026-12-23' }] })
})

test('the queue names the next day anything comes back', () => {
  const data = withBeat()
  const item = dueReview(data, now, today, dayOf).items[0]!
  // Everything is due today, so nothing is named ahead.
  expect(dueReview(data, now, today, dayOf).next).toBeUndefined()
  // A clean success a week later climbs a rung, so the item returns three days on. The card's
  // one line reads this instead of a second copy of the ladder.
  const result = recordReviewResult(data, item, cleanAttempt, clock())
  expect(dueReview(result.data, now, today, dayOf)).toMatchObject({ items: [], backlog: 0, next: '2026-12-23' })
  // Later moves when it returns, and the queue says the day it named.
  const later = deferReview(data, item.id, '2026-12-24', clock())
  expect(dueReview(later.data, now, today, dayOf).next).toBe('2026-12-24')
})

test('a parked step leaves the queue until its return day', () => {
  const park = { id: 'p1', thread: 'first', board: 1, step: 0, reason: 'Later', returnBy: '2026-12-21' }
  const data: Subject = { ...withBeat(), parked: [park] }
  expect(subject.safeParse(data).success).toBe(true)
  expect(dueReview(data, now, today, dayOf).items).toEqual([])
  // On the return day the step is back, where its schedule left it.
  expect(dueReview(data, now, '2026-12-21', dayOf).items).toHaveLength(1)
  // A park on another step does not hide this one.
  const other: Subject = { ...data, parked: [{ ...park, step: 1 }] }
  expect(dueReview(other, now, today, dayOf).items).toHaveLength(1)
})

test('a stale item whose variant is gone is refused, never recorded on the original prompt', () => {
  const data = withBeat()
  const item = dueReview(data, now, today, dayOf).items[0]!
  const missing = recordReviewResult(data, { ...item, variant: 9 }, cleanAttempt, clock())
  expect(missing.reason).toBe('That item’s fresh variant is no longer there, so nothing was recorded.')
  expect(missing.data.evidence).toBe(data.evidence)
  // A variant already answered is no longer fresh: the item needs the next one, not a
  // second write on the same prompt.
  const once = recordReviewResult(data, item, cleanAttempt, clock()).data
  const again = recordReviewResult(once, item, cleanAttempt, clock(now + dayMs, dayAt(-1)))
  expect(again.reason).toBe('That fresh variant has already been answered, so this item needs a new one.')
  expect(again.data.evidence).toBe(once.evidence)
})

test('a stale card whose prompt no longer matches the board is refused, never re-recorded', () => {
  const used = withBeat({ stage: 0 }, [
    record(),
    record({ id: 'v1', task: firstVariantTask }),
    record({ id: 'v2', task: secondVariantTask }),
  ])
  const item = dueReview(used, now, today, dayOf).items[0]!
  expect(item).toMatchObject({ kind: 'recall', title: 'Find the residual for x = 2.' })
  // The block changed after the card was planned: the learner's answer belongs to the old
  // prompt, so recording it under the new one would credit a question they never saw.
  const stale = recordReviewResult(used, { ...item, title: 'Find the residual for x = 9.' }, cleanAttempt, clock())
  expect(stale.reason).toBe('That item’s prompt has changed on the board, so nothing was recorded.')
  expect(stale.data.evidence).toBe(used.evidence)
})

test('a disputed key freezes the item out of the queue and off the path', () => {
  const data = withBeat()
  const item = dueReview(data, now, today, dayOf).items[0]!
  const result = recordReviewResult(data, item, cleanAttempt, clock())
  expect(pathLevels(result.data, now).get('original-0')).toBe('retained')
  const frozen = openKeyDispute(result.data, firstVariantTask, 'I think the key is wrong.', clock())
  // The frozen retention record stops counting; the earlier independent success still does.
  expect(pathLevels(frozen.data, now).get('original-0')).toBe('independent')
  expect(JSON.parse(learnerBrief(frozen.data, undefined, now, today, 'lesson')).retention).toBeUndefined()
  expect(dueReview(frozen.data, now, today, dayOf).items[0]).toMatchObject({
    kind: 'fresh',
    variant: 2,
    step: 0,
    lastSuccess: dayAt(8),
  })
  // Freezing every task an item was attempted under takes it out of the queue entirely.
  const all = openKeyDispute(frozen.data, baseTask, 'This key is wrong too.', clock())
  expect(dueReview(all.data, now, today, dayOf).items).toEqual([])
  expect(pathLevels(all.data, now).get('original-0')).toBe('not checked')
})

test('a bank entry is a recall item and records only its drill', () => {
  const data: Subject = {
    ...withBeat({ stage: 0 }, []),
    bank: [
      {
        id: 'b1',
        kind: 'formula',
        title: 'MSE',
        body: 'MSE = SSE / (n - p)',
        source: { kind: 'learner', label: 'My notes' },
        status: 'confirmed',
        by: 'learner',
        createdAt: now - 10 * dayMs,
        updatedAt: now - 10 * dayMs,
      },
    ],
  }
  const item = dueReview(data, now, today, dayOf).items[0]!
  expect(item).toMatchObject({ kind: 'recall', ref: { kind: 'bank', entry: 'b1' }, due: dayAt(9), overdue: 9 })
  const result = recordReviewResult(data, item, { kind: 'bank', outcome: 'correct' }, clock())
  // A clean right climbs the bank's own ladder, so it is not due again tomorrow.
  expect(result.data.bank?.[0]?.drill).toEqual({ at: now, outcome: 'correct', step: 1 })
  expect(result.data.evidence).toEqual([])
  expect(result.saved).toMatchObject({ kind: 'drill', label: 'Drilled 1 entry' })
  expect(result.saved?.undo).toBeUndefined()
  expect(dueReview(result.data, now + dayMs, dayAt(-1), dayOf).items).toEqual([])
  expect(dueReview(result.data, now + 3 * dayMs, dayAt(-3), dayOf).items[0]).toMatchObject({
    due: dayAt(-3),
    overdue: 0,
  })
})

test('candidates name where each item lives, without touching the app layer', () => {
  const data = withBeat()
  const candidates = reviewCandidates(data)
  expect(candidates).toHaveLength(1)
  expect(candidates[0]?.tasks).toEqual([baseTask, firstVariantTask, secondVariantTask])
  expect(candidates[0]?.prompts).toEqual([
    'Find the residual for x = 2.',
    'Find the residual for x = 3.',
    'Find the residual for x = 4.',
  ])
  expect(candidates[0]?.variants).toBe(2)
  expect(candidates[0]?.stage).toBe(0)
})

test('the learner’s own "I had it" holds the item for its rung and writes nothing', () => {
  const data = withBeat()
  const item = dueReview(data, now, today, dayOf).items[0]!
  const held = holdReview(data, item, clock())
  expect(held.reason).toBeUndefined()
  // Nothing is recorded: not the level, not the ladder, not the brief.
  expect(held.data.evidence).toBe(data.evidence)
  // On the first rung the hold is one day, said as a hold rather than a set-aside.
  expect(held.saved).toMatchObject({ kind: 'review', label: 'Review held until 2026-12-21' })
  expect(held.saved?.undo).toBeUndefined()
  expect(dueReview(held.data, now, today, dayOf).items).toEqual([])
  expect(dueReview(held.data, now + dayMs, dayAt(-1), dayOf).items).toHaveLength(1)
})

test('an item keeps its id when a block is inserted before it', () => {
  const before = withBeat()
  const edited = withBeat({ stage: 0 }, [record({ task: insertedTask })], inserted)
  // The served prompt and the ref's position moved, but the item is the same item.
  const old = dueReview(before, now, today, dayOf).items[0]!
  const current = dueReview(edited, now, today, dayOf).items[0]!
  expect(current.ref).toMatchObject({ kind: 'checkpoint', block: '0:2' })
  expect(old.ref).toMatchObject({ kind: 'checkpoint', block: '0:1' })
  expect(current.id).toBe(old.id)
  expect(reviewCandidates(edited).map((candidate) => candidate.id)).toEqual(
    reviewCandidates(before).map((candidate) => candidate.id),
  )
  // A deferral written before the edit still names this question afterwards.
  const deferred = deferReview(before, old.id, '2026-12-22', clock())
  expect(dueReview({ ...edited, review: deferred.data.review }, now, today, dayOf).items).toEqual([])
})

test('old subjects parse unchanged and the new field is bounded', () => {
  const old = newSubject('a', 'Stats')
  expect(subject.parse(old)).toEqual(old)
  expect(subject.parse(old).review).toBeUndefined()
  const data = withBeat()
  expect(subject.safeParse({ ...data, review: { deferred: [] } }).success).toBe(true)
  const deferred = { item: 'checkpoint:first:1:0:1', until: '2026-12-22' }
  expect(subject.safeParse({ ...data, review: { deferred: [deferred, deferred] } }).success).toBe(false)
  expect(subject.safeParse({ ...data, review: { deferred: [{ ...deferred, until: '22/12/2026' }] } }).success).toBe(false)
  expect(subject.safeParse({ ...data, review: { deferred: [{ ...deferred, item: '' }] } }).success).toBe(false)
})
