import type { Subject } from '../contracts'
import { activeSitting, type SittingContext } from './sittingState'

export { activeSitting, examDate, outsideSitting, type SittingContext } from './sittingState'

// One gate for every help path. A sitting is the strictest mode: hints, walkthroughs,
// visuals, chat, composer sends, reveals, fresh variants, review and ordinary evidence
// recording are all off while it is active. The one exception is a bank lookup of an entry
// on the exam's reference-parity sheet (the learner's saved sheet entries).
export const sittingHelpKinds = [
  'hint',
  'walkthrough',
  'visual',
  'chat',
  'composer',
  'lookup',
  'local-answer',
  'reference',
  'bank-open',
  'bank-edit',
  'practice-exam',
  'sheet',
  'reveal',
  'fresh-variant',
  'teacher-check',
  'park',
  'review',
  'evidence',
] as const
export type SittingHelpKind = (typeof sittingHelpKinds)[number]

export const sittingLookupKinds = ['lookup', 'local-answer', 'reference'] as const
type SittingLookupKind = (typeof sittingLookupKinds)[number]

export type SittingPermission = { allowed: true } | { allowed: false; refusal: string }

// Every non-lookup channel has a refusal. Adding a kind without a row is a type error.
const sittingRefusals: Record<Exclude<SittingHelpKind, SittingLookupKind>, string> = {
  hint: 'Hints are off during a sitting. Finish or abandon the sitting first.',
  walkthrough: 'Walkthroughs are off during a sitting. Finish or abandon the sitting first.',
  visual: 'Visual help is off during a sitting. Finish or abandon the sitting first.',
  chat: 'Chat is off until you submit the sitting.',
  composer: 'Messages are off until you submit the sitting.',
  'bank-open': 'Your bank is closed during a sitting. Only the exam sheet is available.',
  'bank-edit': 'Your bank cannot change during a sitting.',
  'practice-exam': 'Practice exams cannot change during a sitting.',
  sheet: 'Your exam sheet is frozen during a sitting.',
  reveal: 'Answers stay hidden until you submit the sitting.',
  'fresh-variant': 'A fresh variant is not available during a sitting.',
  'teacher-check': 'Your teacher is unavailable during a sitting.',
  park: 'Steps cannot be parked during a sitting.',
  review: 'Review is unavailable during a sitting.',
  evidence: 'Only sitting answers record evidence during a sitting.',
}

function lookupKind(kind: SittingHelpKind): kind is SittingLookupKind {
  return (sittingLookupKinds as readonly string[]).includes(kind)
}

/**
 * The single portable gate. Every help-serving function takes a SittingContext and calls
 * this; during an active sitting only a lookup of an entry on the saved sheet is allowed.
 */
export function sittingAllows(
  subject: SittingContext,
  kind: SittingHelpKind,
  options: { entryId?: string } = {},
): SittingPermission {
  if (!activeSitting(subject)) return { allowed: true }
  if (lookupKind(kind)) {
    if (options.entryId && (subject.sheet?.entryIds ?? []).includes(options.entryId)) {
      return { allowed: true }
    }
    return {
      allowed: false,
      refusal: 'During a sitting you can only look up entries on your exam sheet.',
    }
  }
  return { allowed: false, refusal: sittingRefusals[kind] }
}
