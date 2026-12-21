import { expect, test } from 'vitest'
import {
  answer,
  buildMixedSet,
  checkItem,
  examItems,
  examReads,
  examShare,
  fixExamKey,
  itemAnswerSeen,
  keepExamKey,
  markSittingExamQuestion,
  newSubject,
  parseExamReply,
  proposeExamQuestions,
  removeExamQuestion,
  startSitting,
  submit,
  subjectItems,
} from '../src/app'
import { subject, type Subject } from '../src/contracts'

// Practice exams (ADR 0017): the teacher suggests each question and key from a file the
// learner added; the learner marks their own answer against the key after trying it, keeping
// or fixing the key first. A suggested key never reaches a checker, and exam questions count
// in a sitting's score only, never as topic evidence.

const now = 1_800_000_000_000
const day = '2026-12-14'
let seq = 0
const clock = (at = now) => ({ now: at, day, id: () => `x-${++seq}` })
const dayOf = () => day

function base(): Subject {
  const data = newSubject('exam-1', 'Stats')
  return {
    ...data,
    topics: ['Confidence intervals', 'Hypothesis tests', 'Regression'],
    contract: { exam: { date: '2026-12-20' } },
    sources: [{ id: 'final', name: 'Practice final.pdf', disk: { path: 'Practice final.pdf', size: 10, stamp: '1' } }],
  }
}

const proposals = [
  { number: '1', page: 1, stem: 'A sample of $n=25$ has $\\bar x=10$, $s=2$. Find the 95% CI half-width.', key: '0.8256', answer: 'number', table: 't', topic: 'Confidence intervals' },
  { number: '2', page: 1, stem: 'Write the slope of the line through $(0,0)$ and $(a,b)$.', key: 'b/a', answer: 'expression', topic: 'Regression' },
  { number: '3', page: 2, stem: 'State the conclusion of the test at $\\alpha=0.05$.', key: 'Reject H0: there is evidence the mean differs from 10.', answer: 'written', topic: 'Hypothesis tests' },
]

function imported(): Subject {
  const result = proposeExamQuestions(base(), 'final', proposals, clock())
  expect(result.added).toBe(3)
  return result.data
}

test('an old subject without exam questions still parses, and imported questions round-trip', () => {
  expect(subject.parse(JSON.parse(JSON.stringify(base()))).examQuestions).toBeUndefined()
  const data = imported()
  const parsed = subject.parse(JSON.parse(JSON.stringify(data)))
  expect(parsed.examQuestions).toHaveLength(3)
  expect(parsed.examQuestions!.every((q) => q.status === 'suggested')).toBe(true)
  expect(parsed.examQuestions![0]).toMatchObject({ table: 't', number: '1', source: { uploadId: 'final', label: 'Practice final.pdf', page: 1 } })
})

test('the app assigns id, status, source and time; the model cannot', () => {
  const sneaky = [{ ...proposals[0], status: 'kept', id: 'mine' }, { stem: '', key: 'x', answer: 'number' }, 'nonsense']
  const result = proposeExamQuestions(base(), 'final', sneaky as unknown[], clock())
  expect(result.added).toBe(0)
  expect(result.invalid).toBe(3)
  expect(result.reason).toMatch(/3 could not be used/)
})

test('a file the subject does not hold is refused, and repeats are skipped', () => {
  expect(proposeExamQuestions(base(), 'missing', proposals, clock()).reason).toMatch(/no longer in this subject/)
  const again = proposeExamQuestions(imported(), 'final', proposals, clock())
  expect(again.added).toBe(0)
  expect(again.duplicates).toBe(3)
})

test('a suggested key never reaches the checker, and suggested questions stay out of mixed sets and self-built sittings', () => {
  const data = imported()
  const items = examItems(data, 'final')
  expect(items).toHaveLength(3)
  for (const item of items) expect(checkItem(data, item, item.key)).toBeUndefined()
  expect(subjectItems(data).some((item) => item.ref.kind === 'exam')).toBe(false)
  expect(buildMixedSet(data, { day, dayOf }).items.some((item) => item.ref.kind === 'exam')).toBe(false)
  expect(startSitting(data, clock()).reason).toMatch(/needs at least one item/i)
})

