import type { BankCandidate } from './bank'
import { proposeBankEntries } from './bank'
import type { ReaderClip, StoredMaterial, Subject, TeacherHighlight, TeacherLessonNote, TeacherNotes } from '../contracts'
import { maxLearnerNotesBytes, readerClip, writingLimits } from '../contracts'
import { activeSitting, sittingAllows } from '../learning'
import type { Clock } from './memory'
import { currentLessonTopic, notebookPages } from './notebook'

// Highlights are the learner's own saved passages, with an optional note. They are never
// evidence and never a help path. The teacher sees them, and lesson notes, so it can spot gaps
// in understanding, unless the learner keeps one back, and never during a sitting (ADR 0014).
// Banking a selection instead proposes an unverified bank entry from the untrusted page text.
const clipSittingRefusal = 'Reader clips cannot change during a sitting. Finish or abandon the sitting first.'

export type ReaderClipResult = { data: Subject; reason?: string }

function sittingLock(data: Subject, refusal?: string): string | undefined {
  const permission = sittingAllows(data, 'bank-edit')
  return permission.allowed ? undefined : (refusal ?? permission.refusal)
}

function cleanText(text: string): string {
  return typeof text === 'string' ? text.trim() : ''
}

function clipKey(clip: Pick<ReaderClip, 'sourceId' | 'page' | 'text' | 'kind'>): string {
  return JSON.stringify([clip.sourceId, clip.page, clip.kind, cleanText(clip.text).replace(/\s+/g, ' ')])
}

type Selection = { source: StoredMaterial; text: string }

function validateSelection(
  data: Subject,
  sourceId: string,
  page: number,
  text: string,
): Selection | { reason: string } {
  const source = data.sources.find((item) => item.id === sourceId)
  if (!source) return { reason: 'That source is no longer in this subject.' }
  if (!Number.isInteger(page) || page < 1 || page > writingLimits.clipPage) {
    return { reason: `That page is not in this source. Use a whole page from 1 to ${writingLimits.clipPage}.` }
  }
  if (source.count !== undefined && page > source.count) {
    return { reason: 'That page is not in this source.' }
  }
  const clean = cleanText(text)
  if (!clean) return { reason: 'Select some text before saving it.' }
  if (clean.length > writingLimits.clipText) {
    return { reason: `A reader selection holds at most ${writingLimits.clipText} characters.` }
  }
  return { source, text: clean }
}

/** Save a highlight from a file page, with the current lesson's topic when there is one. */
export function saveReaderClip(
  data: Subject,
  sourceId: string,
  page: number,
  text: string,
  clock: Clock,
): ReaderClipResult {
  const locked = sittingLock(data, clipSittingRefusal)
  if (locked) return { data, reason: locked }
  const selection = validateSelection(data, sourceId, page, text)
  if ('reason' in selection) return { data, reason: selection.reason }
  const topic = currentLessonTopic(data)
  const clips = data.clips ?? []
  const candidate: ReaderClip = {
    id: clock.id(),
    sourceId,
    page,
    text: selection.text,
    kind: 'highlight',
    createdAt: clock.now,
    ...(topic ? { topic } : {}),
  }
  const parsed = readerClip.safeParse(candidate)
  if (!parsed.success) return { data, reason: 'That clip is missing something a reader clip needs.' }
  if (clips.some((clip) => clip.id === parsed.data.id)) {
    return { data, reason: 'That clip id is already in use, so the clip was not saved.' }
  }
  if (clips.some((clip) => clipKey(clip) === clipKey(parsed.data))) {
    return { data, reason: 'That passage is already highlighted.' }
  }
  if (clips.length >= writingLimits.clips) {
    return {
      data,
      reason: `You can keep at most ${writingLimits.clips} highlights. Remove one before saving another.`,
    }
  }
  return { data: { ...data, clips: [...clips, parsed.data] } }
}

