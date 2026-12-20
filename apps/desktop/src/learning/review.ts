import type { BankDrill, EvidenceRecord, ReviewItemRef, ReviewQueue } from '../contracts'
import type { Progress } from './progress'

export type Calendar = {
  addDays(at: number, days: number): number
  exam?: number
}

export function suggestReview({ latest, freshCheck }: Progress, calendar: Calendar) {
  if (!latest) return null
  const assisted = latest.assisted || latest.revealed
  const reason = freshCheck ? 'Check the reasoning on a fresh example.'
    : assisted ? 'Try without the earlier help.' : 'Check what you remember after a break.'
  const at = calendar.addDays(latest.at, assisted || freshCheck ? 1 : 3)
  if (calendar.exam && calendar.exam > latest.at && calendar.exam < at) {
    return { at: calendar.exam, reason: 'Review sooner because of your exam.' }
  }
  return { at, reason }
}

// The review queue is local and fixed. An item's next day comes from the ladder below,
// measured from its last success: one day for something just learned, then 3, 7, 16 and 35
// as it keeps coming back clean. Only a clean keyed match (or a retention one, which is also
// clean) steps the ladder up; a success with help holds its rung rather than climbing.
// A miss, or seeing the answer, puts the item back on the first rung. A park is a pause,
// not a failure, so it leaves the schedule where it was.

const dayMs = 86_400_000

// Days after the last success. The last rung is where a steady item rests. A bank entry's
// drill step indexes this same ladder, so `maxDrillStep` is its last index.
export const reviewLadder = [1, 3, 7, 16, 35] as const
// A day's queue never grows past this, however much is overdue.
export const reviewCeiling = 12
// A deliberately rough planning figure, not a measurement of this learner.
export const reviewItemSeconds = 40
// The retention claim needs a week between successes on the same item.
export const retentionDays = 7

const helped = (help: EvidenceRecord['help']) =>
  help.hint > 0 || help.walkthrough || help.visual || !!help.reference || help.revealed
const solved = (record: EvidenceRecord) => record.result === 'match' || record.result === 'continue'
// The same route to independence as steps.ts: a keyed match with no help of any kind.
const clean = (record: EvidenceRecord) =>
  record.result === 'match' && record.keyed && !helped(record.help)

// Days are counted as whole days since 1970-01-01, from the day string itself. Portable
// code has no Date, so the calendar is arithmetic: Hinnant's civil-date conversion, the
// same one brief.ts does its own day maths with.
function civilDays(day: string) {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  const adjusted = month <= 2 ? year - 1 : year
  const era = Math.floor(adjusted / 400)
  const yearOfEra = adjusted - era * 400
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + date - 1
  return era * 146097 + yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear
}

const unixEpoch = civilDays('1970-01-01')

export function dayNumber(day: string) {
  return civilDays(day) - unixEpoch
}

export function addDays(day: string, days: number) {
  return dayOfCivil(civilDays(day) + days)
}

// A park is a pause until the day it names, and the day it names is the day it comes back.
// The review queue and Today both read this one boundary, so a park returning today is served
// again and offered again rather than waiting one more day in each place differently.
export function parkReturned(returnBy: string, today: string) {
  return dayNumber(returnBy) <= dayNumber(today)
}

function dayOfCivil(number: number) {
  const era = Math.floor(number / 146097)
  const dayOfEra = number - era * 146097
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  )
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100))
  const months = Math.floor((5 * dayOfYear + 2) / 153)
  const date = dayOfYear - Math.floor((153 * months + 2) / 5) + 1
  const month = months < 10 ? months + 3 : months - 9
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0)
  return `${year}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`
}

// What a card is handed: one thing to review, where it lives, and how to serve it.
export type ReviewCandidate = {
  id: string
  ref: ReviewItemRef
  // The block's own prompt (or a bank entry's title): what a recall prompt asks.
  title: string
  topic?: string
  // Every prompt the item can be served under: the block's own first, then each fresh
  // variant in order. A bank entry has only its title.
  prompts: readonly string[]
  // The task id each prompt records under, in the same order. A bank entry has none.
  tasks: readonly string[]
  // How many fresh variants the checkpoint offers; zero for a bank entry.
  variants: number
  // The Beat stage holding the checkpoint, which is also the step a park names.
  stage?: number
  // A confirmed bank entry: when it was confirmed and its last drill.
  confirmedAt?: number
  drill?: BankDrill
  retry?: { day: string; at: number }
}

