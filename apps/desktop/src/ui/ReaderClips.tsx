import { useEffect, useId, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import {
  activeSitting,
  annotateReaderClip,
  lessonNotes,
  notesExport,
  noteTopics,
  removeReaderClip,
  shareNote,
  type LessonNote,
  type NoteTarget,
  type ReaderClipNote,
} from '../app'
import { writingLimits, type ReaderClip, type Subject } from '../contracts'
import { MathText } from './MathText'
import './course.css'
import './materials.css'
import { canDownload, downloadText, exportFilename, writeClipboard } from './textExport'

// Notes: everything the learner writes or marks, in one list. A highlight is a passage from a
// file with an optional note; a lesson note is the learner's note on a lesson page. Notes are
// never evidence. The teacher sees them so it can spot gaps, unless the learner unticks Share
// with teacher on one (ADR 0014). The whole list is hidden during a sitting.
export type ReaderClipsProps = {
  data: Subject
  edit: (next: Subject) => void
  /** With a source (and page), list only that file's highlights, compactly, under the reader. */
  sourceId?: string
  page?: number
  /** Open the note editor on this highlight, such as one just saved from the selection bar. */
  focusClipId?: string
  /** In the full list, include lesson notes and let the learner open or edit them. */
  lessons?: { open: (ti: number, index: number) => void; write: (ti: number, index: number, text: string) => void }
  /** Library search: show only notes whose text, note, topic, file or lesson contains every word. */
  query?: string
}

function sourceName(data: Subject, sourceId: string): string {
  return data.sources.find((source) => source.id === sourceId)?.name.trim() || sourceId
}

const fieldStyle = { display: 'grid', gap: 4, margin: 0 } as const
const mutedNote = { margin: 0, color: 'var(--muted)', fontSize: '0.85rem' } as const
const chipStyle = {
  padding: '0 8px',
  border: '1px solid var(--border)',
  borderRadius: 999,
  fontSize: '0.78rem',
  color: 'var(--muted)',
} as const

function topicOptions(data: Subject, current?: string): string[] {
  return [...new Set([...data.topics, ...noteTopics(data), ...(current ? [current] : [])])].sort((a, b) =>
    a.localeCompare(b),
  )
}

function ShareToggle({ shared, label, change }: { shared: boolean; label: string; change: (shared: boolean) => void }) {
  return (
    <label className="note-share" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, fontSize: '0.85rem' }}>
      <input type="checkbox" checked={shared} aria-label={label} onChange={(event) => change(event.target.checked)} />
      <span>Share with teacher</span>
    </label>
  )
}

