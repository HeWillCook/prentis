import { z } from 'zod'
import { id } from './activity'

// Bounds for saved highlights. The writing desk was removed (ADR 0014); a stored draft still
// parses so no saved subject is rejected, but nothing shows or sends it.
export const writingLimits = {
  title: 160,
  outline: 12000,
  body: 60000,
  checked: 50,
  checkedItem: 200,
  clips: 200,
  clipPage: 2000,
  clipText: 2000,
  versions: 8,
  versionLabel: 80,
  clipNote: 1000,
  clipTag: 24,
  clipTags: 5,
} as const

// A saved snapshot of the learner's own draft. Restoring one first saves the current text,
// so going back never loses writing.
export const writingVersion = z.strictObject({
  id,
  at: z.int().nonnegative(),
  label: z.string().max(writingLimits.versionLabel).optional(),
  title: z.string().max(writingLimits.title),
  outline: z.string().max(writingLimits.outline),
  body: z.string().max(writingLimits.body),
})
export type WritingVersion = z.infer<typeof writingVersion>

export const writingDraft = z.strictObject({
  title: z.string().max(writingLimits.title),
  outline: z.string().max(writingLimits.outline),
  body: z.string().max(writingLimits.body),
  stage: z.enum(['outline', 'draft', 'self-check', 'coach']),
  checked: z.array(z.string().max(writingLimits.checkedItem)).max(writingLimits.checked),
  updatedAt: z.int().nonnegative(),
  versions: z.array(writingVersion).max(writingLimits.versions).optional(),
})
export type WritingDraft = z.infer<typeof writingDraft>

export const readerClip = z.strictObject({
  id,
  sourceId: id,
  page: z.int().min(1).max(writingLimits.clipPage),
  text: z.string().max(writingLimits.clipText),
  // Every new note is a highlight. 'card' and 'quote' (and `tags` below) only parse older
  // saves; migrateReaderClips turns them into highlights when a subject opens.
  kind: z.enum(['highlight', 'card', 'quote']),
  createdAt: z.int().nonnegative(),
  // The learner's own note on the passage and its topic (one of the subject's topics).
  note: z.string().max(writingLimits.clipNote).optional(),
  topic: z.string().trim().min(1).max(300).optional(),
  // The teacher sees highlights and their notes (ADR 0014) unless the learner keeps one back.
  private: z.literal(true).optional(),
  tags: z.array(z.string().min(1).max(writingLimits.clipTag)).max(writingLimits.clipTags).optional(),
})
export type ReaderClip = z.infer<typeof readerClip>

// What the teacher receives of the learner's notes. The app packs it under the byte ceiling and
// the host checks the ceiling again; both reject rather than send more (ADR 0014).
export const maxLearnerNotesBytes = 6000
export type TeacherHighlight = { source: string; page: number; passage: string; note?: string; topic?: string }
export type TeacherLessonNote = { lesson: string; topic: string; note: string }
export type TeacherNotes = {
  highlights?: TeacherHighlight[]
  lessonNotes?: TeacherLessonNote[]
  // Shared notes that did not fit under the ceiling.
  notSent?: number
}