export type ReviewItem = {
  id: string
  ref: ReviewItemRef
  title: string
  topic?: string
  // Fresh when a variant is left, so the answer the learner saw in the Beat is not re-asked.
  kind: 'fresh' | 'recall'
  // The variant index to serve: 1 is the checkpoint's first fresh variant, never its
  // original prompt. Absent for a recall prompt.
  variant?: number
  // The day it is due, already moved by any deferral, and how far past that day it is.
  due: string
  overdue: number
  // The rung reached on the ladder, and the day of the last success.
  step: number
  lastSuccess?: string
}

type ReviewSchedule = { step: number; due: string; lastSuccess?: string }

function scheduleFrom(records: readonly EvidenceRecord[], today: string): ReviewSchedule {
  let step = -1
  let due = today
  let lastSuccess: string | undefined
  for (const record of [...records].sort((left, right) => left.at - right.at)) {
    if (record.result === 'parked') continue
    if (solved(record)) {
      lastSuccess = record.day
      // The first success puts the item on the ladder; each later clean one climbs a rung.
      if (step < 0) step = 0
      else if (clean(record)) step = Math.min(step + 1, reviewLadder.length - 1)
      due = addDays(record.day, reviewLadder[Math.max(0, step)]!)
      continue
    }
    // A miss, or seeing the answer, sends it back to the first rung.
    step = 0
    due = addDays(record.day, reviewLadder[0]!)
  }
  return { step: Math.max(0, step), due, ...(lastSuccess ? { lastSuccess } : {}) }
}

// A bank entry's rung, from the step its last drill reached. A clean right climbs a rung,
// any miss (the checker's, the learner's own, or a shown answer) resets it, and a self-marked
// right holds it: the learner's own mark is not a clean right, so it cannot climb. Old
// drills have no step and read as rung 0.
function drillStep(drill: BankDrill | undefined) {
  if (!drill || drill.step === undefined) return 0
  return Math.min(reviewLadder.length - 1, Math.max(0, drill.step))
}

// A bank entry's day. Its drill stores a time, so the day is the learner's own: the app
// passes the same local-day function it uses for `today`. An entry never drilled is due
// the day after it was confirmed, so a full bank does not arrive all at once.
function drillSchedule(
  candidate: Pick<ReviewCandidate, 'drill' | 'confirmedAt'>,
  today: string,
  dayOf: (at: number) => string,
): ReviewSchedule {
  const drill = candidate.drill
  const step = drillStep(drill)
  const from = drill ? dayOf(drill.at) : candidate.confirmedAt === undefined ? today : dayOf(candidate.confirmedAt)
  return {
    step,
    due: addDays(from, reviewLadder[step]!),
    ...(drill?.outcome === 'correct' ? { lastSuccess: from } : {}),
  }
}

// The last keyed success on one item, across all of its variants, before `at`. It is the
// anchor the week is measured from, so an unkeyed `continue` never starts that clock: a
// reviewed answer is not a local check the learner passed. Help is allowed on the anchor,
// because the ladder already holds a helped success at its rung; the attempt being written
// is the one that must be clean.
function lastSuccessOn(
  candidate: Pick<ReviewCandidate, 'tasks'>,
  evidence: readonly EvidenceRecord[],
  at: number,
): EvidenceRecord | undefined {
  const tasks = new Set(candidate.tasks)
  let last: EvidenceRecord | undefined
  for (const record of evidence) {
    if (record.at > at || !tasks.has(record.task)) continue
    if (record.result !== 'match' || !record.keyed) continue
    if (!last || record.at >= last.at) last = record
  }
  return last
}

// A week is only a week if nothing happened on the item in between. A miss on another
// variant, or an attempt where the answer was seen, means the success is not what is being
// shown again. A park is a pause rather than an attempt, so it does not break the week.
function attemptedSince(
  candidate: Pick<ReviewCandidate, 'tasks'>,
  evidence: readonly EvidenceRecord[],
  anchor: EvidenceRecord,
  at: number,
) {
  const tasks = new Set(candidate.tasks)
  return evidence.some(
    (record) =>
      record.at > anchor.at && record.at <= at && tasks.has(record.task) && record.result !== 'parked',
  )
}

