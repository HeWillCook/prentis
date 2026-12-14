import { expect, test } from 'vitest'
import { beat, blankWork, type BankEntry, type Beat, type EvidenceRecord, type Subject } from '../contracts'
import { changeMain } from './guidance'
import { sessionSummary } from './session'
import { localEntry, newSubject } from './studio'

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

// A Beat with one checkpoint, so a room can gain a review item the way the teacher adds one.
function tool(...prompts: string[]): Beat {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title: 'Linear models',
    archetype: 'synthesis',
    stages: [
      {
        id: 'solve',
        label: 'Solve on paper',
        blocks: [
          { kind: 'explain', steps: [{ say: 'A residual is the observed value minus the fitted one.' }] },
          ...prompts.map((prompt, index) => ({
            kind: 'checkpoint',
            id: 'cp' + index,
            prompt,
            answerExpr: '1',
            why: 'The line gives the fitted value, so subtract it.',
          })),
        ],
      },
    ],
  })
}

// The same Beat with one more explain block at the start: the checkpoint keeps its place in
// the room and its block id, but its position inside the stage shifts.
function insertExplain(work: Beat): Beat {
  const [stage, ...stages] = work.stages
  return beat.parse({
    ...work,
    stages: [
      {
        ...stage!,
        blocks: [{ kind: 'explain', steps: [{ say: 'One more idea before the question.' }] }, ...stage!.blocks],
      },
      ...stages,
    ],
  })
}

