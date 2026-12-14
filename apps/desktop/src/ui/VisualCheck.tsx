import type { StudioPort, Subject, VisualCheckReview, VisualCheckStatus } from '../contracts'
import raw from '../../review/visual-check.json?raw'
import {
  VISUAL_CHECK_SUBJECT_ID,
  VISUAL_CHECK_SUBJECT_NAME,
  ensureVisualCheckSubject,
  folderBackedFor,
  isFolderBackedSubject,
  parseVisualCheckJson,
  reconcileVisualCheckSubject,
  visualCheckPages,
  type VisualCheckContent,
} from './visualCheckLogic'
import './visual-check.css'

export * from './visualCheckLogic'

export const visualCheckContent = parseVisualCheckJson(raw)

export function loadVisualCheckContent() {
  return visualCheckContent
}

export async function ensureVisualCheckFromFile(port: StudioPort, now = Date.now()) {
  return ensureVisualCheckSubject(port, visualCheckContent, now)
}

export async function startVisualCheck(port: StudioPort) {
  return ensureVisualCheckFromFile(port)
}

export async function runVisualCheckCommand({
  subject,
  port,
  edit,
  say,
  fail,
}: {
  subject: Subject
  port: StudioPort
  edit: (patch: Partial<Subject>) => void
  say: (text: string) => void
  fail: (text: string) => void
}) {
  fail('')
  if (subject.id === VISUAL_CHECK_SUBJECT_ID) {
    const folderBacked = isFolderBackedSubject(subject) || (await folderBackedFor(port, subject.id))
    if (folderBacked || subject.name !== VISUAL_CHECK_SUBJECT_NAME) {
      console.warn(
        `Visual check subject id "${VISUAL_CHECK_SUBJECT_ID}" is occupied by something unexpected; leaving it untouched.`,
      )
      return
    }
    const next = reconcileVisualCheckSubject(subject, visualCheckContent, Date.now())
    if (next !== subject) {
      edit(next)
      say('Visual check refreshed from the content file.')
    } else say('Visual check is up to date.')
    return
  }
  try {
    await ensureVisualCheckFromFile(port)
    say('Prentis visual check is ready in Your subjects.')
  } catch {
    fail('Couldn’t update the Prentis visual check subject.')
  }
}

const statuses = [
  { id: 'looks-right', label: 'Looks right' },
  { id: 'needs-work', label: 'Needs work' },
  { id: 'broken', label: 'Broken' },
] as const satisfies readonly { id: VisualCheckStatus; label: string }[]

export function VisualCheckPanel({
  pageId,
  stageIndex,
  stageCount,
  review,
  content = visualCheckContent,
  isFinalSection,
  onChangeNote,
  onFlush,
  onDone,
  onOpen,
}: {
  pageId: string
  stageIndex: number
  stageCount: number
  review?: VisualCheckReview
  content?: VisualCheckContent
  isFinalSection?: boolean
  onChangeNote: (pageId: string, patch: { status?: VisualCheckStatus | null; text?: string }) => void
  onFlush?: () => void
  onDone: () => void
  onOpen: (commandId: string, arg: string) => void
}) {
  const page = visualCheckPages(content).find((candidate) => candidate.id === pageId)
  const pageSection = content.sections.find((section) =>
    section.pages.some((candidate) => candidate.id === pageId),
  )
  const finalSection =
    isFinalSection ??
    (pageSection ? pageSection.id === content.sections.at(-1)?.id : false)
  const note = review?.notes[pageId]
  const status = note?.status
  const text = note?.text ?? ''
  const open = page?.kind === 'ok' ? page.open : undefined
  const errorPage = page?.kind === 'error' ? page : undefined
  return (
    <section className="visual-check-panel" aria-label={`Review notes for ${pageId}`}>
      <div className="visual-check-head">
        <small className="visual-check-page-id">{pageId}</small>
        {page?.kind === 'ok' ? <small>{page.title}</small> : <small>invalid page</small>}
      </div>
      {errorPage && (
        <div className="visual-check-error" role="alert">
          <strong>Page {errorPage.displayId} is invalid</strong>
          <ul>
            {errorPage.issues.map((issue, index) => (
              <li key={index}>
                <code>{issue.path}</code> {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="visual-check-status" role="group" aria-label="Review status">
        {statuses.map((option) => (
          <button
            key={option.id}
            type="button"
            data-status={option.id}
            aria-pressed={status === option.id}
            onClick={() => onChangeNote(pageId, { status: status === option.id ? null : option.id })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="visual-check-note">
        <span>Note for Claude</span>
        <textarea
          aria-label="Note for Claude"
          rows={2}
          maxLength={4000}
          placeholder="What looks off, or what should stay?"
          value={text}
          onChange={(event) => onChangeNote(pageId, { text: event.target.value })}
          onBlur={() => onFlush?.()}
        />
      </label>
      <div className="visual-check-actions">
        {open && (
          <button type="button" className="outline" onClick={() => onOpen(open.command, open.arg ?? '')}>
            Open it
          </button>
        )}
        {stageIndex === stageCount - 1 && finalSection && (
          <button type="button" className="outline" onClick={onDone}>
            Done reviewing
          </button>
        )}
        {review?.doneAt !== undefined && (
          <small className="visual-check-done-at">Done · {new Date(review.doneAt).toLocaleString()}</small>
        )}
      </div>
    </section>
  )
}
