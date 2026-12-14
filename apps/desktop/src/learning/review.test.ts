import { describe, expect, it } from 'vitest'
import type { EvidenceRecord } from '../contracts'
import {
  addDays,
  dayNumber,
  earnsRetention,
  nextDue,
  planReview,
  reviewCeiling,
  reviewLadder,
  type ReviewCandidate,
} from './review'

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
const dayMs = 86_400_000
const hourMs = 3_600_000
let n = 0

// Noon UTC on the named day, without a clock: portable code has no Date.
const nowAt = (day: string) => dayNumber(day) * dayMs + 12 * hourMs
const utcDayOf = (at: number) => addDays('1970-01-01', Math.floor(at / dayMs))
const dayOfOffset = (hours: number) => (at: number) =>
  addDays('1970-01-01', Math.floor((at + hours * hourMs) / dayMs))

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
    prompts: ['Solve for x.', 'Solve for y.', 'Solve for z.'],
    tasks: ['task-0', 'task-1', 'task-2'],
    variants: 2,
    stage: 0,
    ...patch,
  }
}

function bankCandidate(patch: Partial<ReviewCandidate> = {}): ReviewCandidate {
  return {
    id: 'bank:b1',
    ref: { kind: 'bank', entry: 'b1' },
    title: 'MSE',
    prompts: ['MSE'],
    tasks: [],
    variants: 0,
    confirmedAt: nowAt('2026-12-19'),
    ...patch,
  }
}

const schedule = (records: EvidenceRecord[], today = '2027-06-01') =>
  planReview([candidate()], records, undefined, today, nowAt(today), utcDayOf).items[0]!

describe('the review ladder', () => {
  it('steps up only on a clean success, one rung for each', () => {
    expect(reviewLadder).toEqual([1, 3, 7, 16, 35])
    const first = record({ at: nowAt('2026-12-01'), day: '2026-12-01' })
    expect(schedule([first])).toMatchObject({ step: 0, due: '2026-12-02', lastSuccess: '2026-12-01' })
    const second = record({ at: nowAt('2026-12-02'), day: '2026-12-02', task: 'task-1' })
    expect(schedule([first, second])).toMatchObject({ step: 1, due: '2026-12-05', lastSuccess: '2026-12-02' })
    const third = record({ at: nowAt('2026-12-05'), day: '2026-12-05', task: 'task-2' })
    expect(schedule([first, second, third]).due).toBe('2026-12-12')
    const fourth = record({ at: nowAt('2026-12-12'), day: '2026-12-12', task: 'task-0' })
    expect(schedule([first, second, third, fourth]).due).toBe('2026-12-28')
    const fifth = record({ at: nowAt('2026-12-28'), day: '2026-12-28', task: 'task-1' })
    expect(schedule([first, second, third, fourth, fifth]).due).toBe('2027-02-01')
    // The last rung holds rather than growing without bound.
    const sixth = record({ at: nowAt('2027-02-01'), day: '2027-02-01', task: 'task-2' })
    expect(schedule([first, second, third, fourth, fifth, sixth])).toMatchObject({ step: 4, due: '2027-03-08' })
  })

  it('holds the rung on a success with help, including a reference', () => {
    const first = record({ at: nowAt('2026-12-01'), day: '2026-12-01' })
    const hinted = record({
      at: nowAt('2026-12-02'),
      day: '2026-12-02',
      task: 'task-1',
      help: { ...none, hint: 1 },
    })
    expect(schedule([first, hinted])).toMatchObject({ step: 0, due: '2026-12-03' })
    const looked = record({
      at: nowAt('2026-12-03'),
      day: '2026-12-03',
      task: 'task-1',
      help: { ...none, reference: true },
    })
    expect(schedule([first, hinted, looked])).toMatchObject({ step: 0, due: '2026-12-04' })
    // A later clean success still climbs, from the rung the help held.
    const clean = record({ at: nowAt('2026-12-04'), day: '2026-12-04', task: 'task-2' })
    expect(schedule([first, hinted, looked, clean])).toMatchObject({ step: 1, due: '2026-12-07' })
  })

  it('goes back to one day on a miss or on seeing the answer', () => {
    const first = record({ at: nowAt('2026-12-01'), day: '2026-12-01' })
    const second = record({ at: nowAt('2026-12-02'), day: '2026-12-02', task: 'task-1' })
    const miss = record({
      at: nowAt('2026-12-05'),
      day: '2026-12-05',
      result: 'mismatch',
      help: none,
    })
    expect(schedule([first, second, miss])).toMatchObject({ step: 0, due: '2026-12-06', lastSuccess: '2026-12-02' })
    const seen = record({
      at: nowAt('2026-12-05'),
      day: '2026-12-05',
      result: 'revealed',
      help: { ...none, revealed: true },
    })
    expect(schedule([first, second, seen])).toMatchObject({ step: 0, due: '2026-12-06' })
  })

  it('leaves the schedule alone when the item is parked: a pause is not a failure', () => {
    const first = record({ at: nowAt('2026-12-01'), day: '2026-12-01' })
    const parked = record({ at: nowAt('2026-12-02'), day: '2026-12-02', result: 'parked' })
    expect(schedule([first, parked])).toMatchObject({ step: 0, due: '2026-12-02' })
  })

  it('treats an unkeyed continue as a success that cannot climb', () => {
    const first = record({ at: nowAt('2026-12-01'), day: '2026-12-01' })
    const reviewed = record({
      at: nowAt('2026-12-02'),
      day: '2026-12-02',
      result: 'continue',
      keyed: false,
      task: 'task-1',
    })
    expect(schedule([first, reviewed])).toMatchObject({ step: 0, due: '2026-12-03' })
  })
})

