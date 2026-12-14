import { describe, expect, it } from 'vitest'
import type { EvidenceRecord } from '../contracts'
import {
  addDays,
  dayNumber,
  dayOf,
  earnsRetention,
  planReview,
  reviewCeiling,
  reviewLadder,
  reviewSchedule,
  type ReviewCandidate,
} from './review'

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
const dayMs = 86_400_000
let n = 0

function record(patch: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'e' + n++,
    thread: 't',
    at: 0,
    day: '2026-12-01',
    topicId: 'sampling',
    board: 1,
    step: 0,
    task: 'task-0',
    result: 'match',
    keyed: true,
    help: none,
    ...patch,
  }
}

function candidate(patch: Partial<ReviewCandidate> = {}): ReviewCandidate {
  return {
    id: 'checkpoint:t:1:0:0',
    ref: { kind: 'checkpoint', thread: 't', board: 1, block: '0:0' },
    title: 'Solve for x.',
    tasks: ['task-0', 'task-1', 'task-2'],
    used: 0,
    variants: 2,
    ...patch,
  }
}

const at = (day: string) => dayNumber(day) * dayMs
const schedule = (records: EvidenceRecord[], today = '2026-12-20') =>
  reviewSchedule(candidate(), records, today)

describe('the review ladder', () => {
  it('steps up only on a clean success, one rung for each', () => {
    expect(reviewLadder).toEqual([1, 3, 7, 16, 35])
    const first = record({ at: at('2026-12-01'), day: '2026-12-01' })
    expect(schedule([first])).toEqual({ step: 0, due: '2026-12-02', lastSuccess: '2026-12-01' })
    const second = record({ at: at('2026-12-02'), day: '2026-12-02', task: 'task-1' })
    expect(schedule([first, second])).toEqual({ step: 1, due: '2026-12-05', lastSuccess: '2026-12-02' })
    const third = record({ at: at('2026-12-05'), day: '2026-12-05', task: 'task-2' })
    expect(schedule([first, second, third]).due).toBe('2026-12-12')
    const fourth = record({ at: at('2026-12-12'), day: '2026-12-12', task: 'task-0' })
    expect(schedule([first, second, third, fourth]).due).toBe('2026-12-28')
    const fifth = record({ at: at('2026-12-28'), day: '2026-12-28', task: 'task-1' })
    expect(schedule([first, second, third, fourth, fifth]).due).toBe('2027-02-01')
    // The last rung holds rather than growing without bound.
    const sixth = record({ at: at('2027-02-01'), day: '2027-02-01', task: 'task-2' })
    expect(schedule([first, second, third, fourth, fifth, sixth])).toMatchObject({ step: 4, due: '2027-03-08' })
  })

  it('holds the rung on a success with help, including a reference', () => {
    const first = record({ at: at('2026-12-01'), day: '2026-12-01' })
    const hinted = record({
      at: at('2026-12-02'),
      day: '2026-12-02',
      task: 'task-1',
      help: { ...none, hint: 1 },
    })
    expect(schedule([first, hinted])).toMatchObject({ step: 0, due: '2026-12-03' })
    const looked = record({
      at: at('2026-12-03'),
      day: '2026-12-03',
      task: 'task-1',
      help: { ...none, reference: true },
    })
    expect(schedule([first, hinted, looked])).toMatchObject({ step: 0, due: '2026-12-04' })
    // A later clean success still climbs, from the rung the help held.
    const clean = record({ at: at('2026-12-04'), day: '2026-12-04', task: 'task-2' })
    expect(schedule([first, hinted, looked, clean])).toMatchObject({ step: 1, due: '2026-12-07' })
  })

  it('goes back to one day on a miss or on seeing the answer', () => {
    const first = record({ at: at('2026-12-01'), day: '2026-12-01' })
    const second = record({ at: at('2026-12-02'), day: '2026-12-02', task: 'task-1' })
    const miss = record({
      at: at('2026-12-05'),
      day: '2026-12-05',
      result: 'mismatch',
      help: none,
    })
    expect(schedule([first, second, miss])).toMatchObject({ step: 0, due: '2026-12-06', lastSuccess: '2026-12-02' })
    const seen = record({
      at: at('2026-12-05'),
      day: '2026-12-05',
      result: 'revealed',
      help: { ...none, revealed: true },
    })
    expect(schedule([first, second, seen])).toMatchObject({ step: 0, due: '2026-12-06' })
  })

  it('leaves the schedule alone when the item is parked: a pause is not a failure', () => {
    const first = record({ at: at('2026-12-01'), day: '2026-12-01' })
    const parked = record({ at: at('2026-12-02'), day: '2026-12-02', result: 'parked' })
    expect(schedule([first, parked])).toMatchObject({ step: 0, due: '2026-12-02' })
  })

  it('treats an unkeyed continue as a success that cannot climb', () => {
    const first = record({ at: at('2026-12-01'), day: '2026-12-01' })
    const reviewed = record({
      at: at('2026-12-02'),
      day: '2026-12-02',
      result: 'continue',
      keyed: false,
      task: 'task-1',
    })
    expect(schedule([first, reviewed])).toMatchObject({ step: 0, due: '2026-12-03' })
  })
})

