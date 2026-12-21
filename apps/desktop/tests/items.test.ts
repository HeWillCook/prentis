import { expect, test } from 'vitest'
import {
  checkItem,
  itemFamily,
  localEntry,
  newSubject,
  subjectItems,
} from '../src/app'
import {
  bankEntry,
  beat,
  subject,
  type BankEntry,
  type Beat,
  type Subject,
} from '../src/contracts'

const beatA = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Residuals',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Find the residual for x = 2.',
          answerExpr: '1',
          why: 'Observed minus fitted.',
          traps: [{ expr: '0', cue: 'That is the fitted value.' }],
          variants: [
            { prompt: 'Find the residual for x = 3.', answerExpr: '2', why: '6 - 4 = 2.' },
            { prompt: 'Find the residual for x = 4.', answerExpr: '3', why: '8 - 5 = 3.' },
          ],
        },
        {
          kind: 'checkpoint',
          id: 'unkeyed',
          prompt: 'Explain why residuals sum to zero.',
          why: 'The normal equations.',
        },
      ],
    },
  ],
})

const beatB = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Fits',
  archetype: 'fluency',
  stages: [
    {
      id: 'run',
      label: 'Run',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'slope',
          prompt: 'Compute the slope.',
          check: { value: 7, hint: 'Rise over run.' },
          why: 'Two points give the slope.',
        },
      ],
    },
  ],
})

const formula: BankEntry = bankEntry.parse({
  id: 'b-mse',
  kind: 'formula',
  title: 'MSE',
  body: 'MSE = SSE / (n - p)',
  source: { kind: 'learner', label: 'Typed it in' },
  status: 'confirmed',
  by: 'learner',
  createdAt: 1,
  updatedAt: 1,
})

const unconfirmed: BankEntry = bankEntry.parse({
  ...formula,
  id: 'b-mse-rule',
  title: 'MSE rule',
  status: 'unverified',
  by: 'teacher',
})

const table: BankEntry = bankEntry.parse({
  ...formula,
  id: 'b-table',
  kind: 'table',
  title: 'Critical values',
  body: '| df | t |\n| 1 | 12.7 |',
})

function fixture(): Subject {
  let data = newSubject('s1', 'Stats')
  data = {
    ...data,
    topics: ['Residuals', 'Fits'],
    threads: [
      {
        ...data.threads[0]!,
        entries: [
          { ...localEntry(beatA), topicId: 'residuals' },
          { ...localEntry(beatB), topicId: 'fits' },
        ],
        current: 1,
      },
    ],
    bank: [unconfirmed, table, formula],
  }
  return data
}

test('old subjects without item fields or exam dates parse unchanged', () => {
  const data = fixture()
  const parsed = subject.parse(JSON.parse(JSON.stringify(data)))
  expect(parsed.sitting).toBeUndefined()
  expect(parsed.discrimination).toBeUndefined()
  expect(parsed.contract?.exam?.date).toBeUndefined()
})

test('subjectItems derives keyed checkpoints, their fresh variants, and kept bank recall items', () => {
  const items = subjectItems(fixture())
  // 4 checkpoint items (base + two variants + slope) and 1 confirmed formula recall item.
  expect(items).toHaveLength(5)
  const base = items.find((i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0 && i.stem.includes('x = 2'))!
  expect(base).toMatchObject({
    stem: 'Find the residual for x = 2.',
    key: '1',
    type: 'symbolic',
    topic: 'residuals',
    ref: { kind: 'checkpoint', thread: 'first', board: 0, block: '0:0', variant: 0 },
  })
  expect(base.distractors).toEqual([{ value: '0', reason: 'That is the fitted value.' }])
  const variant = items.find((i) => i.ref.kind === 'checkpoint' && i.ref.variant === 1)!
  expect(variant).toMatchObject({
    stem: 'Find the residual for x = 3.',
    key: '2',
    type: 'symbolic',
    topic: 'residuals',
    ref: { kind: 'checkpoint', variant: 1 },
  })
  const numeric = items.find((i) => i.stem === 'Compute the slope.')!
  expect(numeric).toMatchObject({ key: '7', type: 'numeric', topic: 'fits' })
  const recall = items.find((i) => i.ref.kind === 'bank')!
  expect(recall).toMatchObject({
    stem: 'MSE',
    key: 'MSE = SSE / (n - p)',
    type: 'recall',
    ref: { kind: 'bank', entry: 'b-mse' },
  })
  // Unkeyed checkpoints, unverified entries and tables are not items.
  expect(items.some((i) => i.stem.includes('Explain why'))).toBe(false)
  expect(items.some((i) => i.ref.kind === 'bank' && i.ref.entry !== 'b-mse')).toBe(false)
})

test('subjectItems is deterministic, deduplicated, and keeps variants in one family', () => {
  const data = fixture()
  const once = subjectItems(data)
  const twice = subjectItems(data)
  expect(twice).toEqual(once)
  expect(new Set(once.map((i) => i.id)).size).toBe(once.length)
  // Two copies of the same Beat content still produce one item set.
  const copy = {
    ...data,
    threads: data.threads.map((t) => ({
      ...t,
      entries: [...t.entries, { ...t.entries[0]!, tool: beatA, topicId: 'residuals' }],
    })),
  }
  const deduped = subjectItems(copy)
  expect(deduped.filter((i) => i.ref.kind === 'checkpoint' && i.topic === 'residuals')).toHaveLength(3)
  const family = once.filter((i) => itemFamily(i) === itemFamily(baseOf(once)))
  expect(family).toHaveLength(3)
})

function baseOf(items: ReturnType<typeof subjectItems>) {
  return items.find((i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0)!
}

test('checkItem uses the same local checker as the Beat and the bank drill', () => {
  const data = fixture()
  const items = subjectItems(data)
  const base = items.find((i) => i.ref.kind === 'checkpoint' && i.ref.variant === 0 && i.key === '1')!
  const variant = items.find((i) => i.ref.kind === 'checkpoint' && i.ref.variant === 1)!
  const numeric = items.find((i) => i.stem === 'Compute the slope.')!
  const recall = items.find((i) => i.ref.kind === 'bank')!
  expect(checkItem(data, base, '1')).toMatchObject({ matches: true, keyed: true })
  expect(checkItem(data, base, '2')).toMatchObject({ matches: false, keyed: true })
  expect(checkItem(data, variant, '2')).toMatchObject({ matches: true, keyed: true })
  expect(checkItem(data, variant, '1')).toMatchObject({ matches: false, keyed: true })
  expect(checkItem(data, numeric, '7')).toMatchObject({ matches: true, keyed: true })
  expect(checkItem(data, recall, 'MSE = SSE / (n - p)')).toMatchObject({ matches: true, keyed: true })
  expect(checkItem(data, base, 'not maths')).toBeUndefined()
})