describe('retention', () => {
  it('needs a fresh variant served and a week since the item’s last success', () => {
    const success = record({ at: nowAt('2026-12-01'), day: '2026-12-01' })
    expect(earnsRetention(candidate(), [success], nowAt('2026-12-08'), 1)).toBe(true)
    expect(earnsRetention(candidate(), [success], nowAt('2026-12-07'), 1)).toBe(false)
    expect(earnsRetention(candidate(), [], nowAt('2026-12-08'), 1)).toBe(false)
    // A recall prompt serves no variant, so it can never claim retention.
    expect(earnsRetention(candidate(), [success], nowAt('2026-12-08'), undefined)).toBe(false)
    expect(earnsRetention(candidate({ variants: 0 }), [success], nowAt('2026-12-08'), 1)).toBe(false)
    expect(earnsRetention(candidate(), [success], nowAt('2026-12-08'), 3)).toBe(false)
  })

  it('needs a quiet week: an attempt on any variant since breaks it', () => {
    const cleanOne = record({ at: nowAt('2026-12-01'), day: '2026-12-01', task: 'task-0' })
    // Clean variant 1 on day 1, a learner-reported miss on variant 2 on day 9, clean
    // variant 3 on day 10: the success is nine days old, but the week was not quiet.
    const missTwo = record({
      at: nowAt('2026-12-09'),
      day: '2026-12-09',
      task: 'task-1',
      result: 'mismatch',
      keyed: false,
    })
    expect(earnsRetention(candidate({ variants: 3 }), [cleanOne, missTwo], nowAt('2026-12-10'), 3)).toBe(false)
    // A fresh variant a week after the last success, with nothing in between, is retention.
    expect(earnsRetention(candidate(), [cleanOne], nowAt('2026-12-08'), 2)).toBe(true)
    // A park is a pause, not an attempt, so it does not break the quiet week.
    const parked = record({ at: nowAt('2026-12-05'), day: '2026-12-05', task: 'task-1', result: 'parked' })
    expect(earnsRetention(candidate(), [cleanOne, parked], nowAt('2026-12-08'), 2)).toBe(true)
  })

  it('starts the clock only from a keyed success, though help is allowed there', () => {
    // An unkeyed continue is a reviewed answer, not a local check the learner passed.
    const reviewed = record({
      at: nowAt('2026-12-01'),
      day: '2026-12-01',
      task: 'task-0',
      result: 'continue',
      keyed: false,
    })
    expect(earnsRetention(candidate(), [reviewed], nowAt('2026-12-09'), 2)).toBe(false)
    // An unkeyed match is not a keyed one either.
    expect(earnsRetention(candidate(), [{ ...reviewed, result: 'match' }], nowAt('2026-12-09'), 2)).toBe(false)
    // A keyed success with a hint anchors the week: the ladder already held that helped
    // success, and the attempt being written is the one that has to be clean.
    const hinted = record({ at: nowAt('2026-12-01'), day: '2026-12-01', help: { ...none, hint: 2 } })
    expect(earnsRetention(candidate(), [hinted], nowAt('2026-12-08'), 2)).toBe(true)
  })
})

