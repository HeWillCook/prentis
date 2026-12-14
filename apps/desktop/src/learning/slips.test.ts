import { expect, test } from 'vitest'
import type { EvidenceRecord, KeyDispute } from '../contracts'
import { effectiveEvidence } from './disputes'
import { slipDrafts, slipLedger, slipWordings } from './slips'
import { stepProgress } from './steps'

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

function record(patch: Partial<EvidenceRecord>): EvidenceRecord {
  return {
    id: 'e0',
    thread: 't',
    at: 0,
    day: '2026-12-01',
    topicId: 'topic-a',
    board: 1,
    step: 0,
    task: '0000000000000001',
    result: 'mismatch',
    keyed: true,
    help: none,
    ...patch,
  }
}

function slips(slip: EvidenceRecord['slip'], days: string[], topicId = 'topic-a') {
  return days.map((day, index) =>
    record({
      id: 'e' + index,
      at: index + 1,
      day,
      slip,
      topicId,
      task: '000000000000000' + (index + 1),
    }),
  )
}

test('the ledger groups slips by class and topic with their attempts', () => {
  const evidence = [
    ...slips('sign', ['2026-12-01', '2026-12-02']),
    ...slips('unit', ['2026-12-03'], 'topic-b'),
    record({ id: 'match', at: 9, slip: undefined, result: 'match' }),
  ]
  const ledger = slipLedger(evidence)
  expect(ledger.groups.map((group) => [group.slip, group.topicId, group.attempts.length])).toEqual([
    ['sign', 'topic-a', 2],
    ['unit', 'topic-b', 1],
  ])
  expect(ledger.totals.map((total) => [total.slip, total.count])).toEqual([
    ['sign', 2],
    ['unit', 1],
  ])
  expect(ledger.groups[0]!.attempts.map((attempt) => attempt.task)).toEqual([
    '0000000000000001',
    '0000000000000002',
  ])
})

test('a slip field never changes a level', () => {
  const plain = slips(undefined, ['2026-12-01', '2026-12-02'])
  const named = slips('sign', ['2026-12-01', '2026-12-02'])
  const level = (records: EvidenceRecord[]) =>
    [...stepProgress(records, 10).values()].map((topic) => [topic.level, topic.attempts])
  expect(level(named)).toEqual(level(plain))
})

test('the third slip of a class proposes a draft with the three attempts linked', () => {
  expect(slipDrafts(slips('sign', ['2026-12-01', '2026-12-02']))).toEqual([])
  const draft = slipDrafts(slips('sign', ['2026-12-01', '2026-12-02', '2026-12-03']))[0]!
  expect(draft.slip).toBe('sign')
  expect(draft.count).toBe(3)
  expect(draft.text).toBe(slipWordings.sign)
  expect(draft.attempts.map((attempt) => attempt.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
})

test('three presses on one unchanged wrong answer are one task, not a draft', () => {
  // The same task, checked three times: three records, one task seen with that slip.
  const repeated = [0, 1, 2].map((index) => record({ id: 'r' + index, at: index + 1, slip: 'sign' }))
  expect(repeated.map((item) => item.task)).toEqual(Array(3).fill('0000000000000001'))
  expect(slipDrafts(repeated)).toEqual([])
  // A second task with the same slip makes two: still inside the threshold of three.
  expect(slipDrafts([...repeated, record({ id: 'fourth', at: 4, slip: 'sign', task: '0000000000000002' })])).toEqual([])
  // The third distinct task proposes the draft, with one attempt per task, the latest each.
  const third = record({ id: 'fifth', at: 5, slip: 'sign', task: '0000000000000003' })
  const draft = slipDrafts([...repeated, record({ id: 'fourth', at: 4, slip: 'sign', task: '0000000000000002' }), third])[0]!
  expect(draft.count).toBe(3)
  expect(draft.attempts.map((attempt) => attempt.id)).toEqual(['r2', 'fourth', 'fifth'])
})

test('disputed attempts never count toward the third slip', () => {
  const evidence = slips('sign', ['2026-12-01', '2026-12-02', '2026-12-03'])
  const disputed: KeyDispute = { id: 'd1', task: evidence[2]!.task, at: 4, day: '2026-12-03' }
  expect(effectiveEvidence(evidence, [disputed])).toHaveLength(2)
  expect(slipDrafts(evidence, [disputed])).toEqual([])
  expect(slipDrafts(evidence, [{ ...disputed, resolution: { at: 5, by: 'teacher', outcome: 'key-stands' } }])).toHaveLength(1)
})

test('a draft can be hidden until the class recurs, or for good', () => {
  const evidence = slips('sign', ['2026-12-01', '2026-12-02', '2026-12-03'])
  expect(slipDrafts(evidence, [], [{ slip: 'sign', until: 'new-slip', count: 3 }])).toEqual([])
  expect(slipDrafts(evidence, [], [{ slip: 'sign', until: 'never', count: 3 }])).toEqual([])
  const later = [...evidence, record({ id: 'e3', at: 4, day: '2026-12-04', slip: 'sign', task: '0000000000000004' })]
  expect(slipDrafts(later, [], [{ slip: 'sign', until: 'new-slip', count: 3 }])).toHaveLength(1)
  expect(slipDrafts(later, [], [{ slip: 'sign', until: 'never', count: 3 }])).toEqual([])
})

test('"new slip" means later than the one the learner saw, not a higher count', () => {
  const evidence = slips('sign', ['2026-12-01', '2026-12-02', '2026-12-03'])
  const seen = { slip: 'sign' as const, until: 'new-slip' as const, count: 3, last: { id: 'e2', at: 3 } }
  expect(slipDrafts(evidence, [], [seen])).toEqual([])
  const later = [...evidence, record({ id: 'e3', at: 4, day: '2026-12-04', slip: 'sign', task: '0000000000000004' })]
  expect(slipDrafts(later, [], [seen])).toHaveLength(1)
  // A dispute removes the middle record, so the count falls back to three. The slip the
  // learner had not seen yet is still later than the one they had, so the draft stays.
  const disputed: KeyDispute = { id: 'd1', task: evidence[1]!.task, at: 5, day: '2026-12-04' }
  expect(slipDrafts(later, [disputed], [seen])).toHaveLength(1)
  // The record seen when the draft was dismissed no longer counts, and nothing newer exists.
  const disputedSeen: KeyDispute = { id: 'd2', task: evidence[2]!.task, at: 5, day: '2026-12-04' }
  expect(slipDrafts(evidence, [disputedSeen], [seen])).toEqual([])
})
