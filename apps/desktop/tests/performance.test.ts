import { expect, test } from 'vitest'
import {
  advancePath,
  beatTaskKey,
  dueReview,
  evidenceTaskId,
  learnerBrief,
  localAnswer,
  outsideSitting,
  localEntry,
  pathLevels,
  reviewCheckpoint,
  searchBank,
} from '../src/app'
import { today } from '../src/app/today'
import { effectiveEvidence, rollupEvidence } from '../src/learning'
import {
  beat,
  subject,
  type BankEntry,
  type Beat,
  type EvidenceRecord,
  type KeyDispute,
  type SavedArtifact,
  type Subject,
} from '../src/contracts'

// A subject at the edges of its stored bounds: the 4,000-record evidence cap over
// 40 path topics, 200 key disputes and 150 saved items. Every value is invented here.
const topics = 40
const records = 4000
const disputes = 200
const saved = 150
const hour = 3_600_000
const start = 1_000_000
const now = start + records * hour + 1

const topicId = (i: number) => 'topic-' + (i % topics)
const task = (i: number) => (i * 7919 + 13).toString(16).padStart(16, '0').slice(-16)
const day = (i: number) =>
  new Date(Date.UTC(2025, 0, 1) + Math.floor(i / 24) * 24 * hour).toISOString().slice(0, 10)

const results: EvidenceRecord['result'][] = [
  'match',
  'match',
  'mismatch',
  'match',
  'continue',
  'retry',
  'match',
  'revealed',
  'parked',
  'match',
]
const helps: EvidenceRecord['help'][] = [
  { hint: 0, walkthrough: false, visual: false, revealed: false },
  { hint: 0, walkthrough: false, visual: false, revealed: false },
  { hint: 0, walkthrough: false, visual: false, revealed: false },
  { hint: 1, walkthrough: false, visual: false, revealed: false },
  { hint: 0, walkthrough: true, visual: false, revealed: false },
  { hint: 0, walkthrough: false, visual: true, revealed: false },
  { hint: 0, walkthrough: false, visual: false, revealed: true },
]

const evidence: EvidenceRecord[] = Array.from({ length: records }, (_, i) => {
  const result = results[i % results.length]!
  return {
    id: 'record-' + i,
    thread: 'main',
    at: start + i * hour,
    day: day(i),
    topicId: topicId(i),
    board: i % 40,
    step: i % 4,
    task: task(i),
    result,
    keyed: result === 'match' || result === 'mismatch',
    help: helps[i % helps.length]!,
  }
})

const keyDisputes: KeyDispute[] = Array.from({ length: disputes }, (_, i) => {
  const at = start + i * hour
  return {
    id: 'dispute-' + i,
    task: task(i * 3),
    at,
    day: day(i),
    ...(i % 2 ? { note: 'I checked this against the lecture notes.' } : {}),
    // Half are settled, and a third of those corrected, so both branches are timed.
    ...(i % 2
      ? {}
      : { resolution: { at: at + 1, by: i % 4 ? ('learner' as const) : ('teacher' as const), outcome: i % 3 ? ('key-stands' as const) : ('key-corrected' as const) } }),
  }
})

const savedItems: SavedArtifact[] = Array.from({ length: saved }, (_, i) => ({
  id: 'saved-' + i,
  kind: 'reference',
  name: 'Sheet ' + i,
  savedAt: start + i,
  origin: 'local',
  topicId: topicId(i),
  refs: [],
  sections: [{ heading: 'Notes', body: 'Synthetic reference body for item ' + i + '.' }],
}))

// A full bank at its 2,000-entry cap, with the mix a real subject accumulates:
// formulas, constants, tables, definitions and rules, half of them unconfirmed.
const names = ['MSE', 'Integrating factor', 'Normal distribution', 'Poisson mean', 'Taylor series']
const kinds: BankEntry['kind'][] = ['formula', 'constant', 'table', 'definition', 'rule']
const bank: BankEntry[] = Array.from({ length: 2000 }, (_, i) => ({
  id: 'bank-' + i,
  kind: kinds[i % kinds.length]!,
  title: names[i % names.length]! + ' ' + i,
  body: `y_${i} = ${i} x + e^{${i % 7} t} sin(${i} x) / (n - ${i % 9})`,
  symbols: [
    { symbol: 'μ(x)', meaning: 'integrating factor for entry ' + i },
    { symbol: 'n', meaning: 'sample size' },
  ],
  appliesWhen: i % 3 ? 'When the series converges' : 'First-order linear equations',
  topic: 'Topic ' + (i % topics),
  source: { kind: 'learner', label: 'Typed it in' },
  status: i % 2 ? 'confirmed' : 'unverified',
  by: 'learner',
  createdAt: start + i,
  updatedAt: start + i,
}))