export function bankReaderSelection(
  data: Subject,
  sourceId: string,
  page: number,
  text: string,
  clock: Clock,
): ReaderClipResult {
  const locked = sittingLock(data)
  if (locked) return { data, reason: locked }
  const selection = validateSelection(data, sourceId, page, text)
  if ('reason' in selection) return { data, reason: selection.reason }
  // A page selection is untrusted source text, so it enters the bank's verify queue
  // unverified and attributed to the upload and page. `by: 'teacher'` keeps it out of
  // the legacy learner-entry migration that confirms older learner-added entries.
  const candidate: BankCandidate = {
    kind: 'definition',
    title: selection.text.replace(/\s+/g, ' ').slice(0, 120).trim(),
    body: selection.text,
    source: {
      kind: 'upload',
      label: selection.source.name.trim().slice(0, 200),
      uploadId: selection.source.id,
      page,
    },
    by: 'teacher',
  }
  const proposed = proposeBankEntries(data, [candidate], clock)
  if (!proposed.added) {
    return { data: proposed.data, reason: proposed.reason ?? 'That selection could not be added to your bank.' }
  }
  return { data: proposed.data }
}

export function removeReaderClip(data: Subject, id: string): ReaderClipResult {
  const locked = sittingLock(data, clipSittingRefusal)
  if (locked) return { data, reason: locked }
  const clips = data.clips ?? []
  if (!clips.some((clip) => clip.id === id)) {
    return { data, reason: 'That clip is no longer saved.' }
  }
  const next = clips.filter((clip) => clip.id !== id)
  return { data: { ...data, clips: next.length ? next : undefined } }
}

export type ReaderClipNote = { note?: string; topic?: string }

/** Set a highlight's note and/or topic. An empty value removes that field. */
export function annotateReaderClip(data: Subject, id: string, change: ReaderClipNote): ReaderClipResult {
  const locked = sittingLock(data, clipSittingRefusal)
  if (locked) return { data, reason: locked }
  const clips = data.clips ?? []
  const index = clips.findIndex((clip) => clip.id === id)
  if (index < 0) return { data, reason: 'That highlight is no longer saved.' }
  const { note: oldNote, topic: oldTopic, ...rest } = clips[index]!
  const note = change.note === undefined ? oldNote : change.note.trim().slice(0, writingLimits.clipNote)
  const topic = change.topic === undefined ? oldTopic : change.topic.replace(/\s+/g, ' ').trim().slice(0, 300)
  const next: ReaderClip = { ...rest, ...(note ? { note } : {}), ...(topic ? { topic } : {}) }
  const parsed = readerClip.safeParse(next)
  if (!parsed.success) return { data, reason: 'That note could not be saved.' }
  return { data: { ...data, clips: clips.map((clip, i) => (i === index ? parsed.data : clip)) } }
}

/**
 * Older saves kept quotes and recall cards beside highlights, with free tags. Every note is now
 * a highlight: the passage, page and note are kept, and any tags move to the end of the note so
 * nothing the learner wrote is lost. Returns the same object when there is nothing to change.
 */
export function migrateReaderClips(data: Subject): Subject {
  const clips = data.clips
  if (!clips?.some((clip) => clip.kind !== 'highlight' || clip.tags !== undefined)) return data
  return {
    ...data,
    clips: clips.map((clip) => {
      if (clip.kind === 'highlight' && clip.tags === undefined) return clip
      const { tags, note: oldNote, ...rest } = clip
      const tagLine = tags?.length ? `Tags: ${tags.join(', ')}` : ''
      const note = [oldNote ?? '', tagLine].filter(Boolean).join('\n').slice(0, writingLimits.clipNote)
      return { ...rest, kind: 'highlight' as const, ...(note ? { note } : {}) }
    }),
  }
}

/** A note on a lesson page: the learner's annotation, found by thread and entry. */
export type LessonNote = { ti: number; index: number; title: string; topic: string; note: string; private?: true }

export function lessonNotes(data: Subject): LessonNote[] {
  return notebookPages(data)
    .filter((page) => !!page.annotation?.trim())
    .map((page) => ({
      ti: page.ti,
      index: page.index,
      title: page.title,
      topic: page.topic,
      note: page.annotation!.trim(),
      ...(data.threads[page.ti]?.entries[page.index]?.annotationPrivate ? { private: true as const } : {}),
    }))
}

