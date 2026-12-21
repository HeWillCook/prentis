import {
  examImportReply,
  type ExamShare,
  type Install,
  type TeacherModel,
  examQuestion as examQuestionSchema,
  examQuestionProposal,
  maxExamQuestions,
  type ExamImportReply,
  type ExamQuestion,
  type Item,
  type ItemType,
  type SittingResult,
  type Subject,
} from '../contracts'
import { sittingAllows, taskHash } from '../learning'
import { checkExamAnswer } from './examCheck'
import type { Clock } from './memory'

// Practice exams (ADR 0017). The learner adds a practice exam to the subject and the teacher
// suggests each question with a key. The learner tries a question first and marks it after:
// they keep or fix the suggested key, and only then does the local checker compare their
// answer. A suggested key is untrusted data that no checker reads. Exam questions count in a
// sitting's score and review only; they never write topic evidence or move the path.

export type ExamResult = { data: Subject; reason?: string }
export type ExamProposal = ExamResult & { added: number; duplicates: number; invalid: number; overCap: number }

const examLock = (data: Subject): string | undefined => {
  const permission = sittingAllows(data, 'practice-exam')
  return permission.allowed ? undefined : permission.refusal
}

const stemKey = (stem: string) => stem.toLowerCase().replace(/\s+/g, ' ').trim()

const typeOf = (question: ExamQuestion): ItemType =>
  question.answer === 'number' ? 'numeric' : question.answer === 'expression' ? 'symbolic' : 'written'

export const examItemId = (question: Pick<ExamQuestion, 'id'>) => `item-${taskHash(['exam', question.id].join('\n'))}`

function toItem(question: ExamQuestion): Item {
  return {
    id: examItemId(question),
    stem: question.stem,
    key: question.key,
    type: typeOf(question),
    ...(question.topic ? { topic: question.topic } : {}),
    ref: { kind: 'exam', question: question.id },
  }
}

/** Every question from one practice exam, suggested keys included, in the exam's order. */
export function examItems(data: Subject, sourceId: string): Item[] {
  return (data.examQuestions ?? []).filter((q) => q.source.uploadId === sourceId).map(toItem)
}

/** Kept exam questions, which feed mixed sets and sittings like any other item. */
export function keptExamItems(data: Subject): Item[] {
  return (data.examQuestions ?? []).filter((q) => q.status === 'kept').map(toItem)
}

/** Every exam question as an item, for the sitting that serves a whole practice exam. */
export function allExamItems(data: Subject): Item[] {
  return (data.examQuestions ?? []).map(toItem)
}

export function examQuestionFor(data: Subject, item: Pick<Item, 'ref'>): ExamQuestion | undefined {
  const ref = item.ref
  if (ref.kind !== 'exam') return undefined
  return (data.examQuestions ?? []).find((q) => q.id === ref.question)
}

/** The practice exams this subject holds questions from, in source order. */
export function practiceExams(data: Subject): { sourceId: string; name: string; questions: number; suggested: number }[] {
  const questions = data.examQuestions ?? []
  return data.sources
    .filter((source) => questions.some((q) => q.source.uploadId === source.id))
    .map((source) => {
      const own = questions.filter((q) => q.source.uploadId === source.id)
      return {
        sourceId: source.id,
        name: source.name,
        questions: own.length,
        suggested: own.filter((q) => q.status === 'suggested').length,
      }
    })
}

/**
 * The teacher's suggested questions for one file. Each candidate is checked against the
 * question shape; the app assigns id, status, source and time. A question already held from
 * this file (the same stem) is skipped rather than kept twice.
 */
