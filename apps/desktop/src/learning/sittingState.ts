import { isCalendarDay, type SittingRun, type Subject } from '../contracts'

// A required context for every function that serves help. A full Subject fits it, and a
// test or call outside a subject can name the no-sitting context explicitly instead of
// omitting it, so the type system prevents a forgotten gate.
export type SittingContext = {
  sitting?: SittingRun
  sheet?: { entryIds: string[]; updatedAt: number }
}

export const outsideSitting: SittingContext = {}

/** The sitting in progress, if any. Only an active sitting locks help. */
export function activeSitting(subject: SittingContext): SittingRun | undefined {
  return subject.sitting?.status === 'active' ? subject.sitting : undefined
}

/** The exam date comes from the class contract; absent on subjects saved before it existed. */
export function examDate(subject: Subject): string | undefined {
  const date = subject.contract?.exam?.date
  return date && isCalendarDay(date) ? date : undefined
}

/** During an active sitting only saved-sheet entries remain lookupable. */
export function sittingEntries<T extends { id: string }>(
  subject: SittingContext | undefined,
  entries: T[],
): T[] {
  if (!subject || !activeSitting(subject)) return entries
  const ids = subject.sheet?.entryIds ?? []
  return entries.filter((entry) => ids.includes(entry.id))
}
