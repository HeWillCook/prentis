import type { LearnerProfile, ProfilePatch, Subject } from '../contracts'
import { guidance } from './guidance'
import { overviewOf } from './memory'

const maxNotes = 24

const privateTextWords = 4

// A stored writing draft, a highlight or a note could identify course work. The teacher sees
// notes in this subject (ADR 0014), so a cross-subject profile note may not quote their phrases,
// even when they carry no topic name.
function repeatsPrivateText(note: string, value: string | undefined): boolean {
  if (!value?.trim()) return false
  const normalizedNote = note.toLowerCase().replace(/\s+/g, ' ').trim()
  for (const line of value.split(/\r?\n/).map((part) => part.toLowerCase().replace(/\s+/g, ' ').trim())) {
    if (line.length >= 6 && normalizedNote.includes(line)) return true
    const words = line.split(' ').filter(Boolean)
    if (words.length < privateTextWords) continue
    for (let at = 0; at + privateTextWords <= words.length; at++) {
      if (normalizedNote.includes(words.slice(at, at + privateTextWords).join(' '))) return true
    }
  }
  return false
}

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
  if (names.some((name) => name.trim().length >= 4 && lower.includes(name.trim().toLowerCase()))) return false
  const writing = data.writing
  const privateWriting = writing
    ? [writing, ...(writing.versions ?? [])].flatMap((draft) => [draft.title, draft.outline, draft.body])
    : []
  if (privateWriting.some((value) => repeatsPrivateText(text, value))) return false
  if (data.threads.some((thread) => thread.entries.some((entry) => repeatsPrivateText(text, entry.annotation)))) return false
  return !(data.clips ?? []).some(
    (clip) => repeatsPrivateText(text, clip.text) || (!!clip.note && repeatsPrivateText(text, clip.note)),
  )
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
