import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { StudioPort, Subject, VisualCheckReview, VisualCheckStatus } from '../contracts'
import { ExampleScope, forgetExample } from './exampleState'
import type { ExampleLab } from './exampleLab'
import { VisualBankLab } from './VisualBankLab'
import { VisualDeskLab } from './VisualDeskLab'
import { VisualInterviewLab } from './VisualInterviewLab'
import { VisualLibraryLab } from './VisualLibraryLab'
import { VisualSittingLab } from './VisualSittingLab'
import { VisualStudyLab } from './VisualStudyLab'
import { visualCheckLoad } from './visualCheckContent'
import {
  VISUAL_CHECK_SUBJECT_ID,
  VISUAL_CHECK_SUBJECT_NAME,
  checkState,
  ensureVisualCheckSubject,
  folderBackedFor,
  isFolderBackedSubject,
  nextOpenCheck,
  reconcileVisualCheckSubject,
  visualCheckTally,
  type CheckState,
  type VisualCheckContent,
  type VisualCheckItem,
  type VisualCheckLoad,
  type VisualCheckNotePatch,
} from './visualCheckLogic'
import './visual-check.css'

export * from './visualCheckLogic'
export { visualCheckLoad }

// ---- Entry points used by main.tsx, Studio and StudyRoom -------------------------------------

export async function startVisualCheck(port: StudioPort) {
  if (!visualCheckLoad.ok) {
    console.warn('Prentis visual check content is invalid:\n' + visualCheckLoad.issues.join('\n'))
    return undefined
  }
  return ensureVisualCheckSubject(port, visualCheckLoad.content, Date.now())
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
  edit: (patch: Subject) => void
  say: (text: string) => void
  fail: (text: string) => void
}) {
  fail('')
  if (!visualCheckLoad.ok) {
    fail('The visual check content file is invalid. Open the check card to see why.')
    return
  }
  if (subject.id !== VISUAL_CHECK_SUBJECT_ID) {
    try {
      await ensureVisualCheckSubject(port, visualCheckLoad.content, Date.now())
      say(`${VISUAL_CHECK_SUBJECT_NAME} is ready in Your subjects.`)
    } catch {
      fail(`Couldn’t update the ${VISUAL_CHECK_SUBJECT_NAME} subject.`)
    }
    return
  }
  const folderBacked = isFolderBackedSubject(subject) || (await folderBackedFor(port, subject.id))
  if (folderBacked || subject.name !== VISUAL_CHECK_SUBJECT_NAME) return
  const next = reconcileVisualCheckSubject(subject, visualCheckLoad.content, Date.now())
  if (next !== subject) {
    edit(next)
    say('Visual check refreshed from the content file.')
  } else say('Visual check is up to date.')
}

// ---- The runner -------------------------------------------------------------------------------

const verdicts = [
  { id: 'looks-right', label: 'Works', key: '1' },
  { id: 'needs-work', label: 'Needs work', key: '2' },
  { id: 'broken', label: 'Broken', key: '3' },
  { id: 'cant-test', label: 'Can’t test', key: '4' },
] as const satisfies readonly { id: VisualCheckStatus; label: string; key: string }[]

const verdictLabel = Object.fromEntries(verdicts.map((v) => [v.id, v.label])) as Record<VisualCheckStatus, string>

const tagLabel: Record<VisualCheckItem['tag'], string> = {
  new: 'New',
  changed: 'Changed',
  fixed: 'Fixed after your note',
}

function Example({ lab }: { lab: ExampleLab }) {
  switch (lab.kind) {
    case 'bank':
    case 'sheet':
      return <VisualBankLab lab={lab} />
    case 'today':
    case 'desk':
    case 'access':
      return <VisualDeskLab lab={lab} />
    case 'shell':
    case 'saving':
    case 'library':
      return <VisualLibraryLab lab={lab} />
    case 'sitting':
      return <VisualSittingLab lab={lab} />
    case 'interview':
      return <VisualInterviewLab mode={lab.mode} />
    case 'study':
      return <VisualStudyLab mode={lab.mode} />
  }
}

/** Bold the words wrapped in **double asterisks**: the controls a step names. */
function Marked({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g)
  return (
    <>
      {parts.map((part, index) => (index % 2 ? <strong key={index}>{part}</strong> : part))}
    </>
  )
}

function stateText(state: CheckState, status: VisualCheckStatus | undefined) {
  if (state === 'todo') return 'To test'
  if (state === 'retest') return 'Retest'
  return status ? verdictLabel[status] : 'To test'
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || !!target.closest('input, textarea, select, [contenteditable="true"]'))

