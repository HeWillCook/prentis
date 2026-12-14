import { slipLabels, type EvidenceRecord, type Subject } from '../contracts'
import { dayNumber } from '../learning'
import { nextReviewDay } from './review'

// What one visit to a subject changed, said once when the learner leaves it (LA28). It
// compares the subject as the room opened with the subject now, and names only the
// differences: no score, no streak, no praise, and no new storage. The line is local and
// dismissible; nothing here reaches the teacher.

export type SessionSummary = {
  // The changed facts in the order the line reads them. A zero is left out.
  parts: string[]
  // The next review's weekday, or 'today' while items already wait; absent when the
  // subject hides clocks or has nothing scheduled.
  nextDue?: string
}

// 1970-01-01 was a Thursday, so the weekday names count from it rather than from a clock.
const weekdays = ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed'] as const

function weekdayName(day: string): string {
  return weekdays[((dayNumber(day) % 7) + 7) % 7]!
}

const count = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many)

// Matched tasks the room did not have when it opened. A task counts once however many
// attempts it took, and a record taken back stops counting with it.
function checkedSteps(before: readonly EvidenceRecord[], after: readonly EvidenceRecord[]): number {
  const already = new Set(before.filter((record) => record.result === 'match').map((record) => record.task))
  const now = new Set(
    after.filter((record) => record.result === 'match' && !already.has(record.task)).map((record) => record.task),
  )
  return now.size
}

// Slips are counted per class for this visit only, by record id, so undoing an attempt
// removes it and re-reading the stored history adds nothing.
function slipCounts(before: readonly EvidenceRecord[], after: readonly EvidenceRecord[]): Map<string, number> {
  const seen = new Set(before.map((record) => record.id))
  const counts = new Map<string, number>()
  for (const record of after) {
    if (seen.has(record.id) || !record.slip) continue
    counts.set(record.slip, (counts.get(record.slip) ?? 0) + 1)
  }
  return counts
}

export function sessionSummary(
  before: Subject,
  after: Subject,
  now: number,
  dayOf: (at: number) => string,
): SessionSummary | undefined {
  const earlier = new Map((before.bank ?? []).map((entry) => [entry.id, entry.status]))
  // An entry that arrived this visit is counted as added, never confirmed again, so one
  // entry cannot read as two changes.
  const confirmed = (after.bank ?? []).filter(
    (entry) => entry.status === 'confirmed' && earlier.get(entry.id) === 'unverified',
  ).length
  const added = (after.bank ?? []).filter((entry) => !earlier.has(entry.id)).length
  const steps = checkedSteps(before.evidence ?? [], after.evidence ?? [])
  const slips = slipCounts(before.evidence ?? [], after.evidence ?? [])
  const parts: string[] = []
  if (confirmed) parts.push(count(confirmed, 'entry', 'entries') + ' confirmed')
  if (added) parts.push(count(added, 'entry', 'entries') + ' added')
  if (steps) parts.push(count(steps, 'step', 'steps') + ' checked')
  // One slip is noise; the second of its class is the shape worth naming.
  for (const [slip, label] of Object.entries(slipLabels)) {
    const seen = slips.get(slip) ?? 0
    if (seen >= 2) parts.push(label + ' seen ' + seen + '×')
  }
  // Nothing changed means no line at all, even when a review is due.
  if (!parts.length) return undefined
  const today = dayOf(now)
  const next = after.access?.clock === false ? undefined : nextReviewDay(after, now, today, dayOf)
  return {
    parts,
    ...(next ? { nextDue: dayNumber(next) <= dayNumber(today) ? 'today' : weekdayName(next) } : {}),
  }
}
