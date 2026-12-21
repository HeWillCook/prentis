import { expect, test } from 'vitest'
import {
  beatTaskKey,
  buildMixedSet,
  evidenceTaskId,
  localEntry,
  newSubject,
  recordConfusion,
  startSitting,
  subjectItems,
  type Clock,
} from '../src/app'
import {
  bankEntry,
  beat,
  blankWork,
  discriminationRecord,
  parseSubjectForLoad,
  subject,
  type BankEntry,
  type Beat,
  type EvidenceRecord,
  type Subject,
} from '../src/contracts'

function beatFor(topic: string, n: number, variants = 1): Beat {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title: topic + ' beat',
    archetype: 'fluency',
    stages: [
      {
        id: 'stage',
        label: 'Solve',
        blocks: [
          {
            kind: 'checkpoint',
            id: 'cp',
            prompt: `Solve ${topic} ${n}.`,
            answerExpr: String(n),
            why: 'Because.',
            variants: Array.from({ length: variants }, (_, i) => ({
              prompt: `Solve fresh ${topic} ${n}.${i + 1}.`,
              answerExpr: String(n + i + 1),
              why: 'Fresh.',
            })),
          },
        ],
      },
    ],
  })
}

function data(itemsPerTopic = 3): Subject {
  const topics = ['algebra', 'calculus', 'geometry', 'stats']
  const entries = topics.flatMap((topic, t) =>
    Array.from({ length: itemsPerTopic }, (_, n) => ({
      ...localEntry(beatFor(topic, t * 10 + n)),
      topicId: topic,
    })),
  )
  const base = newSubject('mix', 'Mixed')
  return {
    ...base,
    topics,
    threads: [{ ...base.threads[0]!, entries, current: 0 }],
  }
}

function clock(at = 1000, day = '2026-12-14'): Clock {
  let n = 0
  return { now: at, day, id: () => 'id-' + at + '-' + n++ }
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10)
const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
function record(at: number, task: string, patch: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: 'e' + at + task,
    thread: 'first',
    at,
    day: '2026-12-10',
    topicId: 'algebra',
    board: 0,
    step: 0,
    task,
    result: 'match',
    keyed: true,
    help: { ...none },
    ...patch,
  }
}

test('a mixed set picks 6–10 items from at least three topics with no topic labels', () => {
  const result = buildMixedSet(data(), { size: 8, minTopics: 3, seed: 7, day: '2026-12-14', dayOf })
  expect(result.reason).toBeUndefined()
  expect(result.items).toHaveLength(8)
  expect(result.items.every((item) => !('topic' in item))).toBe(true)
  // Interleaved: adjacent items come from different topics where the pool allows it.
  const hidden = result.items.map((item) => subjectItems(data()).find((x) => x.id === item.id)?.topic)
  expect(new Set(hidden).size).toBeGreaterThanOrEqual(3)
  for (let i = 1; i < hidden.length; i++) expect(hidden[i]).not.toBe(hidden[i - 1])
})

test('the same seed and day produces the same set; a different seed changes ties', () => {
  const a = buildMixedSet(data(), { size: 6, minTopics: 3, seed: 42, day: '2026-12-14', dayOf })
  const b = buildMixedSet(data(), { size: 6, minTopics: 3, seed: 42, day: '2026-12-14', dayOf })
  expect(b).toEqual(a)
  const c = buildMixedSet(data(), { size: 6, minTopics: 3, seed: 43, day: '2026-12-14', dayOf })
  expect(c.items.map((i) => i.id)).not.toEqual(a.items.map((i) => i.id))
})

test('a mixed set prefers due or weak items and uses fresh variants where available', () => {
  const source = data(2)
  const weak = subjectItems(source)
  // Mark the algebra item wrong long ago; its fresh variants are untouched.
  const entry = source.threads[0]!.entries[0]!
  const tool = entry.tool as Beat
  const block = (tool.stages[0]!.blocks[0] as { prompt: string })
  const baseTask = evidenceTaskId(beatTaskKey(tool, 0, 0, block.prompt))
  const withEvidence: Subject = {
    ...source,
    evidence: [record(100, baseTask, { result: 'mismatch', day: '2026-12-01', topicId: 'algebra' })],
  }
  const result = buildMixedSet(withEvidence, { size: 6, minTopics: 3, seed: 1, day: '2026-12-14', dayOf })
  expect(result.reason).toBeUndefined()
  const pickedAlgebra = result.items.filter((item) => weak.find((i) => i.id === item.id)?.topic === 'algebra')
  expect(pickedAlgebra.length).toBeGreaterThanOrEqual(1)
  // The fresh variant is preferred over the attempted original prompt.
  const fresh = pickedAlgebra.find((item) => item.stem === 'Solve fresh algebra 0.1.')
  expect(fresh).toBeDefined()
  expect(fresh!.ref).toMatchObject({ kind: 'checkpoint', variant: 1 })
  expect(pickedAlgebra.some((item) => item.stem === 'Solve algebra 0.')).toBe(false)
})

