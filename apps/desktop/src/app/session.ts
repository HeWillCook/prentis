import { slipLabels, type EvidenceRecord, type Subject } from '../contracts'
import { dayNumber, effectiveEvidence } from '../learning'
import { nextReviewDay, reviewCandidates } from './review'

// What one visit to a subject changed, said once when the learner leaves it (LA28). It
// compares the subject as the room opened with the subject at leave and names the four
// facts the study-system spec lists, in its order: entries confirmed, items added to
// review, a slip class seen twice, the next due day. No score, no streak, no praise, and no
// new storage. The line is local and dismissible; nothing here reaches the teacher.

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

// A kept fact counts once it is confirmed and stays confirmed at leave. An entry added and
// confirmed in the same visit counts, and a confirm taken back with Undo counts nothing,
// because the comparison is with the bank as it was when the room opened.
function confirmedEntries(before: Subject, after: Subject): number {
  const earlier = new Map((before.bank ?? []).map((entry) => [entry.id, entry.status]))
  return (after.bank ?? []).filter(
    (entry) => entry.status === 'confirmed' && earlier.get(entry.id) !== 'confirmed',
  ).length
}

// Items added to review are the checkpoint candidates the board has now and did not have
// when the room opened, diffed by item id. Bank entries are the kept facts counted above,
// never an item added; and a checkpoint is a candidate whether or not it has been tried.
function addedItems(before: Subject, after: Subject): number {
  const earlier = new Set(
    reviewCandidates(before)
      .filter((candidate) => candidate.ref.kind !== 'bank')
      .map((candidate) => candidate.id),
  )
  return reviewCandidates(after).filter(
    (candidate) => candidate.ref.kind !== 'bank' && !earlier.has(candidate.id),
  ).length
}

// Slips are counted per class for this visit only, by record id, and per task: pressing
// Check twice on the same wrong answer writes two records but is one task seen with that
// slip. Effective evidence only, so a disputed key's records are not slips the learner
// still owns, and a record taken back with Undo is gone from the tail.
function slipTasks(
  before: readonly EvidenceRecord[],
  after: readonly EvidenceRecord[],
  disputes: Subject['keyDisputes'],
): Map<string, Set<string>> {
  const seen = new Set(before.map((record) => record.id))
  const tasks = new Map<string, Set<string>>()
  for (const record of effectiveEvidence(after, disputes)) {
    if (seen.has(record.id) || !record.slip) continue
    const at = tasks.get(record.slip)
    if (at) at.add(record.task)
    else tasks.set(record.slip, new Set([record.task]))
  }
  return tasks
}

export function sessionSummary(
  before: Subject,
  after: Subject,
  now: number,
  dayOf: (at: number) => string,
): SessionSummary | undefined {
  const parts: string[] = []
  const confirmed = confirmedEntries(before, after)
  if (confirmed) parts.push(count(confirmed, 'entry', 'entries') + ' confirmed')
  const added = addedItems(before, after)
  if (added) parts.push(count(added, 'item', 'items') + ' added to review')
  // One slip is noise; the second of its class is the shape worth naming.
  const slips = slipTasks(before.evidence ?? [], after.evidence ?? [], after.keyDisputes)
  for (const [slip, label] of Object.entries(slipLabels)) {
    const seen = slips.get(slip)?.size ?? 0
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
