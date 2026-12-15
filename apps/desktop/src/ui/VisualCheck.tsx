import type { StudioPort, Subject, VisualCheckReview, VisualCheckStatus } from '../contracts'
import raw from '../../review/visual-check.json?raw'
import {
  VISUAL_CHECK_SUBJECT_ID,
  visualCheckProgress,
  type VisualCheckNotePatch,
  type VisualCheckTally,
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
  { id: 'cant-test', label: 'Couldn’t test' },
] as const satisfies readonly { id: VisualCheckStatus; label: string }[]

function tallyText(tally: VisualCheckTally) {
  const flags = [
    tally.byStatus.broken ? `${tally.byStatus.broken} broken` : '',
    tally.byStatus['needs-work'] ? `${tally.byStatus['needs-work']} needs work` : '',
    tally.byStatus['cant-test'] ? `${tally.byStatus['cant-test']} couldn’t test` : '',
  ].filter(Boolean)
  return `${tally.reviewed} of ${tally.total} reviewed${flags.length ? ` · ${flags.join(' · ')}` : ''}`
}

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
  onJump,
}: {
  pageId: string
  stageIndex: number
  stageCount: number
  review?: VisualCheckReview
  content?: VisualCheckContent
  isFinalSection?: boolean
  onChangeNote: (pageId: string, patch: VisualCheckNotePatch) => void
  onFlush?: () => void
  onDone: () => void
  onOpen: (commandId: string, arg: string) => void
  /** Open another section in place of this one. Without it the section list only reports. */
  onJump?: (sectionId: string) => void
}) {
  const page = visualCheckPages(content).find((candidate) => candidate.id === pageId)
  const pageSection = content.sections.find((section) =>
    section.pages.some((candidate) => candidate.id === pageId),
  )
  const sectionIndex = pageSection ? content.sections.indexOf(pageSection) : -1
  const finalSection =
    isFinalSection ??
    (pageSection ? pageSection.id === content.sections.at(-1)?.id : false)
  const note = review?.notes[pageId]
  const status = note?.status
  const text = note?.text ?? ''
  const okPage = page?.kind === 'ok' ? page : undefined
  const opens = okPage ? (okPage.opens ?? (okPage.open ? [okPage.open] : [])) : []
  const steps = okPage?.steps ?? []
  const checked = new Set(note?.checked ?? [])
  const errorPage = page?.kind === 'error' ? page : undefined
  const progress = visualCheckProgress(content, review)
  const nextOpen = progress.sections.find(
    (section) => section.id !== pageSection?.id && section.firstOpenPageId,
  )
  return (
    <section className="visual-check-panel" aria-label={`Review notes for ${pageId}`}>
      <div className="visual-check-head">
        <span className="visual-check-head-left">
          {okPage?.area && <span className="visual-check-area">{okPage.area}</span>}
          <small className="visual-check-page-id">{pageId}</small>
        </span>
        <small className="visual-check-position">
          {sectionIndex >= 0 ? `Section ${sectionIndex + 1} of ${content.sections.length} · ` : ''}
          Page {stageIndex + 1} of {stageCount}
        </small>
      </div>
      {page?.kind === 'ok' ? (
        <strong className="visual-check-title">{page.title}</strong>
      ) : (
        <small>invalid page</small>
      )}
      {okPage?.where && (
        <p className="visual-check-where">
          <span>Where:</span> {okPage.where}
        </p>
      )}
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
      {steps.length > 0 && (
        <fieldset className="visual-check-steps">
          <legend>
            Checklist · {steps.filter((_, index) => checked.has(index)).length} of {steps.length} done
          </legend>
          <ol>
            {steps.map((step, index) => (
              <li key={index}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked.has(index)}
                    onChange={(event) =>
                      onChangeNote(pageId, { step: { index, done: event.target.checked } })
                    }
                  />
                  <span>{step}</span>
                </label>
              </li>
            ))}
          </ol>
        </fieldset>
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
        {opens.map((open, index) => (
          <button
            key={`${open.command}-${index}`}
            type="button"
            className="outline"
            onClick={() => onOpen(open.command, open.arg ?? '')}
          >
            {open.label ?? (opens.length > 1 ? `Open ${open.command}` : 'Open it')}
          </button>
        ))}
        {stageIndex === stageCount - 1 && finalSection && (
          <button type="button" className="outline" onClick={onDone}>
            Done reviewing
          </button>
        )}
        {review?.doneAt !== undefined && (
          <small className="visual-check-done-at">Done · {new Date(review.doneAt).toLocaleString()}</small>
        )}
      </div>
      <details className="visual-check-progress">
        <summary>Overall: {tallyText(progress.overall)}</summary>
        <ol>
          {progress.sections.map((section) => (
            <li key={section.id} aria-current={section.id === pageSection?.id ? 'true' : undefined}>
              <span className="visual-check-progress-title">{section.title}</span>
              <small>{tallyText(section.tally)}</small>
              {onJump && section.id !== pageSection?.id && (
                <button
                  type="button"
                  className="outline"
                  aria-label={`Go to ${section.title}`}
                  onClick={() => onJump(section.id)}
                >
                  Go
                </button>
              )}
            </li>
          ))}
        </ol>
        {onJump && nextOpen && (
          <button type="button" className="outline" onClick={() => onJump(nextOpen.id)}>
            Go to the first unreviewed section · {nextOpen.title}
          </button>
        )}
      </details>
    </section>
  )
}