function HighlightRow({
  data,
  clip,
  name,
  remove,
  annotate,
  share,
  startEditing = false,
}: {
  data: Subject
  clip: ReaderClip
  name: string
  remove: () => void
  annotate: (change: ReaderClipNote) => string | undefined
  share: (shared: boolean) => void
  startEditing?: boolean
}) {
  const [editing, setEditing] = useState(startEditing)
  const [note, setNote] = useState(clip.note ?? '')
  const [topic, setTopic] = useState(clip.topic ?? '')
  const [problem, setProblem] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const where = `${name}, page ${clip.page}`
  const options = topicOptions(data, clip.topic)
  useEffect(() => {
    if (editing) field.current?.focus({ preventScroll: true })
  }, [editing])
  function openEditor() {
    setNote(clip.note ?? '')
    setTopic(clip.topic ?? '')
    setProblem('')
    setEditing(true)
  }
  function save() {
    const reason = annotate({ note, topic })
    if (reason) {
      setProblem(reason)
      return
    }
    setEditing(false)
  }
  return (
    <article
      className="module-history-row reader-clip"
      aria-label={`Highlight from ${where}`}
      data-reader-clip={clip.id}
    >
      <div className="module-history-meta">
        <small>
          {name} · p. {clip.page}
        </small>
        <p className="reader-clip-text" style={{ whiteSpace: 'pre-wrap' }}>
          {clip.text}
        </p>
        {clip.note && !editing && (
          <p className="reader-clip-note" style={{ margin: 0, whiteSpace: 'pre-wrap', fontStyle: 'italic' }}>
            {clip.note}
          </p>
        )}
        {clip.topic && !editing && <span style={{ ...chipStyle, justifySelf: 'start' }}>{clip.topic}</span>}
        {!editing && (
          <ShareToggle shared={!clip.private} label={`Share highlight from ${where} with teacher`} change={share} />
        )}
        {editing && (
          <div style={{ display: 'grid', gap: 6 }}>
            <label style={fieldStyle}>
              <span>Note</span>
              <textarea
                ref={field}
                rows={2}
                value={note}
                maxLength={writingLimits.clipNote}
                placeholder="Why this line matters, in your words"
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            {options.length > 0 && (
              <label style={fieldStyle}>
                <span>Topic</span>
                <select value={topic} onChange={(event) => setTopic(event.target.value)}>
                  <option value="">No topic</option>
                  {options.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {problem && (
              <p role="alert" style={{ margin: 0 }}>
                {problem}
              </p>
            )}
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="outline" onClick={save}>
                Save note
              </button>
              <button type="button" className="outline" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="module-history-actions">
        {!editing && (
          <button
            type="button"
            className="outline"
            aria-label={(clip.note ? 'Edit note on ' : 'Add a note to ') + 'highlight from ' + where}
            onClick={openEditor}
          >
            {clip.note ? 'Edit note' : 'Add note'}
          </button>
        )}
        <button
          type="button"
          className="icon"
          aria-label={'Remove highlight from ' + where}
          title="Remove highlight"
          onClick={remove}
        >
          <Trash2 aria-hidden="true" />
        </button>
      </div>
    </article>
  )
}

function LessonNoteRow({
  note,
  open,
  write,
  share,
}: {
  note: LessonNote
  open: () => void
  write: (text: string) => void
  share: (shared: boolean) => void
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note.note)
  return (
    <article className="module-history-row reader-clip" aria-label={`Note on lesson ${note.title}`}>
      <div className="module-history-meta">
        <small>
          Lesson · <MathText>{note.title}</MathText>
        </small>
        {editing ? (
          <div style={{ display: 'grid', gap: 6 }}>
            <label style={fieldStyle}>
              <span>Note</span>
              <textarea
                rows={3}
                autoFocus
                maxLength={4000}
                value={text}
                placeholder="Add a note with Markdown or $math$…"
                onChange={(event) => setText(event.target.value)}
              />
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="outline"
                onClick={() => {
                  write(text.trim())
                  setEditing(false)
                }}
              >
                Save note
              </button>
              <button type="button" className="outline" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="reader-clip-note">
              <MathText>{note.note}</MathText>
            </div>
            <ShareToggle shared={!note.private} label={`Share note on lesson ${note.title} with teacher`} change={share} />
          </>
        )}
      </div>
      <div className="module-history-actions">
        {!editing && (
          <button
            type="button"
            className="outline"
            aria-label={`Edit note on lesson ${note.title}`}
            onClick={() => {
              setText(note.note)
              setEditing(true)
            }}
          >
            Edit note
          </button>
        )}
        <button type="button" className="outline" aria-label={`Open lesson ${note.title}`} onClick={open}>
          Open lesson
        </button>
      </div>
    </article>
  )
}

// Exports what the list shows (after any topic filter) as Markdown. Local only: the text is
// shown as plain text and leaves the device only when the learner copies or downloads it.
function NotesExportPanel({ data, topic }: { data: Subject; topic?: string }) {
  const headingId = useId()
  const [status, setStatus] = useState('')
  const result = notesExport(data, topic)
  const ready = !result.reason && result.count > 0
  const downloadable = canDownload()
  const filename = exportFilename(`${data.name} notes`, 'md', 'notes')

  async function copy() {
    if (!ready) return
    setStatus(
      (await writeClipboard(result.text))
        ? `Copied ${result.count} ${result.count === 1 ? 'note' : 'notes'} to the clipboard.`
        : 'Couldn’t copy automatically. Select the preview text and copy it.',
    )
  }

  function download() {
    if (!ready || !downloadable) return
    setStatus(
      downloadText(result.text, filename, 'text/markdown;charset=utf-8')
        ? `Download requested for ${filename}. Your browser handles the file; Prentis has not written it to disk.`
        : 'Couldn’t start the download. Copy the preview text instead.',
    )
  }

  return (
    <section
      aria-labelledby={headingId}
      style={{ display: 'grid', gap: 8, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 7, background: 'var(--surface)' }}
    >
      <div style={{ display: 'grid', gap: 2 }}>
        <h3 id={headingId} style={{ margin: 0 }}>
          Export notes
        </h3>
        <p style={mutedNote}>
          {topic ? `Exports the notes under ${topic} as Markdown. ` : 'Exports every note as Markdown. '}
          Nothing leaves this device until you copy or download.
        </p>
      </div>
      <div
        role="region"
        aria-label="Notes export preview"
        style={{
          border: '1px solid var(--border)',
          borderRadius: 6,
          padding: '8px 10px',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          minHeight: 48,
          maxHeight: 220,
          overflowY: 'auto',
          fontSize: '0.85rem',
          lineHeight: 1.45,
        }}
      >
        {result.reason ?? (ready ? result.text : 'No notes to export.')}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="outline" disabled={!ready} onClick={() => void copy()}>
          Copy Markdown
        </button>
        <button type="button" className="outline" disabled={!ready || !downloadable} onClick={download}>
          Download .md
        </button>
      </div>
      <p role="status" style={mutedNote}>
        {status}
      </p>
    </section>
  )
}

function NotesSection({ data, edit, sourceId, page, focusClipId, lessons, query = '' }: ReaderClipsProps) {
  const [refusal, setRefusal] = useState('')
  const [topic, setTopic] = useState<string>()
  const [exporting, setExporting] = useState(false)
  const filterId = useId()
  const full = sourceId === undefined
  const pageFilter = page !== undefined && Number.isInteger(page) && page >= 1 ? page : undefined
  const topics = full ? noteTopics(data) : []
  const activeTopic = topic && topics.includes(topic) ? topic : undefined
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (...parts: Array<string | undefined>) => {
    const text = parts.join(' ').toLowerCase()
    return terms.every((term) => text.includes(term))
  }
  const clips = (data.clips ?? [])
    .filter(
      (clip) =>
        (full || clip.sourceId === sourceId) &&
        (pageFilter === undefined || clip.page === pageFilter) &&
        (activeTopic === undefined || clip.topic === activeTopic) &&
        matches(clip.text, clip.note, clip.topic, sourceName(data, clip.sourceId)),
    )
    .map((clip, index) => ({ clip, index }))
    .sort((a, b) => b.clip.createdAt - a.clip.createdAt || b.index - a.index)
    .map(({ clip }) => clip)
  const lessonRows =
    full && lessons
      ? lessonNotes(data).filter(
          (note) => (activeTopic === undefined || note.topic === activeTopic) && matches(note.title, note.note, note.topic),
        )
      : []
  const total = clips.length + lessonRows.length

  function annotate(clip: ReaderClip, change: ReaderClipNote): string | undefined {
    const result = annotateReaderClip(data, clip.id, change)
    if (result.reason) return result.reason
    if (result.data !== data) edit(result.data)
    return undefined
  }

  function share(target: NoteTarget, shared: boolean) {
    const result = shareNote(data, target, shared)
    if (result.reason) {
      setRefusal(result.reason)
      return
    }
    setRefusal('')
    if (result.data !== data) edit(result.data)
  }

  function remove(clip: ReaderClip) {
    const result = removeReaderClip(data, clip.id)
    if (result.reason) {
      setRefusal(result.reason)
      return
    }
    setRefusal('')
    if (result.data !== data) edit(result.data)
  }

  const highlightRow = (clip: ReaderClip) => (
    <HighlightRow
      key={clip.id}
      data={data}
      clip={clip}
      name={sourceName(data, clip.sourceId)}
      remove={() => remove(clip)}
      annotate={(change) => annotate(clip, change)}
      share={(shared) => share({ clipId: clip.id }, shared)}
      startEditing={clip.id === focusClipId}
    />
  )
  const lessonRow = (note: LessonNote) =>
    lessons && (
      <LessonNoteRow
        key={`lesson:${note.ti}:${note.index}`}
        note={note}
        open={() => lessons.open(note.ti, note.index)}
        write={(text) => lessons.write(note.ti, note.index, text)}
        share={(shared) => share({ ti: note.ti, index: note.index }, shared)}
      />
    )

  // The full list groups by topic, like the export; notes with no topic come last.
  const groups: { topic: string; clips: ReaderClip[]; lessons: LessonNote[] }[] = []
  if (full) {
    const byTopic = new Map<string, { clips: ReaderClip[]; lessons: LessonNote[] }>()
    const group = (name: string) => {
      const found = byTopic.get(name) ?? { clips: [], lessons: [] }
      byTopic.set(name, found)
      return found
    }
    for (const clip of clips) group(clip.topic ?? '').clips.push(clip)
    for (const note of lessonRows) group(note.topic ?? '').lessons.push(note)
    for (const [name, rows] of [...byTopic].sort(
      ([a], [b]) => (a === '' ? 1 : 0) - (b === '' ? 1 : 0) || a.localeCompare(b),
    )) {
      groups.push({ topic: name, ...rows })
    }
  }

  return (
    <section
      className={full ? 'reader-clips library-section' : 'reader-clips library-section compact'}
      aria-label={full ? 'Notes' : 'Notes on this page'}
      data-source-id={sourceId}
      data-page={pageFilter}
    >
      <div className="path-title">
        <h2>{full ? 'Notes' : 'Notes on this page'}</h2>
        <span>
          {full
            ? total
              ? `${total} ${total === 1 ? 'note' : 'notes'}`
              : 'Highlights from your files and notes on lessons'
            : sourceName(data, sourceId)}
        </span>
      </div>
      {total > 0 && (
        <p className="library-note" style={mutedNote}>
          {full
            ? 'Your teacher reads these notes to spot gaps in your understanding. Untick Share with teacher to keep one to yourself.'
            : 'Your teacher sees these notes unless you untick one.'}
        </p>
      )}
      {full && topics.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <small id={filterId} style={{ color: 'var(--muted)' }}>
            Topic
          </small>
          <div className="tabs" role="group" aria-labelledby={filterId} style={{ flexWrap: 'wrap' }}>
            <button type="button" aria-pressed={activeTopic === undefined} onClick={() => setTopic(undefined)}>
              All
            </button>
            {topics.map((name) => (
              <button key={name} type="button" aria-pressed={activeTopic === name} onClick={() => setTopic(name)}>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
      {full && total > 0 && (
        <div>
          <button type="button" className="outline" aria-expanded={exporting} onClick={() => setExporting((open) => !open)}>
            {exporting ? 'Hide export' : 'Export notes'}
          </button>
        </div>
      )}
      {full && exporting && total > 0 && <NotesExportPanel data={data} topic={activeTopic} />}
      {refusal && (
        <p className="library-note" role="alert">
          {refusal}
        </p>
      )}
      {total === 0 ? (
        <p className="library-empty">
          {terms.length
            ? 'No notes match.'
            : full
            ? 'No notes yet. Select text in a file and choose Highlight, or add a note to a lesson in History.'
            : 'Select text above and choose Highlight to keep it here with a note.'}
        </p>
      ) : full ? (
        groups.map((group) => (
          <div className="modules-history" key={group.topic || '\0none'} role="group" aria-label={group.topic || 'No topic'}>
            {(topics.length > 0 || group.topic) && <h3 style={{ margin: '4px 0 0' }}>{group.topic || 'No topic'}</h3>}
            {group.clips.map(highlightRow)}
            {group.lessons.map(lessonRow)}
          </div>
        ))
      ) : (
        <div className="modules-history">{clips.map(highlightRow)}</div>
      )}
    </section>
  )
}

// An active sitting never exposes saved notes, and nothing here contacts a provider.
export function ReaderClips(props: ReaderClipsProps) {
  if (activeSitting(props.data)) return null
  return (
    <NotesSection
      key={`${props.data.id}:${props.sourceId ?? ''}:${props.page ?? ''}`}
      {...props}
    />
  )
}