describe('retention', () => {
  it('needs a fresh variant left and a week since the item’s last success', () => {
    const success = record({ at: at('2026-12-01'), day: '2026-12-01' })
    expect(earnsRetention(candidate(), [success], at('2026-12-08'))).toBe(true)
    expect(earnsRetention(candidate(), [success], at('2026-12-07'))).toBe(false)
    expect(earnsRetention(candidate(), [], at('2026-12-08'))).toBe(false)
    // No variants left: a recall prompt can never claim retention.
    expect(earnsRetention(candidate({ used: 2 }), [success], at('2026-12-08'))).toBe(false)
  })
})

describe('the day’s queue', () => {
  const today = '2026-12-20'
  const now = at(today)
  const overdue = (id: string, day: string) =>
    (() => {
      const task = 'task-' + id
      return {
        candidate: candidate({ id, tasks: [task] }),
        record: record({ at: at(day), day, task, result: 'mismatch' }),
      }
    })()

  it('serves a fresh variant when one is left and a recall prompt when not', () => {
    const fresh = candidate()
    const recall = candidate({ id: 'checkpoint:t:1:0:1', ref: { kind: 'checkpoint', thread: 't', board: 1, block: '0:1' }, used: 2 })
    const evidence = [record({ at: at('2026-12-19'), day: '2026-12-19', task: 'task-0' })]
    const plan = planReview([fresh, recall], evidence, undefined, today, now)
    expect(plan.items.map((item) => [item.id, item.kind, item.variant])).toEqual([
      ['checkpoint:t:1:0:0', 'fresh', 1],
      ['checkpoint:t:1:0:1', 'recall', undefined],
    ])
    // The next variant is the one after the ones already used, and never the seen original.
    const used = candidate({ used: 1 })
    expect(planReview([used], evidence, undefined, today, now).items[0]?.variant).toBe(2)
  })

  it('never makes an unattempted checkpoint an item', () => {
    expect(planReview([candidate()], [], undefined, today, now).items).toEqual([])
  })

  it('keeps to the ceiling and re-spreads the rest over the following days', () => {
    const items = Array.from({ length: 5 }, (_, i) => overdue('item-' + i, '2026-12-10'))
    const plan = planReview(
      items.map((item) => item.candidate),
      items.map((item) => item.record),
      undefined,
      today,
      now,
      2,
    )
    expect(reviewCeiling).toBe(12)
    expect(plan.items).toHaveLength(2)
    expect(plan.items.every((item) => item.due === '2026-12-11' && item.overdue === 9)).toBe(true)
    expect(plan.spread).toHaveLength(3)
    // Two more tomorrow, the last the day after: nothing arrives as one heap.
    expect(plan.spread.map((item) => item.due)).toEqual(['2026-12-21', '2026-12-21', '2026-12-22'])
    expect(plan.spread.every((item) => item.overdue === 0)).toBe(true)
  })

  it('hides a deferred item until its day, without changing its schedule', () => {
    const one = overdue('a', '2026-12-10')
    const two = overdue('b', '2026-12-10')
    const candidates = [one.candidate, two.candidate]
    const evidence = [one.record, two.record]
    const plan = planReview(candidates, evidence, undefined, today, now)
    expect(plan.items.map((item) => item.id)).toEqual(['a', 'b'])
    const deferred = planReview(candidates, evidence, { deferred: [{ item: 'a', until: '2026-12-22' }] }, today, now)
    expect(deferred.items.map((item) => item.id)).toEqual(['b'])
    // The ladder did not move: back after its day, the item is where it was.
    const back = planReview(candidates, evidence, { deferred: [{ item: 'a', until: '2026-12-22' }] }, '2026-12-22', at('2026-12-22'))
    expect(back.items.map((item) => [item.id, item.step, item.lastSuccess, item.due])).toEqual([
      ['b', 0, undefined, '2026-12-11'],
      ['a', 0, undefined, '2026-12-22'],
    ])
  })

  it('schedules a bank entry from its last drill on the ladder’s first rung', () => {
    const bank = (patch: Partial<ReviewCandidate> = {}) =>
      candidate({
        id: 'bank:b1',
        ref: { kind: 'bank', entry: 'b1' },
        title: 'MSE',
        tasks: [],
        used: 0,
        variants: 0,
        ...patch,
      })
    const undrilled = planReview([bank()], [], undefined, today, now).items[0]
    expect(undrilled).toMatchObject({ kind: 'recall', due: today, overdue: 0, step: 0 })
    const correct = planReview(
      [bank({ drill: { at: at('2026-12-18') + 12 * 3_600_000, outcome: 'correct' } })],
      [],
      undefined,
      today,
      now,
    ).items[0]
    expect(correct).toMatchObject({ due: '2026-12-19', overdue: 1, lastSuccess: '2026-12-18' })
    const wrong = planReview(
      [bank({ drill: { at: at('2026-12-19') + 12 * 3_600_000, outcome: 'wrong' } })],
      [],
      undefined,
      today,
      now,
    ).items[0]
    expect(wrong).toMatchObject({ due: '2026-12-20', overdue: 0 })
  })

  it('counts a day from one day to the next without a clock', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(dayNumber('1970-01-01')).toBe(0)
    expect(dayOf(at('2027-01-01') + 12 * 3_600_000)).toBe('2027-01-01')
  })
})