// Has this prompt already been tried? Any attempt counts, even one where the answer was
// seen: the point is that the learner cannot be served the same prompt as fresh again.
function attempted(docs: Map<string, EvidenceRecord[]>, task: string | undefined) {
  return !!task && (docs.get(task) ?? []).some((record) => record.result !== 'parked')
}

// The first fresh variant still unused. Variant 1 is the checkpoint's first fresh prompt,
// never its original; when every variant has been tried the item becomes a recall prompt.
function nextVariant(candidate: ReviewCandidate, docs: Map<string, EvidenceRecord[]>): number | undefined {
  if (candidate.ref.kind !== 'checkpoint' || candidate.variants <= 0) return undefined
  for (let index = 1; index <= candidate.variants; index++) {
    if (!attempted(docs, candidate.tasks[index])) return index
  }
  return undefined
}

// Retention is earned, not assumed: the item must be served on a fresh variant, its last
// keyed success must be at least a week old, and nothing may have been attempted on the item
// since. The attempt's own cleanliness is the caller's check, because only the record being
// written knows what help it had (including pending help the evidence path merges in).
export function earnsRetention(
  candidate: Pick<ReviewCandidate, 'tasks' | 'variants'>,
  evidence: readonly EvidenceRecord[],
  at: number,
  variant: number | undefined,
): boolean {
  if (!variant || variant < 1 || variant > candidate.variants) return false
  const last = lastSuccessOn(candidate, evidence, at)
  if (!last || at - last.at < retentionDays * dayMs) return false
  return !attemptedSince(candidate, evidence, last, at)
}

export type ReviewPlan = {
  // Today's items, in the order the ladder and the ceiling give them: Beat items first,
  // then interview retries and the bank entries the half-ceiling leaves room for.
  items: ReviewItem[]
  // Everything due now, including what the ceiling holds back for later days.
  backlog: number
  ceiling: number
  // The first day after today on which anything already practised comes back, for a card's
  // one-line summary. It is the same schedule, read for the days ahead instead of today.
  next?: string
}

// The day's queue. `evidence` must already be effective evidence: a disputed key stops its
// task counting here exactly as it does on the path, so a frozen item leaves the queue.
// `tried` is every stored attempt, effective or frozen: a prompt the learner has already
// answered is spent even when a dispute means it no longer counts. `dayOf` turns a stored
// time into the learner's own calendar day, so a drill either side of midnight lands on the
// same day the clock would write.
export function planReview(
  candidates: readonly ReviewCandidate[],
  evidence: readonly EvidenceRecord[],
  queue: ReviewQueue | undefined,
  today: string,
  now: number,
  dayOf: (at: number) => string,
  ceiling = reviewCeiling,
  tried: readonly EvidenceRecord[] = evidence,
): ReviewPlan {
  const docs = byTask(evidence, now)
  const attempts = tried === evidence ? docs : byTask(tried, now)
  const deferred = new Map((queue?.deferred ?? []).map((entry) => [entry.item, entry.until]))
  const due: { candidate: ReviewCandidate; item: ReviewItem }[] = []
  const todayNumber = dayNumber(today)
  // The nearest day ahead that anything lands on, named without a second pass over the
  // records. A task with no evidence never enters the queue, so it never sets this either.
  let next: string | undefined
  for (const candidate of candidates) {
    const checkpoint = candidate.ref.kind === 'checkpoint'
    // A checkpoint that has never been attempted is not an item; a bank entry due its
    // first drill is, because confirming it was the learner's own act.
    if (checkpoint && !candidate.tasks.some((task) => docs.has(task))) continue
    if (candidate.retry && candidate.retry.at > now) continue
    const schedule = candidate.retry ? { step: 0, due: candidate.retry.day, lastSuccess: undefined } : checkpoint
      ? scheduleFrom(candidate.tasks.flatMap((task) => docs.get(task) ?? []), today)
      : drillSchedule(candidate, today, dayOf)
    const until = deferred.get(candidate.id)
    const day = until && dayNumber(until) > dayNumber(schedule.due) ? until : schedule.due
    if (dayNumber(day) > todayNumber) {
      if (!next || dayNumber(day) < dayNumber(next)) next = day
      continue
    }
    const variant = checkpoint ? nextVariant(candidate, attempts) : undefined
    const prompt = variant !== undefined ? (candidate.prompts[variant] ?? candidate.title) : candidate.title
    due.push({
      candidate,
      item: {
        id: candidate.id,
        ref: candidate.ref,
        title: prompt,
        ...(candidate.topic ? { topic: candidate.topic } : {}),
        kind: variant !== undefined ? 'fresh' : 'recall',
        ...(variant !== undefined ? { variant } : {}),
        due: day,
        overdue: Math.max(0, todayNumber - dayNumber(day)),
        step: schedule.step,
        ...(schedule.lastSuccess ? { lastSuccess: schedule.lastSuccess } : {}),
      },
    })
  }
  const cap = Math.max(0, ceiling)
  const beat = due.filter(({ candidate }) => candidate.ref.kind !== 'bank').sort((left, right) => {
    const first = left.candidate.retry?.at
    const second = right.candidate.retry?.at
    return (first ?? -1) - (second ?? -1) || byDue(left, right)
  })
  // The bank's own order: a miss last time first, then the oldest due, as the drill pool does.
  const bank = due.filter(({ candidate }) => candidate.ref.kind === 'bank').sort(
    (left, right) => missed(left.candidate) - missed(right.candidate) || byDue(left, right),
  )
  const beatItems = beat.slice(0, cap)
  // Beat items come first. A bank entry fills at most half a day unless no more Beat items
  // are waiting, so a large kept-facts bank can never crowd the learner's own Beats out.
  const bankLimit = Math.max(Math.floor(cap / 2), cap - beatItems.length)
  const bankItems = bank.slice(0, Math.max(0, Math.min(bankLimit, cap - beatItems.length)))
  return {
    items: [...beatItems, ...bankItems].map(({ item }) => item),
    backlog: due.length,
    ceiling: cap,
    ...(next ? { next } : {}),
  }
}

