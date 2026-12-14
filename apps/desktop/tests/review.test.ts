import { expect, test } from 'vitest'
import {
  beatTaskKey,
  changeMain,
  deferReview,
  dueReview,
  evidenceTaskId,
  learnerBrief,
  localEntry,
  newSubject,
  openKeyDispute,
  pathLevels,
  recordReviewResult,
  reviewCandidates,
  type Clock,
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

function withBeat(beatWork: BeatWork = { stage: 0 }, records: EvidenceRecord[] = [record()]): Subject {
  const data = changeMain({ ...newSubject('a', 'Stats'), topics: ['Linear models'] }, {
    entries: [localEntry(), { ...localEntry(tool), topicId: 'original-0', work: { ...blankWork, beat: beatWork } }],
    current: 1,
  })
  return { ...data, evidence: records }
}

function clock(at = now, day = today): Clock {
  return { now: at, day, id: () => 'c' + at }
}

const done = { hint: 0, walkthrough: false, visual: false, revealed: false }

test('an attempted checkpoint is a fresh item at its next variant', () => {
  const data = withBeat()
  expect(subject.safeParse(data).success).toBe(true)
  const review = dueReview(data, now, today)
  expect(review.ceiling).toBe(12)
  expect(review.dueCount).toBe(1)
  expect(review.estimateMinutes).toBe(1)
  expect(review.items[0]).toMatchObject({
    kind: 'fresh',
    variant: 1,
    title: 'Find the residual for x = 2.',
    ref: { kind: 'checkpoint', thread: 'first', board: 1, block: '0:1' },
  })
})

test('a checkpoint with no variant left is a recall prompt', () => {
  const used = withBeat({ stage: 0, variantIndex: { '0:1': 2 } })
  expect(dueReview(used, now, today).items[0]).toMatchObject({ kind: 'recall' })
  expect(dueReview(used, now, today).items[0]?.variant).toBeUndefined()
  // One variant still unused is still fresh.
  const one = withBeat({ stage: 0, variantIndex: { '0:1': 1 } })
  expect(dueReview(one, now, today).items[0]).toMatchObject({ kind: 'fresh', variant: 2 })
})

test('a clean fresh variant a week later records retention, and levels agree', () => {
  const data = withBeat()
  const item = dueReview(data, now, today).items[0]!
  const result = recordReviewResult(
    data,
    item,
    { kind: 'checkpoint', result: 'match', keyed: true, help: { ...done } },
    clock(),
  )
  const written = result.data.evidence!.at(-1)!
  expect(written).toMatchObject({ task: firstVariantTask, result: 'match', retention: true, topicId: 'original-0' })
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
  // A later ordinary clean success returns the label to plain independence; two days after
  // the last one it is too soon to be retention.
  const later = recordReviewResult(
    result.data,
    { ...item, variant: 2 },
    { kind: 'checkpoint', result: 'match', keyed: true, help: { ...done } },
    clock(now + 2 * dayMs, dayAt(-2)),
  )
  expect(later.data.evidence!.at(-1)!.retention).toBeUndefined()
  expect(pathLevels(later.data, now + 2 * dayMs).get('original-0')).toBe('independent')
})

test('retention is never earned early, with help, or on a seen answer', () => {
  const work = { stage: 0 } as BeatWork
  const clean = (data: Subject) =>
    recordReviewResult(data, dueReview(data, now, today).items[0]!, {
      kind: 'checkpoint',
      result: 'match',
      keyed: true,
      help: { ...done },
    }, clock())
  // Three days after the last success: not a week yet.
  const early = withBeat(work, [record({ at: now - 3 * dayMs, day: dayAt(3) })])
  expect(clean(early).data.evidence!.at(-1)!.retention).toBeUndefined()
  // A success with a reference is help, so it is neither independent nor retention.
  const withReference = withBeat()
  const looked = recordReviewResult(
    withReference,
    dueReview(withReference, now, today).items[0]!,
    { kind: 'checkpoint', result: 'match', keyed: true, help: { ...done, reference: true } },
    clock(),
  )
  expect(looked.data.evidence!.at(-1)!.retention).toBeUndefined()
  expect(looked.data.evidence!.at(-1)!.help.reference).toBe(true)
  // A seen answer is never independent, so it can never be retention either.
  const seen = withBeat(work, [
    record(),
    record({ id: 'seen', at: now - dayMs, day: dayAt(1), task: firstVariantTask, result: 'revealed', help: { ...none, revealed: true } }),
  ])
  const recalled = clean(seen).data.evidence!.at(-1)!
  expect(recalled.retention).toBeUndefined()
  expect(recalled.help.revealed).toBe(true)
})

test('a recall prompt can never write retention', () => {
  const data = withBeat({ stage: 0, variantIndex: { '0:1': 2 } })
  const item = dueReview(data, now, today).items[0]!
  expect(item.kind).toBe('recall')
  const result = recordReviewResult(
    data,
    item,
    { kind: 'checkpoint', result: 'match', keyed: true, help: { ...done } },
    clock(),
  )
  expect(result.data.evidence!.at(-1)).toMatchObject({ task: baseTask, result: 'match' })
  expect(result.data.evidence!.at(-1)!.retention).toBeUndefined()
})

test('Later writes no evidence and does not move the ladder', () => {
  const data = withBeat({ stage: 0, variantIndex: { '0:1': 1 } })
  const item = dueReview(data, now, today).items[0]!
  const deferred = deferReview(data, item.id, '2026-12-22', clock())
  expect(deferred.reason).toBeUndefined()
  expect(deferred.saved).toMatchObject({ kind: 'review', label: 'Review set aside until 2026-12-22' })
  // No Undo, so the History chip promises none.
  expect(deferred.saved?.undo).toBeUndefined()
  expect(deferred.data.evidence).toBe(data.evidence)
  expect(deferred.data.review).toEqual({ deferred: [{ item: item.id, until: '2026-12-22' }] })
  expect(dueReview(deferred.data, now, today).items).toEqual([])
  const back = dueReview(deferred.data, Date.UTC(2026, 11, 22, 12), '2026-12-22').items[0]!
  expect(back).toMatchObject({ step: 0, lastSuccess: dayAt(8), due: '2026-12-22', overdue: 0 })
  // A day before today is not a deferral; it would silently hide the item.
  expect(deferReview(data, item.id, '2026-12-19', clock()).reason).toBe('Later needs a day from today onwards.')
})

test('a disputed key freezes the item out of the queue and off the path', () => {
  const data = withBeat()
  const item = dueReview(data, now, today).items[0]!
  const result = recordReviewResult(
    data,
    item,
    { kind: 'checkpoint', result: 'match', keyed: true, help: { ...done } },
    clock(),
  )
  expect(pathLevels(result.data, now).get('original-0')).toBe('retained')
  const frozen = openKeyDispute(result.data, firstVariantTask, 'I think the key is wrong.', clock())
  // The frozen retention record stops counting; the earlier independent success still does.
  expect(pathLevels(frozen.data, now).get('original-0')).toBe('independent')
  expect(JSON.parse(learnerBrief(frozen.data, undefined, now, today, 'lesson')).retention).toBeUndefined()
  expect(dueReview(frozen.data, now, today).items[0]).toMatchObject({ step: 0, lastSuccess: dayAt(8) })
  // Freezing every task an item was attempted under takes it out of the queue entirely.
  const all = openKeyDispute(frozen.data, baseTask, 'This key is wrong too.', clock())
  expect(dueReview(all.data, now, today).items).toEqual([])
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
        createdAt: 0,
        updatedAt: 0,
      },
    ],
  }
  const item = dueReview(data, now, today).items[0]!
  expect(item).toMatchObject({ kind: 'recall', ref: { kind: 'bank', entry: 'b1' }, due: today, overdue: 0 })
  const result = recordReviewResult(data, item, { kind: 'bank', outcome: 'correct' }, clock())
  expect(result.data.bank?.[0]?.drill).toEqual({ at: now, outcome: 'correct' })
  expect(result.data.evidence).toEqual([])
  expect(result.saved).toMatchObject({ kind: 'drill', label: 'Drilled 1 entry' })
  expect(result.saved?.undo).toBeUndefined()
  expect(dueReview(result.data, now + dayMs, dayAt(-1)).items[0]).toMatchObject({ due: dayAt(-1), overdue: 0 })
})

test('candidates name where each item lives, without touching the app layer', () => {
  const data = withBeat()
  const candidates = reviewCandidates(data)
  expect(candidates).toHaveLength(1)
  expect(candidates[0]?.tasks).toEqual([baseTask, firstVariantTask, secondVariantTask])
  expect(candidates[0]?.used).toBe(0)
  expect(candidates[0]?.variants).toBe(2)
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
