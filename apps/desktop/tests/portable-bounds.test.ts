import { expect, test } from 'vitest'
import { parseLesson } from '../src/agent'
import { fakeTeacher } from '../src/adapters'
import { blankWork, workMatchesTool, workspace } from '../src/contracts'
import { stepProgress, isStuck, type StepLevel } from '../src/learning'
import { distribution } from '../src/teaching-tools'
import type { EvidenceRecord, Turn } from '../src/contracts'

const module = (params?: [number, number, number]) => ({
  id: 'm1',
  kind: 'activity' as const,
  open: true,
  title: 'Binomial',
  createdAt: 0,
  origin: 'local' as const,
  refs: [],
  notes: [],
  tool: { kind: 'plot' as const, title: 'Binomial', family: 'binomial' as const, a: 10, b: 0.5, x: 3 },
  work: { ...blankWork, ...(params ? { params } : {}) },
})

test('an activity module whose work does not fit its tool is rejected', () => {
  expect(workspace.safeParse({ modules: [module([20, 0.4, 5])] }).success).toBe(true)
  expect(workspace.safeParse({ modules: [module([1e9, 0.5, 3])] }).success).toBe(false)
  expect(workspace.safeParse({ modules: [module([0, 0.5, 3])] }).success).toBe(false)
  expect(workMatchesTool(undefined, { ...blankWork, value: 1 })).toBe(false)
})

type Split = { kind: 'leaf'; moduleId: string } | { kind: 'split'; direction: 'row'; ratio: number; first: Split; second: Split }
const chain = (depth: number): Split => {
  let node: Split = { kind: 'leaf', moduleId: 'm1' }
  for (let i = 0; i < depth; i++) node = { kind: 'split', direction: 'row', ratio: 0.5, first: node, second: { kind: 'leaf', moduleId: 'm1' } }
  return node
}

test('an old split-tree layout of any depth still opens and is never interpreted', () => {
  expect(workspace.safeParse({ modules: [], layout: chain(3) }).success).toBe(true)
  expect(() => workspace.safeParse({ modules: [], layout: chain(3000) })).not.toThrow()
  expect(workspace.safeParse({ modules: [], layout: chain(40) }).success).toBe(true)
})

test('a binomial with p near 1 keeps its mass', () => {
  const stats = distribution('binomial', 100, 0.9999, 100)
  expect(stats.area).toBeCloseTo(1, 6)
  expect(stats.points.reduce((sum, p) => sum + p.y, 0)).toBeCloseTo(1, 6)
  expect(distribution('binomial', 10, 1, 9).area).toBe(0)
  expect(distribution('binomial', 10, 0, 0).area).toBe(1)
})

test('a probe that is not a boolean is not turned into one', () => {
  const block = (probe: unknown) =>
    parseLesson(
      JSON.stringify({
        text: 'See the curve.',
        tool: {
          kind: 'canvas',
          version: 1,
          title: 'Curve',
          control: { label: 'x', min: 0, max: 2, start: 0, step: 0.5 },
          blocks: [{ kind: 'curve', label: 'f', x: [0, 2], y: [0, 4], formula: ['x', 'x', '*'], probe }],
        },
      }),
    ).tool
  expect(block(undefined)).toBeDefined()
  expect(block(null)).toBeDefined()
  expect(block(true)).toMatchObject({ blocks: [{ probe: true }] })
  expect(block(false)).toMatchObject({ blocks: [{ probe: false }] })
  expect(block('false')).toBeUndefined()
})

test('parseLesson bounds raw replies and drops keys a model may not set', () => {
  expect(() => parseLesson('')).toThrow('Invalid response')
  expect(() => parseLesson('   ')).toThrow('Invalid response')
  expect(() => parseLesson('x'.repeat(64001))).toThrow('Invalid response')
  expect(() => parseLesson(JSON.stringify({ text: 'x'.repeat(16001) }))).toThrow('Invalid response')
  expect(() => parseLesson(JSON.stringify({ text: '  ' }))).toThrow('Invalid response')
  expect(() => parseLesson('x'.repeat(16001))).toThrow('Invalid response')
  expect(parseLesson(JSON.stringify({ text: 'x'.repeat(16000) })).text).toHaveLength(16000)
  expect(parseLesson('Plain reply')).toEqual({ text: 'Plain reply' })
  expect(parseLesson(JSON.stringify({ text: 'ok', level: 'independent', mastery: 1, evidence: [] }))).toEqual({ text: 'ok' })
})

const none = { hint: 0, walkthrough: false, visual: false, reference: false, revealed: false }
const matched = (help: Partial<typeof none>): EvidenceRecord => ({
  id: 'e1', thread: 't', at: 0, day: '2026-12-12', topicId: 'sampling', board: 1, step: 0,
  task: '0000000000000001', result: 'match', keyed: true, help: { ...none, ...help },
})

test.each([{ walkthrough: true }, { visual: true }, { reference: true }, { revealed: true }, { hint: 1 }])(
  'a keyed match with %o stays with help',
  (help) => {
    const level: StepLevel | undefined = stepProgress([matched(help)], 1).get('sampling')?.level
    expect(level).toBe('with help')
  },
)

test('a reference is a help kind, so a struggle needs only one more kind to read as stuck', () => {
  const miss = (help: Partial<typeof none>, at: number): EvidenceRecord => ({
    ...matched(help),
    id: 'm' + at,
    at,
    result: 'mismatch',
    keyed: true,
  })
  const at = { thread: 't', board: 1, step: 0 }
  expect(isStuck([miss({ reference: true }, 1), miss({ reference: true }, 2), miss({}, 3)], at)).toBe(false)
  expect(
    isStuck([miss({ reference: true }, 1), miss({ visual: true }, 2), miss({ reference: true }, 3)], at),
  ).toBe(true)
})

test('the fake teacher never splits a code point', async () => {
  const port = fakeTeacher(() => ({ text: '😀😀😀' }))
  const deltas: string[] = []
  for await (const event of port.stream({} as Turn, new AbortController().signal))
    if (event.type === 'text') deltas.push(event.delta)
  expect(deltas).toHaveLength(2)
  for (const delta of deltas) expect(new TextDecoder('utf-8', { fatal: true }).decode(new TextEncoder().encode(delta))).toBe(delta)
  expect(deltas.join('')).toBe('😀😀😀')
  expect(deltas.every((d) => !/[\ud800-\udbff]$|^[\udc00-\udfff]/.test(d))).toBe(true)
})
