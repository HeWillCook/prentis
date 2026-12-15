import type { SittingRun, Subject } from '../contracts'

/** The sitting in progress, if any. Only an active sitting locks help. */
export function activeSitting(subject: Subject): SittingRun | undefined {
  return subject.sitting?.status === 'active' ? subject.sitting : undefined
}

/** The exam date comes from the class contract; absent on subjects saved before it existed. */
export function examDate(subject: Subject): string | undefined {
  return subject.contract?.exam?.date
}

/** During an active sitting only saved-sheet entries remain lookupable. */
export function sittingEntries<T extends { id: string }>(
  subject: Subject | undefined,
  entries: T[],
): T[] {
  if (!subject || !activeSitting(subject)) return entries
  const ids = subject.sheet?.entryIds ?? []
  return entries.filter((entry) => ids.includes(entry.id))
}
