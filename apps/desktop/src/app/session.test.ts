import { expect, test } from 'vitest'
import type { BankEntry, EvidenceRecord, Subject } from '../contracts'
import { sessionSummary } from './session'
import { newSubject } from './studio'

const now = 1_000_000
// The learner's own calendar: the test picks the two days it needs rather than a clock.
// Anything already stored is yesterday; anything written this visit is today.
const today = '2026-12-14' // a Monday
const yesterday = '2026-12-13'
const dayOf = (at: number) => (at >= now ? today : yesterday)

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'unverified',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

// A sixteen-hex task id, the shape the checker writes.
const task = (n: number) => n.toString(16).padStart(16, '0')

function record(over: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'e1',
    thread: 'first',
    at: 1,
    day: yesterday,
    board: 0,
    step: 0,
    task: task(1),
    result: 'match',
    keyed: true,
    help: none,
    ...over,
  }
}

function slipRecord(id: string, slip: EvidenceRecord['slip'], over: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return record({ id, result: 'mismatch', slip, ...over })
}

function subject(over: Partial<Subject> = {}): Subject {
  return { ...newSubject('s1', 'Statistics'), ...over }
}

test('a visit that changed nothing has no line, even when a review waits', () => {
  const opened = subject({ bank: [entry({ status: 'unverified' })] })
  expect(sessionSummary(opened, opened, now, dayOf)).toBeUndefined()
})

test('a confirmed entry and the next due weekday', () => {
  const before = subject({ bank: [entry()] })
  const after = subject({ bank: [entry({ status: 'confirmed', updatedAt: now })] })
  // An entry confirmed today first comes back on the ladder's next rung: tomorrow, Tuesday.
  expect(sessionSummary(before, after, now, dayOf)).toEqual({
    parts: ['1 entry confirmed'],
    nextDue: 'Tue',
  })
})

test('the parts read in order and leave out every zero', () => {
  const opened = subject({
    bank: [entry(), entry({ id: 'b2' })],
    evidence: [record({ id: 'old', task: task(1) })],
  })
  const changed = subject({
    bank: [
      entry({ status: 'confirmed', updatedAt: now }),
      entry({ id: 'b2' }),
      entry({ id: 'b3', title: 'Slope' }),
      entry({ id: 'b4', title: 'Intercept' }),
    ],
    evidence: [
      record({ id: 'old', task: task(1) }),
      // The same task again, this time this visit: one step, not two.
      record({ id: 'old-repeat', task: task(1), at: now, day: today }),
      record({ id: 'new1', task: task(2), at: now, day: today }),
      record({ id: 'new2', task: task(3), at: now, day: today }),
      slipRecord('s1', 'sign', { at: now, day: today, task: task(4) }),
      slipRecord('s2', 'sign', { at: now, day: today, task: task(5) }),
      slipRecord('s3', 'unit', { at: now, day: today, task: task(6) }),
    ],
  })
  expect(sessionSummary(opened, changed, now, dayOf)).toEqual({
    parts: ['1 entry confirmed', '2 entries added', '2 steps checked', 'Sign flipped seen 2×'],
    nextDue: 'Tue',
  })
})

test('two of a class read as two, and one is left out', () => {
  const opened = subject()
  const twice = subject({
    bank: [entry(), entry({ id: 'b2' })],
    evidence: [
      slipRecord('s1', 'constant-missing', { at: now, day: today, task: task(1) }),
      slipRecord('s2', 'constant-missing', { at: now, day: today, task: task(2) }),
    ],
  })
  expect(sessionSummary(opened, twice, now, dayOf)?.parts).toEqual([
    '2 entries added',
    'Missing + C seen 2×',
  ])
  const once = subject({ evidence: [slipRecord('s1', 'constant-missing', { at: now, day: today })] })
  expect(sessionSummary(opened, once, now, dayOf)).toBeUndefined()
})

test('a review already waiting reads as today, not a weekday', () => {
  const opened = subject({ bank: [entry({ status: 'confirmed' })] })
  const changed = subject({ bank: [entry({ status: 'confirmed' }), entry({ id: 'b2' })] })
  expect(sessionSummary(opened, changed, now, dayOf)).toEqual({
    parts: ['1 entry added'],
    nextDue: 'today',
  })
})

test('a subject with clocks off keeps the change and drops the time', () => {
  const opened = subject({ bank: [entry()] })
  const changed = subject({ bank: [entry({ status: 'confirmed', updatedAt: now })], access: { clock: false } })
  const summary = sessionSummary(opened, changed, now, dayOf)
  expect(summary?.parts).toEqual(['1 entry confirmed'])
  expect(summary?.nextDue).toBeUndefined()
})

test('the line says what changed and never judges it', () => {
  const opened = subject({ bank: [entry()] })
  const changed = subject({
    bank: [entry({ status: 'confirmed', updatedAt: now }), entry({ id: 'b2' })],
    evidence: [
      record({ id: 'new1', task: task(2), at: now, day: today }),
      slipRecord('s1', 'sign', { at: now, day: today }),
      slipRecord('s2', 'sign', { at: now, day: today }),
    ],
  })
  const line = sessionSummary(opened, changed, now, dayOf)!.parts.join(' · ')
  for (const word of ['great', 'nice', 'well done', 'streak', 'score', 'master', 'improve', 'behind']) {
    expect(line.toLowerCase()).not.toContain(word)
  }
})
