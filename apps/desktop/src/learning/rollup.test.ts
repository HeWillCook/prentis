import { expect, test } from 'vitest'
import type { EvidenceRecord } from '../contracts'
import { deriveRollupProgress, mergeRollups, rollupEvidence } from './rollup'
import { stepProgress } from './steps'

const day = 86_400_000
const none = { hint: 0, walkthrough: false, visual: false, revealed: false }

// Deterministic mulberry32: the same sequences on every run and platform.
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function pick<T>(random: () => number, items: readonly T[]) {
  return items[Math.floor(random() * items.length)]!
}
function dayString(index: number) {
  const month = 1 + (Math.floor(index / 28) % 12)
  return `2026-${String(month).padStart(2, '0')}-${String(1 + (index % 28)).padStart(2, '0')}`
}

const tasks = ['0000000000000001', '0000000000000002', '0000000000000003']
const topics = ['sampling', 'intervals', 'testing', '']
const results: EvidenceRecord['result'][] = ['match', 'mismatch', 'continue', 'retry', 'revealed', 'parked']

// Records arrive in time order, as the app appends them. `help.revealed` usually
// tells the truth; sometimes it lies, to prove the rollup keeps its own reveal set.
function generate(seed: number, count: number): EvidenceRecord[] {
  const random = seeded(seed)
  const revealed = new Set<string>()
  const records: EvidenceRecord[] = []
  let at = 0
  for (let i = 0; i < count; i++) {
    at += Math.floor(random() * 4) * (day / 2)
    const task = pick(random, tasks)
    const topic = pick(random, topics)
    const result = pick(random, results)
    const seen = revealed.has(task) || result === 'revealed'
    const lie = random() < 0.2
    records.push({
      id: 'e' + i,
      thread: 't',
      at,
      day: dayString(Math.floor(at / day)),
      ...(topic ? { topicId: topic } : {}),
      board: Math.floor(random() * 3),
      step: Math.floor(random() * 3),
      task,
      result,
      keyed: random() < 0.7,
      help: {
        hint: pick(random, [0, 0, 1, 2, 3]),
        walkthrough: random() < 0.15,
        visual: random() < 0.1,
        revealed: lie ? false : seen,
      },
    })
    if (seen) revealed.add(task)
  }
  return records
}

function record(patch: Partial<EvidenceRecord>): EvidenceRecord {
  return {
    id: 'e0',
    thread: 't',
    at: 0,
    day: '2026-12-01',
    topicId: 'sampling',
    board: 1,
    step: 0,
    task: '0000000000000001',
    result: 'match',
    keyed: true,
    help: none,
    ...patch,
  }
}

function entries(progress: ReturnType<typeof stepProgress>) {
  return [...progress.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
}

test('rollup + raw suffix derives what every raw record derives', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const records = generate(seed, 60)
    const latest = records.at(-1)!.at
    for (const index of [0, 7, 23, 41, 60]) {
      const cutoff = index === 0 ? -1 : records[index - 1]!.at
      const older = rollupEvidence(records, cutoff)
      const recent = records.filter((r) => r.at > cutoff)
      const derived = deriveRollupProgress(older, recent, latest)
      expect(entries(derived), `seed ${seed}, split ${index}`).toEqual(entries(stepProgress(records, latest)))
    }
  }
})

test('the rollup survives a later clock: only raw records up to now count', () => {
  for (let seed = 41; seed <= 60; seed++) {
    const records = generate(seed, 50)
    const now = records[30]!.at
    const older = rollupEvidence(records, records[9]!.at)
    const recent = records.filter((r) => r.at > records[9]!.at)
    expect(entries(deriveRollupProgress(older, recent, now)), `seed ${seed}`).toEqual(
      entries(stepProgress(records, now)),
    )
  }
})

test('merge joins rollups exactly as one direct rollup, associatively', () => {
  for (let seed = 1; seed <= 120; seed++) {
    const records = generate(seed, 72)
    const [first, second, third] = [records.slice(0, 24), records.slice(24, 48), records.slice(48)]
    const left = mergeRollups(mergeRollups(rollupEvidence(first), rollupEvidence(second)), rollupEvidence(third))
    const right = mergeRollups(rollupEvidence(first), mergeRollups(rollupEvidence(second), rollupEvidence(third)))
    expect(left, `seed ${seed} left`).toEqual(rollupEvidence(records))
    expect(right, `seed ${seed} right`).toEqual(rollupEvidence(records))
  }
})

test('an empty rollup derives the same progress as raw records', () => {
  const records = generate(7, 30)
  expect(entries(deriveRollupProgress(rollupEvidence([]), records, records.at(-1)!.at))).toEqual(
    entries(stepProgress(records, records.at(-1)!.at)),
  )
})

test('an empty rollup is an identity for merge', () => {
  const rollup = rollupEvidence(generate(5, 25))
  expect(mergeRollups(rollupEvidence([]), rollup)).toEqual(rollup)
  expect(mergeRollups(rollup, rollupEvidence([]))).toEqual(rollup)
})

test('a reveal in the older rollup still blocks a later clean-looking match on the same task', () => {
  const reveal = record({ result: 'revealed', at: 10, help: { ...none, revealed: true } })
  const match = record({ at: 20, help: { ...none, revealed: false } })
  expect(stepProgress([reveal, match], 30).get('sampling')?.level).toBe('with help')

  const older = rollupEvidence([reveal], 10)
  expect(deriveRollupProgress(older, [match], 30).get('sampling')?.level).toBe('with help')
  expect(mergeRollups(older, rollupEvidence([match])).topics.sampling?.level).toBe('with help')
})