test('keeping or fixing a key lets the checker mark number and expression answers; written answers are never auto-marked', () => {
  let data = imported()
  const [ci, slope, written] = data.examQuestions!
  data = keepExamKey(data, ci!.id, clock()).data
  data = fixExamKey(data, slope!.id, 'b / a', clock()).data
  data = keepExamKey(data, written!.id, clock()).data
  const items = examItems(data, 'final')
  expect(checkItem(data, items[0]!, '0.8256')).toMatchObject({ keyed: true, matches: true })
  expect(checkItem(data, items[0]!, '0.9')).toMatchObject({ matches: false })
  expect(checkItem(data, items[1]!, 'b/a')).toMatchObject({ keyed: true, matches: true })
  expect(checkItem(data, items[1]!, 'a/b')).toMatchObject({ matches: false })
  expect(checkItem(data, items[2]!, 'Reject H0')).toBeUndefined()
  expect(data.examQuestions![1]!.key).toBe('b / a')
  expect(data.examQuestions!.every((q) => q.status === 'kept')).toBe(true)
  // Kept questions now feed the ordinary pools.
  expect(subjectItems(data).filter((item) => item.ref.kind === 'exam')).toHaveLength(3)
})

test('names the parser would misread are marked by the learner, never auto-marked', () => {
  const names = proposeExamQuestions(base(), 'final', [{ stem: 'Slope from sums', key: 'Sxy/Sxx', answer: 'expression' }, { stem: 'Half of x over y', key: 'x/2y', answer: 'expression' }], clock())
  let data = names.data
  for (const q of data.examQuestions!) data = keepExamKey(data, q.id, clock()).data
  const [sums, half] = examItems(data, 'final')
  // Read as products, Sxx/Sxy and Sxy/Sxx would compare equal: the checker must abstain.
  expect(checkItem(data, sums!, 'Sxx/Sxy')).toBeUndefined()
  expect(checkItem(data, half!, 'x/(2y)')).toBeUndefined()
  // A number key still compares, within the precision it was written to.
  const fresh = imported()
  const ci = keepExamKey(fresh, fresh.examQuestions![0]!.id, clock()).data
  const item = examItems(ci, 'final')[0]!
  expect(checkItem(ci, item, '0.826')).toMatchObject({ matches: true })
  expect(checkItem(ci, item, '0.85')).toMatchObject({ matches: false })
})

test('a kept key has been seen, so a later try is not a first try', () => {
  let data = imported()
  const id = data.examQuestions![0]!.id
  expect(itemAnswerSeen(data, examItems(data, 'final')[0]!)).toBe(false)
  data = keepExamKey(data, id, clock()).data
  expect(itemAnswerSeen(data, examItems(data, 'final')[0]!)).toBe(true)
})

