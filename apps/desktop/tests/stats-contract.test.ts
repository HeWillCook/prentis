import { expect, test } from 'vitest'
import { activity, beat } from '../src/contracts'
import { parseLesson } from '../src/app'

const typeTwoStats = {
  kind: 'stats' as const,
  label: 'Visualizing Type II error',
  curves: [
    { label: 'H0: μ = 100', mean: 100, sd: 1, color: 'violet' as const },
    { label: 'True μ', mean: ['t'], sd: 1, color: 'gold' as const },
  ],
  lines: [
    { label: 'Critical value', at: 98.04 },
    { label: 'Critical value', at: 101.96 },
  ],
  shade: [
    { curve: 0, from: null, to: 98.04, label: 'α/2', color: 'clay' as const },
    { curve: 0, from: 101.96, to: null, label: 'α/2', color: 'clay' as const },
    { curve: 1, from: 98.04, to: 101.96, label: 'β', color: 'gold' as const },
  ],
  readouts: [
    { label: 'Type I error', of: { shades: [0, 1] }, format: 'percent' as const },
    { label: 'Type II error', of: { shade: 2 }, format: 'percent' as const },
    { label: 'Power', of: { complement: 2 }, format: 'percent' as const },
  ],
}

const control = { label: 'True population mean', min: 100.5, max: 103, start: 101.7, step: 0.1 }

const typeTwoCanvas = {
  kind: 'canvas',
  version: 1,
  title: 'Visualizing Type II error',
  control,
  blocks: [typeTwoStats],
}

const intervalsCanvas = {
  kind: 'canvas',
  version: 1,
  title: 'Interval widths as n grows',
  control: { label: 'Sample size n', min: 4, max: 100, start: 16, step: 4 },
  blocks: [
    {
      kind: 'stats',
      label: '95% intervals on the same x axis',
      x: { label: 'x', min: 60, max: 140 },
      intervals: [
        { label: '95% CI for μ', center: 100, half: [1.96, 10, '*', 't', 'sqrt', '/'], color: 'mint' },
        { label: '95% PI', center: 100, half: [1.96, 10, '*', 1, 1, 't', '/', '+', 'sqrt', '*'], color: 'gold' },
        {
          label: '95% TI (approx)',
          center: 100,
          half: [1.96, 10, '*', 1, 1, 't', '/', '+', 'sqrt', '*', 1, 2, 't', '/', '+', '*'],
          color: 'violet',
        },
      ],
      readouts: [{ label: 'CI half-width', of: { formula: [1.96, 10, '*', 't', 'sqrt', '/'] }, format: 'number' }],
    },
  ],
}

test('a stats block parses in a canvas activity and in a Beat stage', () => {
  const parsed = activity.parse(typeTwoCanvas)
  expect(parsed.kind).toBe('canvas')
  if (parsed.kind !== 'canvas') throw new Error('expected canvas')
  expect(parsed.blocks[0]).toMatchObject({ kind: 'stats', label: 'Visualizing Type II error' })

  const b = beat.parse({
    kind: 'beat',
    version: 1,
    title: 'Power and Type II error',
    archetype: 'intuition',
    control,
    stages: [
      { id: 's1', label: 'Explore', blocks: [typeTwoStats] },
      { id: 's2', label: 'Intervals', blocks: [intervalsCanvas.blocks[0]] },
    ],
  })
  expect(b.stages[0]!.blocks[0]).toMatchObject({ kind: 'stats' })
  expect(b.stages[1]!.blocks[0]).toMatchObject({ kind: 'stats' })
})

test('a stats block works without curves when it only draws intervals', () => {
  const parsed = activity.parse(intervalsCanvas)
  if (parsed.kind !== 'canvas') throw new Error('expected canvas')
  expect(parsed.blocks).toHaveLength(1)
})

const finalTypeTwo = {
  kind: 'canvas',
  version: 1,
  title: 'Visualizing Type II error',
  control: { label: 'True population mean', min: 100.5, max: 103, start: 101.7, step: 0.1 },
  blocks: [
    {
      kind: 'stats',
      label: 'Visualizing Type II error',
      curves: [
        { label: 'H0: μ = 100', mean: 100, sd: 1, color: 'violet' },
        { label: 'True μ', mean: ['t'], sd: 1, color: 'gold' },
      ],
      lines: [
        { label: 'Critical value', at: 98.04, color: 'ink' },
        { label: 'Critical value', at: 101.96, color: 'ink' },
      ],
      shade: [
        { curve: 0, from: null, to: 98.04, label: 'α/2', color: 'clay' },
        { curve: 0, from: 101.96, to: null, label: 'α/2', color: 'clay' },
        { curve: 1, from: 98.04, to: 101.96, label: 'β', color: 'gold' },
      ],
      readouts: [
        { label: 'Type I error', of: { shades: [0, 1] }, format: 'percent', color: 'clay' },
        { label: 'Type II error', of: { shade: 2 }, format: 'percent', color: 'gold' },
        { label: 'Power', of: { complement: 2 }, format: 'percent', color: 'mint' },
      ],
    },
  ],
}

