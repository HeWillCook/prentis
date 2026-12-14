import type { DrillOutcome, EvidenceRecord, ReviewItemRef, ReviewQueue } from '../contracts'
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

// Days after the last success. The last rung is where a steady item rests.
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

// A timestamp's day. Unix time counts seconds from midnight UTC, so this is the UTC day:
// the only day a stored time can be read as without a clock.
export const dayOf = (at: number) => dayOfCivil(unixEpoch + Math.floor(at / dayMs))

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
  title: string
  topic?: string
  // Every task id an attempt on this item could be recorded under, one per prompt: the
  // block's own prompt first, then each fresh variant. A bank entry has none.
  tasks: readonly string[]
  // How many fresh variants the learner has already used. The next one is `used + 1`.
  used: number
  // How many fresh variants the checkpoint offers.
  variants: number
  // A bank entry keeps only its last drill, so that is all its schedule can read.
  drill?: { at: number; outcome: DrillOutcome }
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

export type ReviewSchedule = { step: number; due: string; lastSuccess?: string }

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

// A bank entry's day from its last drill. The bank keeps one outcome and nothing else, so
// there is no run of clean drills to climb: every drilled entry sits on the first rung, and
// an entry never drilled is due now. A drill is a memory aid, not evidence. It stores only a
// time, so its day is the UTC one: a day either side of midnight changes when an item
// appears, never what it counts for.
function drillSchedule(drill: ReviewCandidate['drill'], today: string): ReviewSchedule {
  if (!drill) return { step: 0, due: today }
  return {
    step: 0,
    due: addDays(dayOf(drill.at), reviewLadder[0]!),
    ...(drill.outcome === 'correct' ? { lastSuccess: dayOf(drill.at) } : {}),
  }
}

// The schedule for one item, from the evidence it can be recorded under or from its drill.
export function reviewSchedule(
  candidate: ReviewCandidate,
  evidence: readonly EvidenceRecord[],
  today: string,
): ReviewSchedule {
  if (candidate.ref.kind === 'bank') return drillSchedule(candidate.drill, today)
  const tasks = new Set(candidate.tasks)
  return scheduleFrom(
    evidence.filter((record) => tasks.has(record.task)),
    today,
  )
}

// The last success on one item, across all of its variants, before `at`.
export function lastSuccessOn(
  candidate: Pick<ReviewCandidate, 'tasks'>,
  evidence: readonly EvidenceRecord[],
  at: number,
): EvidenceRecord | undefined {
  const tasks = new Set(candidate.tasks)
  let last: EvidenceRecord | undefined
  for (const record of evidence) {
    if (record.at > at || !tasks.has(record.task) || !solved(record)) continue
    if (!last || record.at >= last.at) last = record
  }
  return last
}

// Retention is earned, not assumed: the item must have a fresh variant left, and the last
// success on it must be at least a week old. The attempt's own cleanliness is the caller's
// check, because only the record being written knows what help it had.
export function earnsRetention(
  candidate: Pick<ReviewCandidate, 'tasks' | 'variants' | 'used' | 'ref'>,
  evidence: readonly EvidenceRecord[],
  at: number,
) {
  if (candidate.ref.kind !== 'checkpoint' || candidate.used >= candidate.variants) return false
  const last = lastSuccessOn(candidate, evidence, at)
  return !!last && at - last.at >= retentionDays * dayMs
}

export type ReviewPlan = {
  // Today's items, in the order the ladder and the ceiling give them: oldest first.
  items: ReviewItem[]
  // The items the ceiling holds back, each moved to the day it is re-spread to, so a
  // backlog drains a ceiling at a time instead of arriving as one punishing heap.
  spread: ReviewItem[]
  ceiling: number
}

// The day's queue. `evidence` must already be effective evidence: a disputed key stops its
// task counting here exactly as it does on the path, so a frozen item leaves the queue.
export function planReview(
  candidates: readonly ReviewCandidate[],
  evidence: readonly EvidenceRecord[],
  queue: ReviewQueue | undefined,
  today: string,
  now: number,
  ceiling = reviewCeiling,
): ReviewPlan {
  const docs = byTask(evidence, now)
  const deferred = new Map((queue?.deferred ?? []).map((entry) => [entry.item, entry.until]))
  const due: ReviewItem[] = []
  const todayNumber = dayNumber(today)
  for (const candidate of candidates) {
    const fresh = candidate.ref.kind === 'checkpoint' && candidate.used < candidate.variants
    // A checkpoint that has never been attempted is not an item; a bank entry due its
    // first drill is, because confirming it was the learner's own act.
    if (candidate.ref.kind === 'checkpoint' && !candidate.tasks.some((task) => docs.has(task))) continue
    const schedule =
      candidate.ref.kind === 'bank'
        ? drillSchedule(candidate.drill, today)
        : scheduleFrom(candidate.tasks.flatMap((task) => docs.get(task) ?? []), today)
    const until = deferred.get(candidate.id)
    const day = until && dayNumber(until) > dayNumber(schedule.due) ? until : schedule.due
    if (dayNumber(day) > todayNumber) continue
    due.push({
      id: candidate.id,
      ref: candidate.ref,
      title: candidate.title,
      ...(candidate.topic ? { topic: candidate.topic } : {}),
      kind: fresh ? 'fresh' : 'recall',
      ...(fresh ? { variant: candidate.used + 1 } : {}),
      due: day,
      overdue: Math.max(0, todayNumber - dayNumber(day)),
      step: schedule.step,
      ...(schedule.lastSuccess ? { lastSuccess: schedule.lastSuccess } : {}),
    })
  }
  due.sort((left, right) => dayNumber(left.due) - dayNumber(right.due) || (left.id < right.id ? -1 : 1))
  const items = due.slice(0, Math.max(0, ceiling))
  const spread = due.slice(Math.max(0, ceiling)).map((item, index) => ({
    ...item,
    due: addDays(today, Math.floor(index / Math.max(1, ceiling)) + 1),
    overdue: 0,
  }))
  return { items, spread, ceiling }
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