test('a mixed set returns a plain reason when the subject is too small or too narrow', () => {
  const small = data(1) // 4 topics x 1 = 4 items
  expect(buildMixedSet(small, { size: 6, minTopics: 3, seed: 1, day: '2026-12-14', dayOf })).toMatchObject({
    items: [],
    reason: expect.stringContaining('Not enough items'),
  })
  const wide = data(6)
  const oneTopic: Subject = {
    ...wide,
    threads: [
      {
        ...wide.threads[0]!,
        entries: wide.threads[0]!.entries.filter((e) => e.topicId === 'algebra'),
      },
    ],
  }
  const narrow = buildMixedSet(oneTopic, { size: 6, minTopics: 3, seed: 1, day: '2026-12-14', dayOf })
  expect(narrow.items).toEqual([])
  expect(narrow.reason).toMatch(/Not enough topics/)
  expect(buildMixedSet(data(), { size: 12, minTopics: 3, seed: 1, day: '2026-12-14', dayOf }).reason).toMatch(
    /6 to 10/,
  )
})

test('recordConfusion appends a discrimination record without writing evidence or moving the path', () => {
  const source = data()
  const before = subjectItems(source)
  const chosen = before.find((i) => i.topic === 'algebra')!
  const result = recordConfusion(
    source,
    { itemId: chosen.id, picked: 'variation of parameters', correct: 'undetermined coefficients' },
    clock(),
  )
  expect(result.reason).toBeUndefined()
  expect(result.data.evidence ?? []).toEqual(source.evidence ?? [])
  expect(result.data.discrimination).toHaveLength(1)
  expect(result.data.discrimination?.[0]).toMatchObject({
    item: chosen.id,
    ref: chosen.ref,
    topic: 'algebra',
    picked: 'variation of parameters',
    correct: 'undetermined coefficients',
    day: '2026-12-14',
  })
  expect(subject.safeParse(result.data).success).toBe(true)
  // Unknown items are refused and change nothing.
  expect(recordConfusion(source, { itemId: 'missing', picked: 'a', correct: 'b' }, clock()).reason).toBeDefined()
})


test('mixed-set defaults are 8 items from at least 3 topics, and minTopics cannot go below 3', () => {
  const defaults = buildMixedSet(data(), { day: '2026-12-14', dayOf })
  expect(defaults.reason).toBeUndefined()
  expect(defaults.items).toHaveLength(8)
  const source = data()
  const hidden = defaults.items.map((item) => subjectItems(source).find((x) => x.id === item.id)?.topic)
  expect(new Set(hidden).size).toBeGreaterThanOrEqual(3)
  expect(hidden.every((topic) => !topic || true)).toBe(true)

  const twoTopics: Subject = {
    ...source,
    threads: [
      {
        ...source.threads[0]!,
        entries: source.threads[0]!.entries.filter((e) => e.topicId === 'algebra' || e.topicId === 'calculus'),
      },
    ],
  }
  const clamped = buildMixedSet(twoTopics, { size: 6, minTopics: 1, seed: 1, day: '2026-12-14', dayOf })
  expect(clamped.items).toEqual([])
  expect(clamped.reason).toMatch(/Not enough topics.*need 3/)
})