// A subject whose second entry is a Beat board, so its checkpoints are review candidates.
function board(work: Beat, records: EvidenceRecord[] = []): Subject {
  const data = changeMain(newSubject('s1', 'Statistics'), {
    entries: [
      localEntry(),
      { ...localEntry(work), topicId: 'original-0', work: { ...blankWork, beat: { stage: 0 } } },
    ],
    current: 1,
  })
  return { ...data, evidence: records }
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

test('the four facts read in order and leave out every zero', () => {
  const opened: Subject = {
    ...board(tool('Find the residual for x = 2.'), [record({ id: 'old', task: task(1) })]),
    bank: [entry(), entry({ id: 'b2' })],
  }
  const changed: Subject = {
    ...board(tool('Find the residual for x = 2.', 'Find the residual for x = 3.'), [
      record({ id: 'old', task: task(1) }),
      slipRecord('s1', 'sign', { at: now, day: today, task: task(4) }),
      slipRecord('s2', 'sign', { at: now, day: today, task: task(5) }),
      slipRecord('s3', 'unit', { at: now, day: today, task: task(6) }),
    ]),
    bank: [
      entry({ status: 'confirmed', updatedAt: now }),
      entry({ id: 'b2' }),
      entry({ id: 'b3', title: 'Slope' }),
    ],
  }
  const summary = sessionSummary(opened, changed, now, dayOf)
  expect(summary?.parts).toEqual(['1 entry confirmed', '1 item added to review', 'Sign flipped seen 2×'])
})

test('a block inserted before a checkpoint is not an item added to review', () => {
  const opened = board(tool('Find the residual for x = 2.'))
  const moved = board(insertExplain(tool('Find the residual for x = 2.')))
  // Same checkpoint, new position inside its stage: the visit added nothing.
  expect(sessionSummary(opened, moved, now, dayOf)).toBeUndefined()
})

test('one entry added and confirmed in the same visit counts as confirmed, not twice', () => {
  const opened = subject()
  const changed = subject({ bank: [entry({ status: 'confirmed', updatedAt: now })] })
  expect(sessionSummary(opened, changed, now, dayOf)?.parts).toEqual(['1 entry confirmed'])
})

test('a confirm taken back with Undo counts nothing', () => {
  const opened = subject({ bank: [entry(), entry({ id: 'b2' })] })
  const changed = subject({
    // The first was confirmed and undone, so it is unverified again; only the second stands.
    bank: [entry({ updatedAt: now }), entry({ id: 'b2', status: 'confirmed', updatedAt: now })],
  })
  expect(sessionSummary(opened, changed, now, dayOf)?.parts).toEqual(['1 entry confirmed'])
})

test('two of a class read as two, and one is left out', () => {
  const opened = subject()
  const twice = subject({
    evidence: [
      slipRecord('s1', 'constant-missing', { at: now, day: today, task: task(1) }),
      slipRecord('s2', 'constant-missing', { at: now, day: today, task: task(2) }),
    ],
  })
  expect(sessionSummary(opened, twice, now, dayOf)?.parts).toEqual(['Missing + C seen 2×'])
  const once = subject({ evidence: [slipRecord('s1', 'constant-missing', { at: now, day: today })] })
  expect(sessionSummary(opened, once, now, dayOf)).toBeUndefined()
})

test('pressing Check twice on one wrong answer is one task, not two slips', () => {
  const opened = subject()
  const twice = subject({
    evidence: [
      slipRecord('s1', 'sign', { at: now, day: today, task: task(1) }),
      // The same unchanged answer checked again writes a second record for the same task.
      slipRecord('s2', 'sign', { at: now, day: today, task: task(1) }),
    ],
  })
  expect(sessionSummary(opened, twice, now, dayOf)).toBeUndefined()
})

test('a disputed key’s slips are not counted', () => {
  const opened = subject()
  const disputed: Subject = {
    ...subject({
      evidence: [
        slipRecord('s1', 'sign', { at: now, day: today, task: task(1) }),
        slipRecord('s2', 'sign', { at: now, day: today, task: task(2) }),
      ],
    }),
    keyDisputes: [
      { id: 'd1', task: task(1), at: now, day: today },
      { id: 'd2', task: task(2), at: now, day: today },
    ],
  }
  expect(sessionSummary(opened, disputed, now, dayOf)).toBeUndefined()
})

test('a review already waiting reads as today, not a weekday', () => {
  const opened = subject({ bank: [entry({ status: 'confirmed' })] })
  // The confirmed entry was never drilled, so its first drill was due the day after it was
  // confirmed — yesterday's day is here, so the line says today rather than inventing a day.
  const changed: Subject = {
    ...subject({ bank: [entry({ status: 'confirmed' })] }),
    evidence: [
      slipRecord('s1', 'sign', { at: now, day: today, task: task(1) }),
      slipRecord('s2', 'sign', { at: now, day: today, task: task(2) }),
    ],
  }
  expect(sessionSummary(opened, changed, now, dayOf)).toEqual({
    parts: ['Sign flipped seen 2×'],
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

test('a full evidence tail of 4,000 records still counts only this visit', () => {
  const old = Array.from({ length: 4000 }, (_, i) =>
    slipRecord('old' + i, 'sign', { task: task(100 + i), at: 1, day: yesterday }),
  )
  const opened = subject({ evidence: old })
  const changed = subject({
    evidence: [
      // The two oldest fell off the 4,000-record tail, so the newest are all that remain.
      ...old.slice(2),
      slipRecord('new1', 'sign', { at: now, day: today, task: task(1) }),
      slipRecord('new2', 'sign', { at: now, day: today, task: task(2) }),
    ],
  })
  const summary = sessionSummary(opened, changed, now, dayOf)
  expect(summary?.parts).toEqual(['Sign flipped seen 2×'])
})

test('the line says what changed and never judges it', () => {
  const opened = subject({ bank: [entry()] })
  const changed: Subject = {
    ...subject({
      bank: [entry({ status: 'confirmed', updatedAt: now }), entry({ id: 'b2' })],
      evidence: [
        slipRecord('s1', 'sign', { at: now, day: today, task: task(1) }),
        slipRecord('s2', 'sign', { at: now, day: today, task: task(2) }),
      ],
    }),
  }
  const line = sessionSummary(opened, changed, now, dayOf)!.parts.join(' · ')
  for (const word of ['great', 'nice', 'well done', 'streak', 'score', 'master', 'improve', 'behind']) {
    expect(line.toLowerCase()).not.toContain(word)
  }
})