test('sit the exam with suggested keys, then mark each answer after keeping or fixing its key', () => {
  let data = imported()
  const ids = examItems(data, 'final').map((item) => item.id)
  const started = startSitting(data, clock(), { itemIds: ids })
  expect(started.reason).toBeUndefined()
  data = started.data
  // Nothing about the exam can change while the sitting runs.
  expect(keepExamKey(data, data.examQuestions![0]!.id, clock()).reason).toMatch(/sitting/)
  expect(proposeExamQuestions(data, 'final', [{ ...proposals[0], number: '9', stem: 'New' }], clock()).reason).toMatch(/sitting/)
  expect(removeExamQuestion(data, data.examQuestions![0]!.id).reason).toMatch(/sitting/)
  data = answer(data, ids[0]!, '0.8256', now + 1).data
  data = answer(data, ids[1]!, 'a/b', now + 2).data
  data = answer(data, ids[2]!, 'Reject H0', now + 3).data
  const submitted = submit(data, clock(now + 10), dayOf)
  data = submitted.data
  const results = data.sitting!.results!
  // Every answer waits for its key: nothing is judged and no evidence is written.
  for (const id of ids) expect(results[id]).toMatchObject({ answered: true, judged: false, seen: false })
  expect(data.evidence ?? []).toHaveLength(0)
  // Marking before the key is kept is refused.
  expect(markSittingExamQuestion(data, ids[0]!).reason).toMatch(/Keep or fix the key/)
  const [ci, slope, written] = data.examQuestions!
  data = keepExamKey(data, ci!.id, clock()).data
  data = markSittingExamQuestion(data, ids[0]!).data
  data = keepExamKey(data, slope!.id, clock()).data
  data = markSittingExamQuestion(data, ids[1]!).data
  data = fixExamKey(data, written!.id, 'Reject H0: the mean differs from 10.', clock()).data
  expect(markSittingExamQuestion(data, ids[2]!).reason).toMatch(/mark it yourself/)
  data = markSittingExamQuestion(data, ids[2]!, true).data
  const marked = data.sitting!.results!
  expect(marked[ids[0]!]).toMatchObject({ judged: true, correct: true, keyed: true, seen: false })
  expect(marked[ids[1]!]).toMatchObject({ judged: true, correct: false, keyed: true })
  expect(marked[ids[2]!]).toMatchObject({ judged: true, correct: true, keyed: false })
  // Still a sitting score only: no topic evidence.
  expect(data.evidence ?? []).toHaveLength(0)
  // A marked answer is not marked again.
  expect(markSittingExamQuestion(data, ids[0]!).reason).toMatch(/already marked/)
})

test('parseExamReply accepts one JSON object, with or without a code fence, and nothing else', () => {
  const body = JSON.stringify({ questions: proposals, note: 'Page 3 was a scan.' })
  expect(parseExamReply(body)).toMatchObject({ questions: proposals, note: 'Page 3 was a scan.' })
  expect(parseExamReply('```json\n' + body + '\n```')?.questions).toHaveLength(3)
  expect(parseExamReply('Sure! ' + body)?.questions).toHaveLength(3)
  expect(parseExamReply('{"questions":[],"extra":1}')).toBeUndefined()
  expect(parseExamReply('no json here')).toBeUndefined()
})

test('a long exam is split into reads the host accepts, and every page is read', () => {
  const pages = Array.from({ length: 30 }, (_, at) => ({ page: at + 1, text: `Question ${at + 1}. ` + 'x'.repeat(1900) }))
  const { reads, reason } = examReads([...pages, { page: 31, text: '   ' }])
  expect(reason).toBeUndefined()
  expect(reads.flat().map((page) => page.page)).toEqual(pages.map((page) => page.page))
  for (const read of reads) {
    expect(read.length).toBeLessThanOrEqual(24)
    expect(read.reduce((sum, page) => sum + new TextEncoder().encode(page.text).length, 0)).toBeLessThanOrEqual(40_000)
  }
  expect(examReads([{ page: 1, text: ' ' }]).reason).toMatch(/no text/)
  expect(examReads([{ page: 4, text: 'y'.repeat(6001) }]).reason).toMatch(/Page 4/)
})

test('a read carries only the chosen file and its pages, and none starts during a sitting', () => {
  const data = base()
  const made = examShare(data, 3, 'managed', 'gemini-4-neon-medium', 'final', [{ page: 1, text: 'Q1' }])
  expect(made.share).toEqual({ id: 'exam-1', revision: 3, install: 'managed', model: 'gemini-4-neon-medium', exam: { source: 'final', pages: [{ page: 1, text: 'Q1' }] } })
  expect(examShare(data, 3, 'managed', 'gemini-4-neon-medium', 'gone', []).reason).toMatch(/no longer/)
  const held = imported()
  const sitting = startSitting(held, clock(), { itemIds: examItems(held, 'final').map((item) => item.id) })
  expect(sitting.reason).toBeUndefined()
  expect(examShare(sitting.data, 3, 'managed', 'gemini-4-neon-medium', 'final', [{ page: 1, text: 'Q1' }]).reason).toMatch(/sitting/)
})