export type VisualCheckBenchProps = {
  load?: VisualCheckLoad
  review?: VisualCheckReview
  onRate: (check: VisualCheckItem, patch: VisualCheckNotePatch) => void
  onDone: () => void
  onOpen: (command: string, arg: string) => void
  onFlush?: () => void
}

export function VisualCheckBench({ load = visualCheckLoad, ...props }: VisualCheckBenchProps) {
  if (!load.ok) {
    return (
      <section className="vc-bench" aria-label="Visual check">
        <div className="vc-error" role="alert">
          <strong>The visual check content file is invalid</strong>
          <ul>
            {load.issues.map((issue) => (
              <li key={issue}>
                <code>{issue}</code>
              </li>
            ))}
          </ul>
        </div>
      </section>
    )
  }
  return <Bench content={load.content} {...props} />
}

function Bench({
  content,
  review,
  onRate,
  onDone,
  onOpen,
  onFlush,
}: Omit<VisualCheckBenchProps, 'load'> & { content: VisualCheckContent }) {
  const checks = content.checks
  const [currentId, setCurrentId] = useState(
    () => nextOpenCheck(content, review)?.id ?? checks[0]!.id,
  )
  const [resets, setResets] = useState<Record<string, number>>({})
  const [finished, setFinished] = useState(false)
  const root = useRef<HTMLElement>(null)
  const noteField = useRef<HTMLTextAreaElement>(null)
  const index = Math.max(0, checks.findIndex((check) => check.id === currentId))
  const check = checks[index]!
  const note = review?.notes[check.id]
  const state = checkState(check, note)
  const tally = visualCheckTally(content, review)

  function go(id: string) {
    onFlush?.()
    setFinished(false)
    setCurrentId(id)
    root.current?.scrollIntoView?.({ block: 'start' })
  }
  function step(delta: number) {
    go(checks[(index + delta + checks.length) % checks.length]!.id)
  }
  function rate(status: VisualCheckStatus) {
    const clearing = note?.status === status && state === 'rated'
    onRate(check, { status: clearing ? null : status })
    if (clearing) return
    if (status === 'looks-right') {
      // Looks right moves on; the review passed in is from before this rating.
      const after = nextOpenCheck(content, review, check.id)
      if (after && after.id !== check.id) go(after.id)
      else setFinished(true)
    } else noteField.current?.focus()
  }

  // Number keys rate and arrows move, unless you are typing or working inside the example.
  const keys = useRef<(event: KeyboardEvent) => void>(() => {})
  keys.current = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return
    if (typing(event.target)) return
    const target = event.target instanceof Node ? event.target : null
    if (target && target !== document.body && !root.current?.contains(target)) return
    if (target instanceof Element && target.closest('.vc-example')) return
    const verdict = verdicts.find((v) => v.key === event.key)
    if (verdict) {
      event.preventDefault()
      rate(verdict.id)
    } else if (event.key === 'ArrowRight' || event.key === 'j') {
      event.preventDefault()
      step(1)
    } else if (event.key === 'ArrowLeft' || event.key === 'k') {
      event.preventDefault()
      step(-1)
    }
  }
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keys.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const resetCount = resets[check.id] ?? 0
  // Memory is keyed by check and revision only, so it survives leaving the subject; the reset
  // count just remounts the example after Reset has forgotten its memory.
  const scopeId = `${check.id}@${check.rev}`
  const flagged = tally.byStatus['needs-work'] + tally.byStatus.broken + tally.byStatus['cant-test']

  return (
    <section className="vc-bench" aria-label="Visual check" ref={root} tabIndex={-1}>
      <header className="vc-top">
        <div className="vc-count">
          <strong>{tally.left ? `${tally.left} left to test` : 'All tested'}</strong>
          <small>
            {tally.total} checks
            {flagged ? ` · ${flagged} flagged` : ''}
            {review?.doneAt !== undefined ? ` · marked done ${new Date(review.doneAt).toLocaleString()}` : ''}
          </small>
        </div>
        <ol className="vc-strip" aria-label="Checks">
          {checks.map((item, i) => {
            const itemNote = review?.notes[item.id]
            const itemState = checkState(item, itemNote)
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-label={`${i + 1}. ${item.title} · ${stateText(itemState, itemNote?.status)}`}
                  aria-current={item.id === check.id ? 'step' : undefined}
                  data-state={itemState}
                  data-status={itemState === 'rated' ? itemNote?.status : undefined}
                  onClick={() => go(item.id)}
                />
              </li>
            )
          })}
        </ol>
      </header>

      {finished && !tally.left ? (
        <Finished tally={tally} done={review?.doneAt !== undefined} onDone={onDone} onBack={() => setFinished(false)} />
      ) : (
        <article className="vc-check" aria-labelledby={`vc-title-${check.id}`} key={check.id}>
          <div className="vc-kicker">
            <span className="vc-area">{check.area}</span>
            <span className="vc-tag" data-tag={check.tag}>
              {tagLabel[check.tag]}
            </span>
            {state === 'retest' && <span className="vc-tag" data-tag="retest">Changed since you rated it</span>}
            <small className="vc-position">
              {index + 1} of {checks.length}
            </small>
          </div>
          <h2 id={`vc-title-${check.id}`}>{check.title}</h2>

          {check.youSaid && (
            <div className="vc-said">
              <p>
                <span>You said</span> “{check.youSaid}”
              </p>
              <p>
                <span>What changed</span> {check.fix}
              </p>
            </div>
          )}
          {!check.youSaid && check.fix && (
            <p className="vc-said">
              <span>What changed</span> {check.fix}
            </p>
          )}

          <dl className="vc-why">
            <div>
              <dt>Why it helps</dt>
              <dd>{check.why}</dd>
            </div>
            <div>
              <dt>When you’d use it</dt>
              <dd>{check.when}</dd>
            </div>
          </dl>

          <div className="vc-plan">
            <Section title="Try it">
              <ol>
                {check.steps.map((item) => (
                  <li key={item}>
                    <Marked text={item} />
                  </li>
                ))}
              </ol>
            </Section>
            <Section title="Right looks like">
              <ul>
                {check.expect.map((item) => (
                  <li key={item}>
                    <Marked text={item} />
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          {check.example && (
            <div className="vc-example" aria-label="Live example">
              <div className="vc-example-bar">
                <small>Live example · invented data · nothing is sent</small>
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    forgetExample(scopeId)
                    setResets({ ...resets, [check.id]: resetCount + 1 })
                  }}
                >
                  Reset example
                </button>
              </div>
              <ExampleScope id={scopeId} key={`${scopeId}#${resetCount}`}>
                <Example lab={check.example} />
              </ExampleScope>
            </div>
          )}
          {check.open && (
            <p className="vc-open">
              <button type="button" className="outline" onClick={() => onOpen(check.open!.command, check.open!.arg ?? '')}>
                {check.open.label}
              </button>
              <small>Opens the real thing in this check subject. Your edits there are saved like any subject.</small>
            </p>
          )}

          <footer className="vc-verdict">
            <div role="group" aria-label="Your verdict" className="vc-verdicts">
              {verdicts.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  data-status={v.id}
                  aria-pressed={state === 'rated' && note?.status === v.id}
                  aria-keyshortcuts={v.key}
                  onClick={() => rate(v.id)}
                >
                  {v.label}
                  <kbd aria-hidden="true">{v.key}</kbd>
                </button>
              ))}
            </div>
            <label className="vc-note">
              <span>Note for Claude</span>
              <textarea
                ref={noteField}
                rows={2}
                maxLength={4000}
                placeholder="What looks off, or what should stay? Optional when it works."
                value={note?.text ?? ''}
                onChange={(event) => onRate(check, { text: event.target.value })}
                onBlur={() => onFlush?.()}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') event.currentTarget.blur()
                }}
              />
            </label>
            {state === 'retest' && note?.status && (
              <small className="vc-earlier">
                Earlier you said: {verdictLabel[note.status]}
                {note.text ? ` · “${note.text}”` : ''}
              </small>
            )}
          </footer>

          <nav className="vc-nav" aria-label="Move between checks">
            <button type="button" className="outline" onClick={() => step(-1)}>
              ← Previous <kbd aria-hidden="true">←</kbd>
            </button>
            {tally.left === 0 && (
              <button type="button" className="outline" onClick={() => setFinished(true)}>
                Finish
              </button>
            )}
            <button type="button" className="outline" onClick={() => step(1)}>
              Next <kbd aria-hidden="true">→</kbd>
            </button>
          </nav>
        </article>
      )}
    </section>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="vc-section">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function Finished({
  tally,
  done,
  onDone,
  onBack,
}: {
  tally: ReturnType<typeof visualCheckTally>
  done: boolean
  onDone: () => void
  onBack: () => void
}) {
  const flagged = tally.byStatus['needs-work'] + tally.byStatus.broken + tally.byStatus['cant-test']
  return (
    <div className="vc-finished" role="status">
      <h2>Every check has a verdict</h2>
      <p>
        {tally.byStatus['looks-right']} work
        {flagged ? ` · ${flagged} flagged for Claude` : ''}. Tell Claude you’re done and it reads your notes.
      </p>
      <div className="vc-nav">
        <button type="button" className="outline" onClick={onBack}>
          Back to the checks
        </button>
        <button type="button" className="primary" onClick={onDone} disabled={done}>
          {done ? 'Marked done' : 'Mark done'}
        </button>
      </div>
    </div>
  )
}