describe('the day’s queue', () => {
  const today = '2026-12-20'
  const now = nowAt(today)
  const overdue = (id: string, day: string) =>
    (() => {
      const task = 'task-' + id
      return {
        candidate: candidate({ id, tasks: [task], prompts: ['Solve for x.'], variants: 0 }),
        record: record({ at: nowAt(day), day, task, result: 'mismatch' }),
      }
    })()

  it('serves the first unused variant, then a recall prompt once every variant is used', () => {
    const fresh = candidate()
    const evidence = [record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-0' })]
    const plan = planReview([fresh], evidence, undefined, today, now, utcDayOf)
    expect(plan.items[0]).toMatchObject({ kind: 'fresh', variant: 1, title: 'Solve for y.' })
    // Variant 1 was tried (even if seen), so the next cycle serves variant 2.
    const tried = record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-1', result: 'revealed', help: { ...none, revealed: true } })
    expect(planReview([fresh], [...evidence, tried], undefined, today, now, utcDayOf).items[0]).toMatchObject({
      kind: 'fresh',
      variant: 2,
      title: 'Solve for z.',
    })
    // Every variant used: a labelled recall prompt on the block's own prompt.
    const all = record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-2' })
    const later = '2027-01-10'
    const recalled = planReview([fresh], [...evidence, tried, all], undefined, later, nowAt(later), utcDayOf).items[0]!
    expect(recalled).toMatchObject({ kind: 'recall', title: 'Solve for x.' })
    expect(recalled.variant).toBeUndefined()
  })

  it('never makes an unattempted checkpoint an item', () => {
    expect(planReview([candidate()], [], undefined, today, now, utcDayOf).items).toEqual([])
  })

  it('spends a variant whose record no longer counts as evidence', () => {
    const base = record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-0' })
    const frozen = record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-1' })
    const plan = planReview([candidate()], [base], undefined, today, now, utcDayOf, 12, [base, frozen])
    expect(plan.items[0]).toMatchObject({ kind: 'fresh', variant: 2, title: 'Solve for z.' })
  })

  it('keeps to the ceiling and counts the rest as an honest backlog', () => {
    const items = Array.from({ length: 5 }, (_, i) => overdue('item-' + i, '2026-12-10'))
    const plan = planReview(
      items.map((item) => item.candidate),
      items.map((item) => item.record),
      undefined,
      today,
      now,
      utcDayOf,
      2,
    )
    expect(reviewCeiling).toBe(12)
    expect(plan.items).toHaveLength(2)
    expect(plan.items.every((item) => item.due === '2026-12-11' && item.overdue === 9)).toBe(true)
    expect(plan.backlog).toBe(5)
    expect(plan.ceiling).toBe(2)
  })

  it('hides a deferred item until its day, without changing its schedule', () => {
    const one = overdue('a', '2026-12-10')
    const two = overdue('b', '2026-12-10')
    const candidates = [one.candidate, two.candidate]
    const evidence = [one.record, two.record]
    const plan = planReview(candidates, evidence, undefined, today, now, utcDayOf)
    expect(plan.items.map((item) => item.id)).toEqual(['a', 'b'])
    const deferred = planReview(candidates, evidence, { deferred: [{ item: 'a', until: '2026-12-22' }] }, today, now, utcDayOf)
    expect(deferred.items.map((item) => item.id)).toEqual(['b'])
    // The ladder did not move: back after its day, the item is where it was.
    const back = planReview(
      candidates,
      evidence,
      { deferred: [{ item: 'a', until: '2026-12-22' }] },
      '2026-12-22',
      nowAt('2026-12-22'),
      utcDayOf,
    )
    expect(back.items.map((item) => [item.id, item.step, item.lastSuccess, item.due])).toEqual([
      ['b', 0, undefined, '2026-12-11'],
      ['a', 0, undefined, '2026-12-22'],
    ])
  })

  it('schedules a bank entry from its drill step on the ladder', () => {
    const undrilled = planReview([bankCandidate()], [], undefined, today, now, utcDayOf).items[0]
    expect(undrilled).toMatchObject({ kind: 'recall', due: today, overdue: 0, step: 0 })
    const correct = planReview(
      [bankCandidate({ drill: { at: nowAt('2026-12-18'), outcome: 'correct' } })],
      [],
      undefined,
      today,
      now,
      utcDayOf,
    ).items[0]
    expect(correct).toMatchObject({ due: '2026-12-19', overdue: 1, lastSuccess: '2026-12-18' })
    const wrong = planReview(
      [bankCandidate({ drill: { at: nowAt('2026-12-19'), outcome: 'wrong' } })],
      [],
      undefined,
      today,
      now,
      utcDayOf,
    ).items[0]
    expect(wrong).toMatchObject({ due: '2026-12-20', overdue: 0 })
    // A drilled entry keeps the rung its own drills reached: 16 days from step 3.
    const climbed = planReview(
      [bankCandidate({ drill: { at: nowAt('2026-12-18'), outcome: 'correct', step: 3 } })],
      [],
      undefined,
      '2027-01-10',
      nowAt('2027-01-10'),
      utcDayOf,
    ).items[0]
    expect(climbed).toMatchObject({ due: '2027-01-03', step: 3, lastSuccess: '2026-12-18' })
  })

  it('does not arrive with every never-drilled entry on the day it was confirmed', () => {
    const sameDay = bankCandidate({ confirmedAt: nowAt('2026-12-20') })
    expect(planReview([sameDay], [], undefined, today, now, utcDayOf).items).toEqual([])
  })

  it('reads a drill’s day in the learner’s own timezone, not UTC', () => {
    const east = dayOfOffset(9)
    const west = dayOfOffset(-5)
    // 07:00 on Dec 15 in UTC+9 is 22:00 Dec 14 UTC.
    const eastDrill = bankCandidate({
      drill: { at: nowAt('2026-12-14') + 10 * hourMs, outcome: 'correct' },
    })
    expect(
      planReview([eastDrill], [], undefined, '2026-12-16', nowAt('2026-12-16') + 3 * hourMs, east).items[0]?.due,
    ).toBe('2026-12-16')
    // 20:00 on Dec 14 in UTC−5 is 01:00 Dec 15 UTC.
    const westDrill = bankCandidate({
      drill: { at: nowAt('2026-12-15') - 11 * hourMs, outcome: 'correct' },
    })
    expect(
      planReview([westDrill], [], undefined, '2026-12-15', nowAt('2026-12-15') + 10 * hourMs, west).items[0]?.due,
    ).toBe('2026-12-15')
  })

  it('serves Beat items first and gives the bank at most half a day', () => {
    const beats = Array.from({ length: 4 }, (_, i) =>
      candidate({
        id: `checkpoint:t:${i}:0:0`,
        ref: { kind: 'checkpoint', thread: 't', board: i, block: '0:0' },
        title: 'Beat ' + i,
        prompts: ['Beat ' + i],
        tasks: ['beat-' + i],
        variants: 0,
      }),
    )
    const beatRecords = beats.map((_, i) =>
      record({ task: 'beat-' + i, at: nowAt('2026-12-19'), day: '2026-12-19' }),
    )
    const banks = Array.from({ length: 20 }, (_, i) =>
      bankCandidate({ id: `bank:b${i}`, ref: { kind: 'bank', entry: `b${i}` } }),
    )
    const plan = planReview([...beats, ...banks], beatRecords, undefined, today, now, utcDayOf, 6)
    expect(plan.items.slice(0, 4).map((item) => item.id)).toEqual(beats.map((item) => item.id))
    expect(plan.items.filter((item) => item.ref.kind === 'bank')).toHaveLength(2)
    expect(plan.backlog).toBe(24)
    // No Beat items left: the bank may use the whole day.
    expect(planReview(banks, [], undefined, today, now, utcDayOf, 6).items).toHaveLength(6)
  })

  it('puts a bank entry missed last time before one recalled', () => {
    const missed = bankCandidate({
      id: 'bank:miss',
      ref: { kind: 'bank', entry: 'miss' },
      drill: { at: nowAt('2026-12-19'), outcome: 'wrong' },
    })
    const recalled = bankCandidate({
      id: 'bank:ok',
      ref: { kind: 'bank', entry: 'ok' },
      drill: { at: nowAt('2026-12-19'), outcome: 'correct' },
    })
    const plan = planReview([recalled, missed], [], undefined, today, now, utcDayOf)
    expect(plan.items.map((item) => item.id)).toEqual(['bank:miss', 'bank:ok'])
  })

  it('counts a day from one day to the next without a clock', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })
})