const data: Subject = {
  version: 1,
  id: 'performance',
  name: 'Synthetic subject at capacity',
  goal: 'Hold the app to its budgets as packs and engines grow.',
  deadline: '',
  sources: [],
  topics: Array.from({ length: topics }, (_, i) => 'Topic ' + i),
  threads: [
    {
      id: 'main',
      name: 'Getting started',
      entries: [localEntry()],
      current: 0,
      draft: '',
    },
  ],
  active: 'main',
  journey: {
    steps: Array.from({ length: topics }, (_, i) => ({
      id: 'topic-' + i,
      topic: 'Topic ' + i,
      task: 'Practise topic ' + i,
      minutes: 15,
    })),
    next: 'topic-0',
    reason: 'Work through the course in order.',
    accepted: 0,
    archived: [],
  },
  evidence,
  keyDisputes,
  saved: savedItems,
  bank,
}

// The fastest of several runs (performance.now, ms). The ceilings are about the code's own
// cost; slower runs measure whatever else the machine was doing, such as parallel test
// workers, and would flake the suite without saying anything about the app.
function fastest(run: () => void, runs = 7): number {
  const samples: number[] = []
  for (let i = 0; i < runs; i++) {
    const began = performance.now()
    run()
    samples.push(performance.now() - began)
  }
  return Math.min(...samples)
}

test('the capacity fixture is a valid subject', () => {
  expect(subject.safeParse(data).success).toBe(true)
  expect(data.bank).toHaveLength(2000)
})

