import type { LearnerProfile, ProfilePatch, Subject } from '../contracts'
import { guidance } from './guidance'
import { overviewOf } from './memory'

const maxNotes = 24

// A profile note describes how this learner learns. It must not carry course
// content into other subjects: no math, no numbers, no topic or file names.
export function acceptProfileText(text: string, data: Subject): boolean {
  if (/[$\\]/.test(text) || /\d\.\d|\d{2,}/.test(text)) return false
  const lower = text.toLowerCase()
  const names = [
    ...guidance(data).steps.map((s) => s.topic),
    ...data.topics,
    ...data.sources.map((s) => s.name.replace(/\.[^.]+$/, '')),
    overviewOf(data)?.title ?? '',
  ]
  return !names.some((name) => name.trim().length >= 4 && lower.includes(name.trim().toLowerCase()))
}

export function applyProfile(
  profile: LearnerProfile,
  patch: ProfilePatch,
  data: Subject,
  now: number,
  id: () => string,
): { profile: LearnerProfile; added: number; rejected: number } {
  const removed = new Set(patch.remove ?? [])
  let notes = profile.notes.filter((n) => !removed.has(n.id))
  let added = 0
  let rejected = 0
  for (const note of patch.add ?? []) {
    if (!acceptProfileText(note.text, data)) {
      rejected++
      continue
    }
    notes = [...notes, { id: id(), text: note.text, kind: note.kind, ...(note.basis ? { basis: note.basis } : {}), updated: now }]
    added++
  }
  // What the learner said about themselves outlasts what was inferred.
  while (notes.length > maxNotes) {
    const oldest = (kind: 'said' | 'observed') =>
      notes.filter((n) => n.kind === kind).reduce<(typeof notes)[number] | undefined>(
        (a, n) => (!a || n.updated < a.updated ? n : a),
        undefined,
      )
    const drop = oldest('observed') ?? oldest('said')!
    notes = notes.filter((n) => n !== drop)
  }
  return { profile: { version: 1, notes }, added, rejected }
}