test('retention crosses the rollup boundary on a different task, day and delay', () => {
  const first = record({ at: 0, day: '2026-12-01' })
  const next = record({ at: 8 * day, day: '2026-12-09', task: '0000000000000002' })
  const all = stepProgress([first, next], 9 * day).get('sampling')
  expect(all?.retention).toBe(true)

  const older = rollupEvidence([first], 0)
  expect(deriveRollupProgress(older, [next], 9 * day).get('sampling')?.retention).toBe(true)
  expect(mergeRollups(older, rollupEvidence([next])).topics.sampling?.retention).toBe(true)
})

test('the rollup is plain JSON and keeps one whole record per topic', () => {
  const records = generate(3, 20)
  const rollup = rollupEvidence(records)
  expect(JSON.parse(JSON.stringify(rollup))).toEqual(rollup)
  for (const [key, topic] of Object.entries(rollup.topics)) {
    const own = records.filter((r) => (r.topicId ?? '') === key)
    expect(topic.attempts).toBe(own.length)
    expect(topic.last).toEqual(own.at(-1))
  }
})

test('a split inside one at still derives what every raw record derives', () => {
  const seen = record({ id: 'r', at: 10, result: 'revealed', help: { ...none, revealed: true } })
  const clean = record({ id: 'c', at: 10 })
  expect(stepProgress([seen, clean], 20).get('sampling')?.level).toBe('with help')
  expect(entries(deriveRollupProgress(rollupEvidence([seen]), [clean], 20))).toEqual(entries(stepProgress([seen, clean], 20)))

  let ties = 0
  for (let seed = 1; seed <= 40; seed++) {
    const records = generate(seed, 60)
    for (let i = 1; i < records.length; i++) {
      if (records[i]!.at !== records[i - 1]!.at) continue
      ties++
      const older = rollupEvidence(records.slice(0, i))
      const derived = deriveRollupProgress(older, records.slice(i), records.at(-1)!.at)
      expect(entries(derived), `seed ${seed}, tie at ${i}`).toEqual(entries(stepProgress(records, records.at(-1)!.at)))
    }
  }
  expect(ties).toBeGreaterThan(20)
})

test('deriving before the rollup covers is refused, not guessed at', () => {
  const records = generate(11, 40)
  const older = rollupEvidence(records, records[20]!.at)
  expect(() => deriveRollupProgress(older, records.slice(21), records[0]!.at - 1)).toThrow(/through/)
})

test('retention needs a compatible pair, not just a wide span', () => {
  const span = (at: number, task: string, day: string) => record({ at, task, day })
  const extremes = [
    span(0, '0000000000000001', '2026-12-01'),
    span(100 * day, '0000000000000001', '2026-12-01'),
    span(50 * day, '0000000000000001', '2026-12-02'),
    span(48 * day, '0000000000000002', '2026-12-01'),
  ]
  expect(stepProgress(extremes, 101 * day).get('sampling')?.retention).toBe(true)
  expect(rollupEvidence(extremes).topics.sampling?.retention).toBe(true)

  const near = extremes.map((r) => (r.task === '0000000000000002' ? { ...r, at: 49.5 * day } : r))
  expect(stepProgress(near, 101 * day).get('sampling')?.retention).toBe(false)
  expect(rollupEvidence(near).topics.sampling?.retention).toBe(false)
})

// A realistic history: 4,000 records over 90 days, 40 tasks, 8 topics.
function history(): EvidenceRecord[] {
  const random = seeded(2026)
  const tasks = Array.from({ length: 40 }, (_, i) => i.toString(16).padStart(16, '0'))
  const topics = Array.from({ length: 8 }, (_, i) => 'topic-' + i)
  const records: EvidenceRecord[] = []
  const revealed = new Set<string>()
  for (let i = 0; i < 4000; i++) {
    const dayIndex = Math.floor(i / 44)
    const task = tasks[i % tasks.length]!
    const topic = topics[(i % tasks.length) % topics.length]!
    const result = pick(random, ['match', 'match', 'mismatch', 'retry', 'continue', 'match'] as EvidenceRecord['result'][])
    const seen = revealed.has(task)
    if (result === 'revealed') revealed.add(task)
    records.push({
      id: 'h' + i,
      thread: 't',
      at: dayIndex * day + (i % 44) * 60_000,
      day: dayString(dayIndex),
      topicId: topic,
      board: Math.floor(random() * 3),
      step: Math.floor(random() * 4),
      task,
      result,
      keyed: random() < 0.7,
      help: {
        hint: pick(random, [0, 0, 0, 1, 2]),
        walkthrough: random() < 0.08,
        visual: random() < 0.05,
        revealed: seen,
      },
    })
  }
  return records
}

test('a rollup of a realistic history is much smaller than its raw records', () => {
  const records = history()
  const rollup = rollupEvidence(records)
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length
  const raw = bytes(records)
  const compact = bytes(rollup)
  const ratio = compact / raw
  console.log(`rollup ${compact} bytes, raw ${raw} bytes, ratio ${ratio.toFixed(3)}`)
  expect(Object.keys(rollup.topics)).toHaveLength(8)
  expect(compact, `rollup ${compact} vs raw ${raw}`).toBeLessThan(raw)
})