test('path levels derive in 50 ms or less at the 4,000-record cap', () => {
  const ms = fastest(() => pathLevels(data, now))
  console.info(`pathLevels: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThanOrEqual(50)
})

// Today on the same subject, with an exam three days out and a full due queue, so the queue
// and the ranked plan are part of what is timed. The card opens on this call, so it has to be quick.
const todayData: Subject = {
  ...data,
  overview: {
    kind: 'exam',
    title: 'Synthetic midterm',
    dates: [{ label: 'Midterm', date: '2025-06-03' }],
    measures: [],
    materials: [],
  },
}
const todayDay = '2025-06-01'
const todayDayOf = (at: number) => day(Math.floor(at / hour))

test('deriving Today costs 30 ms or less at the capacity fixture', () => {
  const plan = today(todayData, now, todayDay, todayDayOf)
  expect(plan.lead.kind).toBe('reviews')
  const ms = fastest(() => today(todayData, now, todayDay, todayDayOf))
  console.info(`today: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThanOrEqual(30)
})

test('advancing the path costs 50 ms or less', () => {
  const ms = fastest(() => advancePath(data, now))
  console.info(`advancePath: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThanOrEqual(50)
})

test('building the teacher brief costs 50 ms or less with 200 disputes', () => {
  const ms = fastest(() => learnerBrief(data, undefined, now, '2026-06-01', 'lesson'))
  console.info(`learnerBrief: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThanOrEqual(50)
})

test('effective evidence with 200 disputes costs 20 ms or less', () => {
  const ms = fastest(() => effectiveEvidence(evidence, keyDisputes))
  console.info(`effectiveEvidence: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThanOrEqual(20)
})

test('rolling up 4,000 records costs 100 ms or less', () => {
  const ms = fastest(() => rollupEvidence(evidence))
  console.info(`rollupEvidence: ${ms.toFixed(1)} ms`)
  expect(ms).toBeLessThanOrEqual(100)
})

test('parsing and serialising the whole subject costs 150 ms or less', () => {
  let bytes = 0
  const ms = fastest(() => {
    const json = JSON.stringify(data)
    bytes = new TextEncoder().encode(json).length
    JSON.stringify(subject.parse(JSON.parse(json)))
  })
  console.info(`subject parse + serialise: ${ms.toFixed(1)} ms, ${(bytes / 1000).toFixed(1)} kB JSON (2,000-entry bank)`)
  expect(bytes).toBeGreaterThan(0)
  expect(ms).toBeLessThanOrEqual(150)
})

test('searching the full bank for two words costs 10 ms or less', () => {
  // The first lookup builds each entry's index; later runs measure what a learner feels.
  searchBank(bank, 'integrating factor', { subject: outsideSitting })
  const ms = fastest(() => searchBank(bank, 'integrating factor', { subject: outsideSitting }))
  console.info(`searchBank (2,000 entries, 2 words): ${ms.toFixed(2)} ms`)
  expect(ms).toBeLessThanOrEqual(10)
})

// The bank as a learner would meet it through the composer: one entry holds the name
// asked for, and 1,999 others share its opening or its Greek symbols.
const lookupBank: BankEntry[] = bank.map((item, i) => (i === 1999 ? { ...item, title: 'MSE' } : item))

test('answering a lookup costs 2 ms or less at the 2,000-entry cap', () => {
  // A cold read has never seen these entry objects, as after a reload. Each run gets
  // fresh entries, so nothing is reused from the previous run.
  const ms = fastestCold(
    () => lookupBank.map((item) => ({ ...item })),
    (entries) => {
      expect(localAnswer('what is the formula for MSE', entries, outsideSitting).match?.entry.title).toBe('MSE')
    },
  )
  console.info(`localAnswer (2,000 entries, cold): ${ms.toFixed(2)} ms`)
  expect(ms).toBeLessThanOrEqual(2)
  // A later render reuses the names it has already parsed.
  expect(localAnswer('what is the formula for MSE', lookupBank, outsideSitting).match?.entry.title).toBe('MSE')
  const warm = fastest(() => localAnswer('what is the formula for MSE', lookupBank, outsideSitting))
  console.info(`localAnswer (2,000 entries, warm): ${warm.toFixed(2)} ms`)
  expect(warm).toBeLessThanOrEqual(2)
})

// A real bank's bodies are prose, tables and worked steps, not one short line. These
// bodies span 100 to 2,200 characters, the length range the editor allows in practice.
const phrase = (i: number) =>
  `Step ${i}: substitute y_${i} = ${i} x + e^{${i % 7} t} sin(${i} x) / (n - ${i % 9}) into the residual sum of squares, then simplify the gradient before expanding the squared term. `
function realisticBody(i: number): string {
  const target = 100 + ((i * 137) % 2101)
  let body = ''
  while (body.length < target) body += phrase(i)
  return body.slice(0, target).trimEnd()
}

const realisticBank: BankEntry[] = bank.map((item, i) => ({ ...item, body: realisticBody(i) }))

// A cold search builds every entry's index, as a reload does. Each run gets fresh entry
// objects, so nothing can be reused from the previous run.
// More runs than `fastest`: these limits are tight, and a shared CI runner can be slow for
// several runs in a row.
function fastestCold(fresh: () => BankEntry[], run: (entries: BankEntry[]) => void, runs = 25): number {
  const samples: number[] = []
  for (let i = 0; i < runs; i++) {
    const entries = fresh()
    const began = performance.now()
    run(entries)
    samples.push(performance.now() - began)
  }
  return Math.min(...samples)
}

test('a cold search over 2,000 realistic entries costs 25 ms or less', () => {
  expect(realisticBank.every((item) => item.body.length >= 100 && item.body.length <= 2200)).toBe(true)
  const ms = fastestCold(
    () => realisticBank.map((item) => ({ ...item })),
    (entries) => searchBank(entries, 'integrating factor', { subject: outsideSitting }),
  )
  console.info(`cold searchBank (2,000 entries, 100–2,200-char bodies): ${ms.toFixed(2)} ms`)
  expect(ms).toBeLessThanOrEqual(25)
})

// The first query in the Bank module after a cold start, on a full bank of long prose bodies.
// The word only appears in the body, so every entry's body has to be indexed and searched.
const longBodyBank: BankEntry[] = bank.map((item, i) => {
  let body = ''
  while (body.length < 2000) body += phrase(i)
  return { ...item, body: body.slice(0, 2000).trimEnd() }
})

test('the first query over 2,000 entries with 2,000-character bodies completes within 120 ms', () => {
  expect(longBodyBank.every((item) => item.body.length >= 1900 && item.body.length <= 2000)).toBe(true)
  const ms = fastestCold(
    () => longBodyBank.map((item) => ({ ...item })),
    (entries) => {
      const hits = searchBank(entries, 'residual', { subject: outsideSitting })
      expect(hits.length).toBeGreaterThan(0)
    },
  )
  console.info(`first cold searchBank (2,000 entries, 2,000-char bodies): ${ms.toFixed(2)} ms`)
  expect(ms).toBeLessThanOrEqual(120)
})

// The review queue at capacity: forty Beat boards of checkpoints with fresh variants, the
// 4,000-record evidence cap spread across them, and the full 2,000-entry bank. Every entry
// is invented, as above.
const boardCount = 40
const reviewBeat = (title: string): Beat =>
  beat.parse({
    kind: 'beat',
    version: 1,
    title,
    archetype: 'synthesis',
    stages: [0, 1].map((stage) => ({
      id: 'stage-' + stage,
      label: 'Stage ' + (stage + 1),
      blocks: [
        { kind: 'explain', steps: [{ say: 'A residual is the observed value minus the fitted one.' }] },
        ...[0, 1].map((block) => ({
          kind: 'checkpoint' as const,
          prompt: `Find the residual for x = ${stage}${block}.`,
          answerExpr: String(stage + block + 1),
          why: 'Subtract the fitted value from the observed one.',
          variants: [1, 2].map((variant) => ({
            prompt: `Find the residual for x = ${stage}${block}${variant}.`,
            answerExpr: String(stage + block + variant + 1),
            why: 'Subtract the fitted value from the observed one.',
          })),
        })),
      ],
    })),
  })

const reviewBoards = Array.from({ length: boardCount }, (_, board) => reviewBeat('Board ' + board))

// The task ids a review can record for one board, in the same way the Beat does.
const reviewTasks = reviewBoards.flatMap((tool) =>
  tool.stages.flatMap((stage, sIdx) =>
    stage.blocks.flatMap((block, bIdx) =>
      block.kind !== 'checkpoint'
        ? []
        : [block.prompt, ...(block.variants ?? []).map((variant) => variant.prompt)].map((prompt) =>
            evidenceTaskId(beatTaskKey(tool, sIdx, bIdx, prompt)),
          ),
    ),
  ),
)

const reviewEvidence: EvidenceRecord[] = Array.from({ length: records }, (_, i) => {
  const result = results[i % results.length]!
  return {
    id: 'review-' + i,
    thread: 'main',
    at: start + i * hour,
    day: day(i),
    topicId: topicId(i),
    board: i % boardCount,
    step: i % 2,
    task: reviewTasks[i % reviewTasks.length]!,
    result,
    keyed: result === 'match' || result === 'mismatch',
    help: helps[i % helps.length]!,
  }
})

const reviewData: Subject = {
  ...data,
  threads: [
    {
      id: 'main',
      name: 'Getting started',
      entries: reviewBoards.map((tool, board) => ({ ...localEntry(tool), topicId: topicId(board) })),
      current: 0,
      draft: '',
    },
  ],
  evidence: reviewEvidence,
}

// The learner's own day for a stored time; these fixtures are written in UTC.
const localDayOf = (at: number) => new Date(at).toISOString().slice(0, 10)

test('the review queue derives in 30 ms or less at capacity', () => {
  expect(subject.safeParse(reviewData).success).toBe(true)
  const review = dueReview(reviewData, now, day(records), localDayOf)
  expect(review.items.length).toBeLessThanOrEqual(review.ceiling)
  const ms = fastest(() => dueReview(reviewData, now, day(records), localDayOf))
  console.info(
    `dueReview: ${ms.toFixed(1)} ms (${review.dueToday} of ${review.backlog} due, ${reviewTasks.length} checkpoint tasks, 2,000 bank entries)`,
  )
  expect(ms).toBeLessThanOrEqual(30)
})

test('opening the Practice card costs 40 ms or less at capacity', () => {
  // What the card does on open: derive the queue once, then look up the block of each item it
  // will serve. Rendering draws one item, not the list, so this is the card's own cost.
  const ms = fastest(() => {
    const review = dueReview(reviewData, now, day(records), localDayOf)
    for (const item of review.items) reviewCheckpoint(reviewData, item)
  })
  console.info(`Practice card open: ${ms.toFixed(1)} ms (dueReview + block for each served item)`)
  expect(ms).toBeLessThanOrEqual(40)
})