describe('the next due day', () => {
  const today = '2026-12-20'
  const now = nowAt(today)

  it('names the soonest scheduled day, and the day itself while an item waits', () => {
    const missed = record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-0', result: 'mismatch' })
    // A miss yesterday comes back today, so the queue is not waiting on a later day.
    expect(nextDue([candidate()], [missed], undefined, today, now, utcDayOf)).toBe(today)
    // A clean success two days ago on the first rung was due yesterday.
    const clean = record({ at: nowAt('2026-12-18'), day: '2026-12-18', task: 'task-0' })
    expect(nextDue([candidate()], [clean], undefined, today, now, utcDayOf)).toBe('2026-12-19')
    // The soonest of several, not simply the first candidate in the list.
    const early = record({ at: nowAt('2026-12-17'), day: '2026-12-17', task: 'task-9', result: 'mismatch' })
    const other = candidate({ id: 'checkpoint:t:2:0:0', tasks: ['task-9'] })
    expect(nextDue([candidate(), other], [clean, early], undefined, today, now, utcDayOf)).toBe('2026-12-18')
  })

  it('schedules a never-drilled bank entry from its own confirmed day, not a far day', () => {
    const entry = bankCandidate({ confirmedAt: nowAt('2026-12-19') })
    expect(nextDue([entry], [], undefined, today, now, utcDayOf)).toBe(today)
    // The far day the planner used to be asked with is never this answer.
    expect(dayNumber(nextDue([entry], [], undefined, today, now, utcDayOf)!)).toBeLessThan(
      dayNumber(addDays(today, 3650)),
    )
  })

  it('leaves a parked-only candidate unscheduled instead of naming a day', () => {
    const parked = record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-0', result: 'parked' })
    expect(nextDue([candidate()], [parked], undefined, today, now, utcDayOf)).toBeUndefined()
    expect(nextDue([candidate()], [], undefined, today, now, utcDayOf)).toBeUndefined()
  })

  it('keeps a later deferral without moving the schedule', () => {
    const missed = record({ at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-0', result: 'mismatch' })
    const deferred = nextDue(
      [candidate()],
      [missed],
      { deferred: [{ item: 'checkpoint:t:1:0:0', until: '2026-12-24' }] },
      today,
      now,
      utcDayOf,
    )
    expect(deferred).toBe('2026-12-24')
  })

  it('reads the soonest day in one pass over a large evidence set', () => {
    const many = Array.from({ length: 4000 }, (_, i) =>
      record({ id: 'e' + i, task: 'task-' + i, at: nowAt('2026-12-01'), day: '2026-12-01', result: 'parked' }),
    )
    const first = record({ id: 'last', at: nowAt('2026-12-19'), day: '2026-12-19', task: 'task-0', result: 'mismatch' })
    expect(nextDue([candidate()], [...many, first], undefined, today, now, utcDayOf)).toBe(today)
  })
})