const finalIntervals = {
  kind: 'canvas',
  version: 1,
  title: 'CI vs PI vs TI as sample size grows',
  control: { label: 'Sample size n', min: 4, max: 100, start: 16, step: 4 },
  blocks: [
    {
      kind: 'stats',
      label: '95% CI for μ vs 95% PI vs 95% TI (approx.)',
      x: { label: 'x', min: 60, max: 140 },
      intervals: [
        { label: '95% CI for μ', center: 100, half: [1.96, 10, '*', 't', 'sqrt', '/'], color: 'mint' },
        {
          label: '95% PI for one future item',
          center: 100,
          half: [1.96, 10, '*', 1, 1, 't', '/', '+', 'sqrt', '*'],
          color: 'gold',
        },
        {
          label: '95% TI (approx., 95% coverage)',
          center: 100,
          half: [1.96, 10, '*', 1, 1, 't', '/', '+', 'sqrt', '*', 1, 2, 't', '/', '+', '*'],
          color: 'violet',
        },
      ],
      readouts: [
        { label: 'CI half-width', of: { formula: [1.96, 10, '*', 't', 'sqrt', '/'] }, format: 'number', color: 'mint' },
        {
          label: 'PI half-width',
          of: { formula: [1.96, 10, '*', 1, 1, 't', '/', '+', 'sqrt', '*'] },
          format: 'number',
          color: 'gold',
        },
        {
          label: 'TI half-width',
          of: { formula: [1.96, 10, '*', 1, 1, 't', '/', '+', 'sqrt', '*', 1, 2, 't', '/', '+', '*'] },
          format: 'number',
          color: 'violet',
        },
      ],
    },
  ],
}

test('the two ready-to-use stats figures parse as canvas activities', () => {
  for (const figure of [finalTypeTwo, finalIntervals]) {
    const parsed = activity.parse(figure)
    expect(parsed.kind).toBe('canvas')
  }
})

test('a stats block rejects oversized arrays, bad indices, NaN and non-positive sd', () => {
  const curve = { label: 'H0', mean: 100, sd: 1, color: 'violet' }
  const base = { kind: 'canvas', version: 1, title: 'x', control, blocks: [typeTwoStats] }
  const bad = (block: Record<string, unknown>) => ({ ...base, blocks: [block] })

  const rejects = (block: Record<string, unknown>) => activity.safeParse(bad(block)).success === false

  // Oversized collections.
  expect(rejects({ ...typeTwoStats, curves: [curve, curve, curve, curve] })).toBe(true)
  expect(rejects({ ...typeTwoStats, lines: Array.from({ length: 5 }, () => ({ label: 'v', at: 99 })) })).toBe(true)
  expect(rejects({ ...typeTwoStats, shade: Array.from({ length: 5 }, () => ({ curve: 0, from: null, to: null, label: 'all' })) })).toBe(true)
  expect(rejects({ ...typeTwoStats, intervals: Array.from({ length: 5 }, () => ({ label: 'i', center: 1, half: 1 })) })).toBe(true)
  expect(rejects({ ...typeTwoStats, readouts: Array.from({ length: 5 }, () => ({ label: 'r', of: { formula: ['t'] }, format: 'number' })) })).toBe(true)

  // Out-of-range references and values.
  expect(rejects({ ...typeTwoStats, shade: [{ curve: 2, from: null, to: null, label: 'β' }] })).toBe(true)
  expect(rejects({ ...typeTwoStats, readouts: [{ label: 'x', of: { shade: 3 }, format: 'percent' }] })).toBe(true)
  expect(rejects({ ...typeTwoStats, curves: [{ ...curve, sd: 0 }, typeTwoStats.curves[1]] })).toBe(true)
  expect(rejects({ ...typeTwoStats, curves: [{ ...curve, mean: Number.NaN }] })).toBe(true)
  expect(rejects({ ...typeTwoStats, lines: [{ label: 'v', at: Number.POSITIVE_INFINITY }] })).toBe(true)
  expect(rejects({ ...typeTwoStats, x: { min: 10, max: 10 } })).toBe(true)
  // Reversed or empty numeric shade bounds are rejected.
  expect(rejects({ ...typeTwoStats, shade: [{ curve: 0, from: 2, to: 1, label: 'backwards' }] })).toBe(true)
  expect(rejects({ ...typeTwoStats, shade: [{ curve: 0, from: 1, to: 1, label: 'empty' }] })).toBe(true)
  // Duplicate readout shade indices would double-count the same area.
  expect(rejects({ ...typeTwoStats, readouts: [{ label: 'x', of: { shades: [0, 0] }, format: 'percent' }] })).toBe(true)

  // Strict shapes reject unknown or missing fields.
  expect(rejects({ ...typeTwoStats, extra: true })).toBe(true)
  expect(rejects({ ...typeTwoStats, curves: [{ ...curve, pdf: 'x' }] })).toBe(true)
  expect(rejects({ kind: 'stats', label: 'empty' })).toBe(true)
})

test('the lesson normalizer keeps a present non-array stats list for validation instead of coercing it to empty', () => {
  const base = {
    text: 'Look at the figure.',
    tool: {
      kind: 'canvas',
      version: 1,
      title: 'Stats',
      control,
      blocks: [typeTwoStats],
    },
  }
  expect(parseLesson(JSON.stringify(base), true).visualUnavailable).toBeUndefined()
  for (const field of ['lines', 'shade', 'intervals', 'readouts']) {
    const tool = {
      ...base.tool,
      blocks: [{ ...typeTwoStats, [field]: 'not-a-list' }],
    }
    const reply = parseLesson(JSON.stringify({ ...base, tool }), true)
    expect(reply.visualUnavailable).toBe(true)
    expect(reply.tool).toBeUndefined()
  }
})