export function proposeExamQuestions(
  data: Subject,
  sourceId: string,
  candidates: readonly unknown[],
  clock: Clock,
): ExamProposal {
  const none = { added: 0, duplicates: 0, invalid: 0, overCap: 0 }
  const locked = examLock(data)
  if (locked) return { data, ...none, reason: locked }
  const source = data.sources.find((candidate) => candidate.id === sourceId)
  if (!source) return { data, ...none, reason: 'That file is no longer in this subject.' }
  const held = data.examQuestions ?? []
  const seen = new Set(held.filter((q) => q.source.uploadId === sourceId).map((q) => stemKey(q.stem)))
  const added: ExamQuestion[] = []
  let duplicates = 0
  let invalid = 0
  let overCap = 0
  for (const candidate of candidates) {
    const proposal = examQuestionProposal.safeParse(candidate)
    if (!proposal.success) {
      invalid++
      continue
    }
    const { page, ...rest } = proposal.data
    const parsed = examQuestionSchema.safeParse({
      ...rest,
      id: clock.id(),
      source: { uploadId: source.id, label: source.name.slice(0, 200), ...(page ? { page } : {}) },
      status: 'suggested',
      createdAt: clock.now,
      updatedAt: clock.now,
    })
    if (!parsed.success) {
      invalid++
      continue
    }
    const key = stemKey(parsed.data.stem)
    if (seen.has(key)) {
      duplicates++
      continue
    }
    if (held.length + added.length >= maxExamQuestions) {
      overCap++
      continue
    }
    seen.add(key)
    added.push(parsed.data)
  }
  const reason = [
    duplicates ? `${duplicates} ${duplicates === 1 ? 'was' : 'were'} already here.` : '',
    invalid ? `${invalid} could not be used.` : '',
    overCap ? `${overCap} did not fit: a subject holds at most ${maxExamQuestions} exam questions.` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const counts = { added: added.length, duplicates, invalid, overCap, ...(reason ? { reason } : {}) }
  if (!added.length) return { data, ...counts }
  return { data: { ...data, examQuestions: [...held, ...added] }, ...counts }
}

function updateQuestion(
  data: Subject,
  id: string,
  change: (question: ExamQuestion) => ExamQuestion | string,
): ExamResult {
  const locked = examLock(data)
  if (locked) return { data, reason: locked }
  const questions = data.examQuestions ?? []
  const current = questions.find((q) => q.id === id)
  if (!current) return { data, reason: 'That question is no longer here.' }
  const next = change(current)
  if (typeof next === 'string') return { data, reason: next }
  const parsed = examQuestionSchema.safeParse(next)
  if (!parsed.success) return { data, reason: 'That key is empty or too long.' }
  return { data: { ...data, examQuestions: questions.map((q) => (q.id === id ? parsed.data : q)) } }
}

/** The learner checked the suggested key and it is right. */
export function keepExamKey(data: Subject, id: string, clock: Clock): ExamResult {
  return updateQuestion(data, id, (q) =>
    q.status === 'kept' ? 'That key is already kept.' : { ...q, status: 'kept', updatedAt: clock.now },
  )
}

/** The learner's own key replaces the suggestion. Writing it is the learner's deliberate act, so it is kept. */
export function fixExamKey(data: Subject, id: string, key: string, clock: Clock): ExamResult {
  return updateQuestion(data, id, (q) => ({ ...q, key: key.trim(), status: 'kept', updatedAt: clock.now }))
}

export function removeExamQuestion(data: Subject, id: string): ExamResult {
  const locked = examLock(data)
  if (locked) return { data, reason: locked }
  const questions = data.examQuestions ?? []
  if (!questions.some((q) => q.id === id)) return { data, reason: 'That question is no longer here.' }
  const rest = questions.filter((q) => q.id !== id)
  const next: Subject = { ...data }
  if (rest.length) next.examQuestions = rest
  else delete next.examQuestions
  return { data: next }
}

/**
 * Mark one exam answer from the last submitted sitting, after its key is kept. A number or
 * expression is compared by the local checker; written working takes the learner's own mark.
 * The result changes the sitting's score only: no evidence is written.
 */
export function markSittingExamQuestion(data: Subject, itemId: string, own?: boolean): ExamResult {
  const sitting = data.sitting
  if (sitting?.status !== 'submitted') return { data, reason: 'Submit the sitting before marking.' }
  const result = sitting.results?.[itemId]
  if (!result) return { data, reason: 'That question was not in this sitting.' }
  if (result.judged) return { data, reason: 'That answer is already marked.' }
  if (result.changed) return { data, reason: 'It changed during the sitting and cannot be marked.' }
  if (!result.answered) return { data, reason: 'There is no answer to mark.' }
  const item = allExamItems(data).find((candidate) => candidate.id === itemId)
  const question = item && examQuestionFor(data, item)
  if (!question) return { data, reason: 'That question is no longer here.' }
  if (question.status !== 'kept') return { data, reason: 'Keep or fix the key before marking.' }
  let marked: SittingResult
  if (question.answer === 'written') {
    if (own === undefined) return { data, reason: 'Compare with the key and mark it yourself.' }
    marked = { ...result, judged: true, correct: own, keyed: false }
  } else {
    const checked = checkExamAnswer(question, result.input)
    if (!checked) {
      if (own === undefined) return { data, reason: 'The checker can’t read that form: compare with the key and mark it yourself.' }
      marked = { ...result, judged: true, correct: own, keyed: false }
    } else {
      marked = {
        ...result,
        judged: true,
        correct: checked.matches,
        keyed: true,
        ...(checked.slip && !checked.matches ? { slip: checked.slip } : {}),
      }
    }
  }
  return {
    data: { ...data, sitting: { ...sitting, results: { ...sitting.results, [itemId]: marked } } },
  }
}

/**
 * The teacher's reply on the practice-exam lane: one JSON object, perhaps in a code fence or
 * after a short preface. Anything that is not exactly `{questions, note?}` is refused; each
 * question is checked again by `proposeExamQuestions`.
 */
export function parseExamReply(text: string): ExamImportReply | undefined {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1]
  const body = fenced ?? text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const parsed = examImportReply.safeParse(JSON.parse(body.slice(start, end + 1)))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

// The host's own ceilings for one read, repeated here so the app splits an exam before the
// host would refuse it. Every page is read: a long exam becomes several reads, never a trim.
export const examReadLimits = { pages: 24, pageChars: 6000, bytes: 40_000 } as const

export type ExamPage = { page: number; text: string }

const utf8 = (text: string) => new TextEncoder().encode(text).length

/**
 * Split a practice exam's page text into reads the host accepts. Blank pages are skipped; a
 * page over the per-page ceiling, or a file with no text at all, is refused with a reason.
 */
export function examReads(pages: readonly ExamPage[]): { reads: ExamPage[][]; reason?: string } {
  const kept = pages
    .map((page) => ({ page: page.page, text: page.text.replace(/[ \t]+/g, ' ').trim() }))
    .filter((page) => page.text.length > 0)
  if (!kept.length) {
    return { reads: [], reason: 'This file has no text the teacher can read. A scanned exam needs its text first.' }
  }
  const long = kept.find((page) => [...page.text].length > examReadLimits.pageChars)
  if (long) return { reads: [], reason: `Page ${long.page} has more text than the teacher can read at once.` }
  const reads: ExamPage[][] = []
  let current: ExamPage[] = []
  let bytes = 0
  for (const page of kept) {
    const size = utf8(page.text)
    if (current.length && (current.length >= examReadLimits.pages || bytes + size > examReadLimits.bytes)) {
      reads.push(current)
      current = []
      bytes = 0
    }
    current.push(page)
    bytes += size
  }
  if (current.length) reads.push(current)
  return { reads }
}

/** One read's share. Refused during a sitting, and for a file the subject no longer holds. */
export function examShare(
  data: Subject,
  revision: number,
  install: Install,
  model: TeacherModel,
  sourceId: string,
  pages: ExamPage[],
): { share?: ExamShare; reason?: string } {
  const locked = examLock(data)
  if (locked) return { reason: locked }
  if (!data.sources.some((source) => source.id === sourceId)) return { reason: 'That file is no longer in this subject.' }
  return { share: { id: data.id, revision, install, model, exam: { source: sourceId, pages } } }
}