/** Every topic a note uses, sorted, for the Notes filter. */
export function noteTopics(data: Subject): string[] {
  const topics = [
    ...(data.clips ?? []).map((clip) => clip.topic),
    ...lessonNotes(data).map((note) => note.topic),
  ].filter((topic): topic is string => !!topic)
  return [...new Set(topics)].sort((a, b) => a.localeCompare(b))
}

export type NotesExport = { text: string; count: number; reason?: string }

const exportSittingRefusal = 'Notes cannot be exported during a sitting. Finish or abandon the sitting first.'

function clipSource(data: Subject, sourceId: string): string {
  return data.sources.find((source) => source.id === sourceId)?.name.trim() || sourceId
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * The learner's notes as Markdown: highlights (quoted, with page and note) and lesson notes,
 * grouped by topic. Pass a topic to export only that topic, as the Notes filter shows it.
 * Nothing is written or sent here; the UI copies or downloads the text on request.
 */
export function notesExport(data: Subject, topic?: string): NotesExport {
  const locked = sittingLock(data, exportSittingRefusal)
  if (locked) return { text: '', count: 0, reason: locked }
  type Row = { topic: string; sort: string; at: number; text: string }
  const rows: Row[] = []
  for (const clip of data.clips ?? []) {
    if (topic !== undefined && clip.topic !== topic) continue
    const source = clipSource(data, clip.sourceId)
    const lines = [`**${oneLine(source)}, p. ${clip.page}**`, '', ...clip.text.split(/\r\n?|\n/).map((line) => `> ${line}`.trimEnd())]
    if (clip.note) lines.push('', ...clip.note.split(/\r\n?|\n/))
    rows.push({ topic: clip.topic ?? '', sort: `${source}\0${String(clip.page).padStart(5, '0')}`, at: clip.createdAt, text: lines.join('\n') })
  }
  for (const note of lessonNotes(data)) {
    if (topic !== undefined && note.topic !== topic) continue
    rows.push({
      topic: note.topic,
      sort: `\uffff${String(note.ti).padStart(4, '0')}:${String(note.index).padStart(5, '0')}`,
      at: 0,
      text: [`**Lesson: ${oneLine(note.title)}**`, '', note.note].join('\n'),
    })
  }
  if (!rows.length) return { text: '', count: 0 }
  rows.sort(
    (a, b) =>
      (a.topic === '' ? 1 : 0) - (b.topic === '' ? 1 : 0) ||
      a.topic.localeCompare(b.topic) ||
      a.sort.localeCompare(b.sort) ||
      a.at - b.at,
  )
  const parts = [`# Notes · ${oneLine(data.name) || 'Subject'}`]
  let last: string | undefined
  for (const row of rows) {
    if (row.topic !== last) {
      parts.push(`## ${row.topic ? oneLine(row.topic) : 'No topic'}`)
      last = row.topic
    }
    parts.push(row.text)
  }
  return { text: parts.join('\n\n') + '\n', count: rows.length }
}

export type NoteTarget = { clipId: string } | { ti: number; index: number }

/** Share a note with the teacher, or keep it back. Notes are shared unless kept back. */
export function shareNote(data: Subject, target: NoteTarget, shared: boolean): ReaderClipResult {
  const locked = sittingLock(data, clipSittingRefusal)
  if (locked) return { data, reason: locked }
  if ('clipId' in target) {
    const clips = data.clips ?? []
    const index = clips.findIndex((clip) => clip.id === target.clipId)
    if (index < 0) return { data, reason: 'That highlight is no longer saved.' }
    const { private: _was, ...rest } = clips[index]!
    const next: ReaderClip = shared ? rest : { ...rest, private: true }
    return { data: { ...data, clips: clips.map((clip, i) => (i === index ? next : clip)) } }
  }
  const thread = data.threads[target.ti]
  const entry = thread?.entries[target.index]
  if (!thread || !entry?.annotation?.trim()) return { data, reason: 'That lesson note is no longer saved.' }
  const { annotationPrivate: _was, ...rest } = entry
  const nextEntry = shared ? rest : { ...rest, annotationPrivate: true as const }
  return {
    data: {
      ...data,
      threads: data.threads.map((t, ti) =>
        ti === target.ti ? { ...t, entries: t.entries.map((e, i) => (i === target.index ? nextEntry : e)) } : t,
      ),
    },
  }
}

const utf8 = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

function clipped(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : flat.slice(0, max - 1).trimEnd() + '…'
}

/**
 * The learner's shared notes for the teacher, so it can see what they marked and how they put
 * it in their own words. Notes on the current lesson's topic come first, then the newest. Each
 * item is shortened and the whole stays under maxLearnerNotesBytes, so it can never crowd out
 * the question. Nothing during a sitting, nothing the learner kept back, and no passage from a
 * file the learner removed from the subject.
 */
export function learnerNotesForTeacher(data: Subject): TeacherNotes | undefined {
  if (activeSitting(data)) return undefined
  const current = currentLessonTopic(data)
  const names = new Map(data.sources.map((source) => [source.id, source.name]))
  // A file the learner removed is no longer shared, so neither is a passage highlighted in it.
  const highlights = (data.clips ?? [])
    .filter((clip) => !clip.private && names.has(clip.sourceId))
    .map((clip) => ({
      first: !!current && clip.topic === current,
      at: clip.createdAt,
      item: {
        source: clipped(names.get(clip.sourceId)!, 120),
        page: clip.page,
        passage: clipped(clip.text, 300),
        ...(clip.note?.trim() ? { note: clipped(clip.note, 500) } : {}),
        ...(clip.topic ? { topic: clipped(clip.topic, 120) } : {}),
      } satisfies TeacherHighlight,
    }))
    .sort((a, b) => Number(b.first) - Number(a.first) || b.at - a.at)
  const lessons = lessonNotes(data)
    .filter((note) => !note.private)
    .map((note, order) => ({
      first: !!current && note.topic === current,
      at: order,
      item: { lesson: clipped(note.title, 160), topic: clipped(note.topic, 120), note: clipped(note.note, 500) } satisfies TeacherLessonNote,
    }))
    .sort((a, b) => Number(b.first) - Number(a.first) || b.at - a.at)
  if (!highlights.length && !lessons.length) return undefined
  // Alternate so neither kind starves the other, with current-topic notes of both kinds first.
  const queue: ({ kind: 'h'; item: TeacherHighlight } | { kind: 'l'; item: TeacherLessonNote })[] = []
  const firstH = highlights.filter((h) => h.first), restH = highlights.filter((h) => !h.first)
  const firstL = lessons.filter((l) => l.first), restL = lessons.filter((l) => !l.first)
  for (const [hs, ls] of [[firstH, firstL], [restH, restL]] as const) {
    for (let i = 0; i < Math.max(hs.length, ls.length); i++) {
      if (hs[i]) queue.push({ kind: 'h', item: hs[i]!.item })
      if (ls[i]) queue.push({ kind: 'l', item: ls[i]!.item })
    }
  }
  const sent: { highlights: TeacherHighlight[]; lessonNotes: TeacherLessonNote[] } = { highlights: [], lessonNotes: [] }
  const shape = (left: number): TeacherNotes => ({
    ...(sent.highlights.length ? { highlights: sent.highlights } : {}),
    ...(sent.lessonNotes.length ? { lessonNotes: sent.lessonNotes } : {}),
    ...(left ? { notSent: left } : {}),
  })
  let taken = 0
  for (const next of queue) {
    if (next.kind === 'h') sent.highlights.push(next.item)
    else sent.lessonNotes.push(next.item)
    // Room for the count of what is left out, at its widest.
    if (utf8(shape(queue.length)) > maxLearnerNotesBytes) {
      if (next.kind === 'h') sent.highlights.pop()
      else sent.lessonNotes.pop()
      break
    }
    taken++
  }
  if (!taken) return undefined
  return shape(queue.length - taken)
}