// The soonest day the queue has anything for, read from the same schedules the queue serves.
// One pass and no plan: nothing is materialised, ordered or handed back, so a large subject
// costs the same as a small one and no ceiling has to be raised to see everything. A
// checkpoint with no success or miss yet is unscheduled — a park alone is a pause, not a day
// to come back to — so a quiet subject never invents a far day for the caller to name. A day
// already here stays the day it is, so the caller can tell "today" from a later weekday.
// Never a count and never a judgement.
export function nextDue(
  candidates: readonly ReviewCandidate[],
  evidence: readonly EvidenceRecord[],
  queue: ReviewQueue | undefined,
  today: string,
  now: number,
  dayOf: (at: number) => string,
): string | undefined {
  const docs = byTask(evidence, now)
  const deferred = new Map((queue?.deferred ?? []).map((entry) => [entry.item, entry.until]))
  let soonest: string | undefined
  for (const candidate of candidates) {
    let due: string
    if (candidate.retry) {
      if (candidate.retry.at > now) continue
      due = candidate.retry.day
    } else if (candidate.ref.kind === 'checkpoint') {
      const records = candidate.tasks.flatMap((task) => docs.get(task) ?? [])
      if (!records.some((record) => record.result !== 'parked')) continue
      due = scheduleFrom(records, today).due
    } else {
      due = drillSchedule(candidate, today, dayOf).due
    }
    const until = deferred.get(candidate.id)
    if (until && dayNumber(until) > dayNumber(due)) due = until
    if (!soonest || dayNumber(due) < dayNumber(soonest)) soonest = due
  }
  return soonest
}

function byDue(left: { item: ReviewItem }, right: { item: ReviewItem }) {
  return dayNumber(left.item.due) - dayNumber(right.item.due) || (left.item.id < right.item.id ? -1 : 1)
}

function missed(candidate: ReviewCandidate) {
  return candidate.drill?.outcome === 'wrong' || candidate.drill?.outcome === 'self-wrong' ? 0 : 1
}

// Records grouped by task, capped at `now`, so a plan over 4,000 records is one pass.
function byTask(evidence: readonly EvidenceRecord[], now: number) {
  const docs = new Map<string, EvidenceRecord[]>()
  for (const record of evidence) {
    if (record.at > now) continue
    const list = docs.get(record.task)
    if (list) list.push(record)
    else docs.set(record.task, [record])
  }
  return docs
}