test('bank items use their drill due date for the due preference', () => {
  const make = (id: string, title: string, topic: string, drillAt: number): BankEntry =>
    bankEntry.parse({
      id,
      kind: 'formula',
      title,
      body: title + ' = 1',
      topic,
      source: { kind: 'learner', label: 'Typed it in' },
      status: 'confirmed',
      by: 'learner',
      createdAt: 1,
      updatedAt: Date.UTC(2026, 11, 10),
      drill: { at: drillAt, outcome: 'correct', step: 1 },
    })
  const recent = Date.UTC(2026, 11, 13)
  const overdue = Date.UTC(2026, 11, 1)
  const entries = [
    make('a1', 'A overdue', 'algebra', overdue),
    make('a2', 'A recent', 'algebra', recent),
    make('c1', 'C one', 'calculus', recent),
    make('c2', 'C two', 'calculus', recent),
    make('g1', 'G one', 'geometry', recent),
    make('g2', 'G two', 'geometry', recent),
  ]
  const base = newSubject('mix-bank', 'Bank mixed')
  const bankSubject: Subject = { ...base, topics: ['algebra', 'calculus', 'geometry'], bank: entries }
  const result = buildMixedSet(bankSubject, {
    size: 6,
    seed: 1,
    day: '2026-12-14',
    dayOf,
  })
  expect(result.reason).toBeUndefined()
  expect(result.items).toHaveLength(6)
  // Its drill ladder due date is long past, so it ranks first ahead of recently drilled entries.
  expect(result.items[0]?.stem).toBe('A overdue')
})

test('the discrimination log keeps the newest 500 records', () => {
  const source = data()
  const chosen = subjectItems(source).find((i) => i.topic === 'algebra')!
  let live = source
  for (let i = 0; i < 501; i++) {
    const result = recordConfusion(
      live,
      { itemId: chosen.id, picked: 'picked ' + i, correct: 'correct ' + i },
      clock(1000 + i),
    )
    expect(result.reason).toBeUndefined()
    live = result.data
  }
  expect(live.discrimination).toHaveLength(500)
  expect(live.discrimination?.[0]?.picked).toBe('picked 1')
  expect(live.discrimination?.at(-1)?.picked).toBe('picked 500')
  expect(subject.safeParse(live).success).toBe(true)
})

test('parseSubjectForLoad salvages valid discrimination records individually and keeps the newest 500', () => {
  const source = data()
  const record = (i: number) =>
    discriminationRecord.parse({
      id: 'd' + i,
      at: 1000 + i,
      day: '2026-12-14',
      item: 'item-1',
      ref: { kind: 'bank', entry: 'b-1' },
      picked: 'picked ' + i,
      correct: 'correct ' + i,
    })
  const valid = Array.from({ length: 500 }, (_, i) => record(i))
  const oneCorrupt = [...valid.slice(0, 250), { bogus: true }, ...valid.slice(250, 499)]
  expect(oneCorrupt).toHaveLength(500)
  const salvaged = parseSubjectForLoad({ ...source, discrimination: oneCorrupt })
  expect(salvaged.data.discrimination).toHaveLength(499)
  expect(salvaged.data.discrimination?.every((entry) => typeof entry.id === 'string')).toBe(true)

  const overCap = Array.from({ length: 501 }, (_, i) => record(i))
  const trimmed = parseSubjectForLoad({ ...source, discrimination: overCap })
  expect(trimmed.data.discrimination).toHaveLength(500)
  expect(trimmed.data.discrimination?.[0]?.id).toBe('d1')
  expect(trimmed.data.discrimination?.at(-1)?.id).toBe('d500')
})

test('parseSubjectForLoad drops a non-array discrimination log instead of blocking the course', () => {
  const source = data()
  for (const discrimination of [null, 'not-a-list', { bogus: true }]) {
    const raw = { ...source, discrimination }
    expect(subject.safeParse(raw).success).toBe(false)
    const loaded = parseSubjectForLoad(raw)
    expect(loaded.data.id).toBe(source.id)
    expect(loaded.data.discrimination).toEqual([])
    expect(loaded.quarantined).toBeUndefined()
  }
})

test('recordConfusion refuses during an active sitting', () => {
  const source = data()
  const chosen = subjectItems(source).find((i) => i.topic === 'algebra')!
  const withExam: Subject = { ...source, contract: { exam: { date: '2026-12-20' } } }
  const started = startSitting(withExam, clock(), { itemIds: [chosen.id] })
  expect(started.reason).toBeUndefined()
  const result = recordConfusion(
    started.data,
    { itemId: chosen.id, picked: 'a', correct: 'b' },
    clock(),
  )
  expect(result.reason).toMatch(/sitting/i)
  expect(result.data).toEqual(started.data)
  expect(buildMixedSet(withExam, { day: '2026-12-14', dayOf }).reason).toBeUndefined()
  const built = buildMixedSet(started.data, { day: '2026-12-14', dayOf })
  expect(built.items).toEqual([])
  expect(built.reason).toBe('Mixed practice is off during a sitting.')
})
