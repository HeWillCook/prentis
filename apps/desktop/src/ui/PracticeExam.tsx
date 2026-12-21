import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  checkItem,
  examItems,
  examQuestionFor,
  examReads,
  examShare,
  fixExamKey,
  keepExamKey,
  parseExamReply,
  practiceExams,
  proposeExamQuestions,
  providerIssue,
  removeExamQuestion,
  type ExamPage,
} from '../app'
import { harnessInfo, type ExamTable, type Install, type Item, type StoredMaterial, type StudioPort, type Subject, type TeacherModel } from '../contracts'
import { slipLabel } from '../teaching-tools'
import { MathText } from './MathText'
import { TeacherSwitch, type RoomTeacher, type TeacherTrouble } from './TeacherSwitch'
import { localClock } from './clock'
import { examPages } from './examText'
import { nestedDialogOwns } from './keys'
import './practice.css'

// Practice exams (ADR 0017). The learner picks a file they added; the teacher reads only that
// file's text and suggests each question with a key. The learner tries a question first and
// marks it after, keeping or fixing the suggested key before the checker compares anything.
// Nothing here writes evidence, moves the path or claims mastery.

export type PracticeExamProps = {
  data: Subject
  edit: (next: Subject) => void
  close: () => void
  port: StudioPort
  install: Install
  model: TeacherModel
  /** The room's teacher choice, for offering another connected plan when this one can't read. */
  teacher?: RoomTeacher
  /** Saves pending changes and returns the stored revision the host will check. */
  flush: () => Promise<number | null>
  /** Another teacher request is in flight, so a read cannot start. */
  busy?: boolean
  /** Opens sitting setup for this exam's questions. */
  sit?: (sourceId: string) => void
  /** Injected by tests and the visual lab; the room reads the real file. */
  readPages?: (source: StoredMaterial) => Promise<ExamPage[]>
  initialSource?: string
}

export const tableNames: Record<ExamTable, string> = { z: 'z table', t: 't table', 'chi-square': 'χ² table', F: 'F table' }

const readable = (source: StoredMaterial) =>
  /\.(pdf|md|markdown|txt)$/i.test(source.disk?.path ?? source.name) || (!source.disk && !!source.count)

export function PracticeExam(props: PracticeExamProps) {
  const { data, edit, close, port, install, model, teacher, flush, busy = false, sit } = props
  const exams = practiceExams(data)
  const files = useMemo(() => data.sources.filter(readable), [data.sources])
  const [chosen, setChosen] = useState(props.initialSource ?? exams[0]?.sourceId ?? files[0]?.id ?? '')
  const [status, setStatus] = useState('')
  const [problem, setProblem] = useState('')
  const [trouble, setTrouble] = useState<TeacherTrouble>()
  const [reading, setReading] = useState(false)
  const [running, setRunning] = useState<string>()
  const live = useRef(data)
  const lastProp = useRef(data)
  if (data !== lastProp.current) {
    lastProp.current = data
    live.current = data
  }
  const stopped = useRef(false)

  const canRead = !!port.previewExam && !!port.readExam
  const file = data.sources.find((source) => source.id === chosen)

  async function read() {
    if (!file || reading || busy || !port.previewExam || !port.readExam) return
    setProblem('')
    setTrouble(undefined)
    setReading(true)
    stopped.current = false
    setStatus('Opening ' + file.name + '…')
    try {
      const pages = await (props.readPages ?? ((source) => examPages(data.id, source, port)))(file)
      const { reads, reason } = examReads(pages)
      if (reason) throw new Error(reason)
      let added = 0
      const notes: string[] = []
      for (const [at, batch] of reads.entries()) {
        if (stopped.current) return
        const span = `pages ${batch[0]!.page}–${batch[batch.length - 1]!.page}`
        setStatus(`Your teacher is reading ${span}${reads.length > 1 ? ` (part ${at + 1} of ${reads.length})` : ''}…`)
        const revision = await flush()
        if (!revision) throw new Error('Your subject could not be saved. Try again.')
        const made = examShare(live.current, revision, install, model, file.id, batch)
        if (!made.share) throw new Error(made.reason)
        const approved = await port.previewExam(made.share)
        const raw = await port.readExam(made.share, approved)
        if (stopped.current) return
        const reply = parseExamReply(raw)
        if (!reply) {
          notes.push(`The reply for ${span} could not be used.`)
          continue
        }
        const proposed = proposeExamQuestions(live.current, file.id, reply.questions, localClock())
        if (proposed.added) {
          live.current = proposed.data
          edit(proposed.data)
        }
        added += proposed.added
        if (proposed.reason) notes.push(proposed.reason)
        if (reply.note) notes.push('Your teacher: ' + reply.note)
      }
      setStatus(
        `${added ? `Added ${added} question${added === 1 ? '' : 's'} from ${file.name}.` : `No new questions from ${file.name}.`}${notes.length ? ' ' + notes.join(' ') : ''}`,
      )
    } catch (error) {
      setStatus('')
      const issue = providerIssue(error)
      if (issue && teacher) {
        const name = harnessInfo[teacher.choice.harness].name
        setTrouble({ issue, lane: 'lesson', harness: teacher.choice.harness })
        setProblem(
          issue === 'quota'
            ? `${name} says your plan has no usage left right now, so the exam wasn’t read. Questions already added are kept.`
            : `${name} is signed out, so the exam wasn’t read. Sign in again from the teacher button on the home screen.`,
        )
        return
      }
      setProblem(
        error instanceof Error && error.message
          ? error.message
          : typeof error === 'string'
            ? error
            : 'The teacher could not read this exam. Check the connection, then try again.',
      )
    } finally {
      setReading(false)
    }
  }

  function stop() {
    stopped.current = true
    void port.cancel()
    setReading(false)
    setStatus('Stopped. Questions already added are kept.')
  }

  function remove(id: string) {
    const result = removeExamQuestion(live.current, id)
    if (result.reason) setProblem(result.reason)
    else {
      live.current = result.data
      edit(result.data)
    }
  }

  if (running) {
    return (
      <ExamRun
        data={data}
        edit={edit}
        sourceId={running}
        name={data.sources.find((source) => source.id === running)?.name ?? 'Practice exam'}
        done={() => setRunning(undefined)}
      />
    )
  }

  return (
    <section className="practice" aria-label="Practice exams">
      <p className="practice-note">
        Your teacher reads only the file you choose and suggests its questions and answer keys. Try each question
        first: you check the key when you mark it.
      </p>
      {files.length ? (
        <div className="practice-actions" role="group" aria-label="Read a practice exam">
          <select aria-label="Practice exam file" value={chosen} onChange={(event) => setChosen(event.target.value)} disabled={reading}>
            {files.map((source) => (
              <option key={source.id} value={source.id}>
                {source.name}
              </option>
            ))}
          </select>
          {reading ? (
            <button type="button" onClick={stop}>
              Stop
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => void read()} disabled={!canRead || busy || !file}>
              Read this exam
            </button>
          )}
        </div>
      ) : (
        <p className="practice-note">Add a practice exam as a PDF, Markdown or text file first.</p>
      )}
      {!canRead && files.length > 0 && <p className="practice-note">Reading an exam needs the teacher connection.</p>}
      {busy && !reading && <p className="practice-note">Wait for the current reply to finish.</p>}
      {status && (
        <p className="practice-line close" role="status" aria-live="polite">
          {status}
        </p>
      )}
      {problem && (
        <p className="practice-line wrong" role="alert">
          {problem}
        </p>
      )}
      {trouble && teacher && (
        <TeacherSwitch
          teacher={teacher}
          trouble={trouble}
          again="Press “Read this exam” when you’re ready."
          switched={(text) => {
            setTrouble(undefined)
            setProblem('')
            setStatus(text)
          }}
        />
      )}
      {exams.map((exam) => (
        <section key={exam.sourceId} aria-label={exam.name} style={{ display: 'grid', gap: 8, paddingTop: 8, borderTop: '1px solid var(--rule)' }}>
          <h3 style={{ fontSize: '1rem', margin: 0 }}>{exam.name}</h3>
          <p className="practice-note">
            {exam.questions} question{exam.questions === 1 ? '' : 's'}
            {exam.suggested ? ` · ${exam.suggested} key${exam.suggested === 1 ? '' : 's'} to check when you mark` : ' · every key checked'}
          </p>
          <div className="practice-actions">
            <button type="button" className="primary" onClick={() => setRunning(exam.sourceId)} disabled={reading}>
              Practise
            </button>
            {sit && (
              <button type="button" onClick={() => sit(exam.sourceId)} disabled={reading || busy}>
                Sit it as an exam
              </button>
            )}
          </div>
          <details>
            <summary>Questions</summary>
            <ol style={{ display: 'grid', gap: 8, margin: '8px 0 0', paddingLeft: 22 }}>
              {(data.examQuestions ?? [])
                .filter((question) => question.source.uploadId === exam.sourceId)
                .map((question) => (
                  <li key={question.id} style={{ display: 'grid', gap: 4 }}>
                    <span>
                      {question.number ? <strong>{question.number}. </strong> : null}
                      <MathText>{question.stem}</MathText>
                    </span>
                    <span className="practice-note">
                      {[
                        question.status === 'kept' ? 'Key checked' : 'Key suggested, hidden until you mark it',
                        question.table ? 'Uses the ' + tableNames[question.table] : '',
                        question.source.page ? 'Page ' + question.source.page : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}{' '}
                      <button
                        type="button"
                        className="link"
                        aria-label={`Remove question ${question.number ?? ''} from ${exam.name}`.replace('  ', ' ')}
                        onClick={() => remove(question.id)}
                      >
                        Remove
                      </button>
                    </span>
                  </li>
                ))}
            </ol>
          </details>
        </section>
      ))}
      <div className="practice-actions">
        <button type="button" className="outline" onClick={close}>
          Close
        </button>
      </div>
    </section>
  )
}

type RunPhase = 'answer' | 'key' | 'fix' | 'result'
type Verdict = { tone: 'right' | 'wrong' | 'muted'; text: string; own?: boolean }

/**
 * One practice exam, question by question. Try first, then mark: the suggested key appears
 * only after an answer or a skip, and the checker compares nothing until the key is kept.
 */
export function ExamRun({
  data,
  edit,
  sourceId,
  name,
  done,
}: {
  data: Subject
  edit: (next: Subject) => void
  sourceId: string
  name: string
  done: () => void
}) {
  // The run is fixed when it opens, so keeping a key never reshuffles it.
  const [items] = useState(() => examItems(data, sourceId))
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<RunPhase>('answer')
  const [answer, setAnswer] = useState('')
  const [fixed, setFixed] = useState('')
  const [verdict, setVerdict] = useState<Verdict>()
  const [problem, setProblem] = useState('')
  const [counts, setCounts] = useState({ done: 0, right: 0, own: 0, keys: 0 })
  const live = useRef(data)
  const lastProp = useRef(data)
  if (data !== lastProp.current) {
    lastProp.current = data
    live.current = data
  }
  const field = useRef<HTMLInputElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const item: Item | undefined = items[index]
  const question = item ? examQuestionFor(live.current, item) : undefined

  useEffect(() => {
    if (phase === 'answer' || phase === 'fix') field.current?.focus()
    else primary.current?.focus()
  }, [phase, index])

  function apply(result: { data: Subject; reason?: string }) {
    if (result.reason) {
      setProblem(result.reason)
      return false
    }
    live.current = result.data
    edit(result.data)
    return true
  }

  function markWithKey() {
    if (!item) return
    const current = examQuestionFor(live.current, item)
    if (!current) return
    const checked = answer.trim() ? checkItem(live.current, item, answer) : undefined
    if (!answer.trim()) {
      setVerdict({ tone: 'muted', text: 'Skipped. Read the key and come back to it.' })
      setCounts((c) => ({ ...c, done: c.done + 1 }))
    } else if (checked) {
      const slip = checked.slip && !checked.matches ? slipLabel(checked.slip) + ' · ' : ''
      setVerdict({ tone: checked.matches ? 'right' : 'wrong', text: checked.matches ? 'Right.' : slip + 'Not this time.' })
      setCounts((c) => ({ ...c, done: c.done + 1, right: c.right + (checked.matches ? 1 : 0) }))
    } else {
      setVerdict({ tone: 'muted', text: 'Compare your answer with the key and mark it yourself.', own: true })
    }
    setPhase('result')
  }

  function submitAnswer() {
    if (!item || !question) return
    setProblem('')
    if (question.status === 'kept') markWithKey()
    else setPhase('key')
  }

  function keep() {
    if (!item || !question) return
    if (!apply(keepExamKey(live.current, question.id, localClock()))) return
    setCounts((c) => ({ ...c, keys: c.keys + 1 }))
    markWithKey()
  }

  function saveFix() {
    if (!item || !question || !fixed.trim()) return
    if (!apply(fixExamKey(live.current, question.id, fixed, localClock()))) return
    setCounts((c) => ({ ...c, keys: c.keys + 1 }))
    markWithKey()
  }

  function own(had: boolean) {
    setVerdict({ tone: 'muted', text: had ? 'Marked right by you.' : 'Marked not this time by you.' })
    setCounts((c) => ({ ...c, done: c.done + 1, own: c.own + 1, right: c.right + (had ? 1 : 0) }))
  }

  function next() {
    setIndex(index + 1)
    setPhase('answer')
    setAnswer('')
    setFixed('')
    setVerdict(undefined)
    setProblem('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (nestedDialogOwns(event)) return
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (event.target instanceof Element && event.target.closest('button')) return
    event.preventDefault()
    if (phase === 'answer') submitAnswer()
    else if (phase === 'fix') saveFix()
    else if (phase === 'result' && !verdict?.own) next()
  }

  const finished = index >= items.length
  return (
    <section className="practice" aria-label={'Practise ' + name} onKeyDown={onKeyDown}>
      <header className="practice-head">
        <div>
          <h2>{name}</h2>
          <p className="practice-progress" role={finished ? undefined : 'status'}>
            {finished ? 'Done' : `Question ${index + 1} of ${items.length}`}
          </p>
        </div>
        <button type="button" className="outline" onClick={done}>
          Back
        </button>
      </header>
      {finished || !item || !question ? (
        <div className="practice-summary">
          <p role="status" aria-live="polite">
            {[`${counts.done} done`, `${counts.right} right`, counts.own ? `${counts.own} marked by you` : '', counts.keys ? `${counts.keys} key${counts.keys === 1 ? '' : 's'} checked` : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="practice-waiting">Practice only — nothing here changes your mastery or study path.</p>
          <button type="button" className="primary" ref={primary} onClick={done}>
            Back to practice exams
          </button>
        </div>
      ) : (
        <article className="practice-item" key={item.id}>
          <p className="practice-label">{question.number ? 'Question ' + question.number : 'Question'}</p>
          <h3>
            <MathText>{question.stem}</MathText>
          </h3>
          {question.table && <p className="practice-note">Uses the {tableNames[question.table]}.</p>}
          {phase === 'answer' ? (
            <>
              <input
                ref={field}
                aria-label="Your answer"
                data-answer-field=""
                placeholder={question.answer === 'written' ? 'Your answer in a sentence · Enter to mark' : 'Your final answer · Enter to mark'}
                maxLength={1000}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
              />
              <div className="practice-actions">
                <button type="button" className="primary" onClick={submitAnswer} disabled={!answer.trim()}>
                  Mark
                </button>
                <button type="button" onClick={submitAnswer}>
                  Skip and see the key
                </button>
              </div>
            </>
          ) : (
            <div className="practice-result">
              {answer.trim() && <p className="practice-note">Your answer: {answer}</p>}
              <div className="practice-fact" aria-label={question.status === 'kept' ? 'Key' : 'Suggested key'}>
                <p className="practice-label">{question.status === 'kept' ? 'Key' : 'Suggested key · check it before it counts'}</p>
                <MathText>{question.key}</MathText>
              </div>
              {phase === 'key' && (
                <div className="practice-actions">
                  <button type="button" className="primary" ref={primary} onClick={keep}>
                    The key is right
                  </button>
                  <button type="button" onClick={() => { setFixed(question.key); setPhase('fix') }}>
                    Fix the key
                  </button>
                </div>
              )}
              {phase === 'fix' && (
                <>
                  <input
                    ref={field}
                    aria-label="Correct key"
                    maxLength={2000}
                    value={fixed}
                    onChange={(event) => setFixed(event.target.value)}
                  />
                  <div className="practice-actions">
                    <button type="button" className="primary" onClick={saveFix} disabled={!fixed.trim()}>
                      Save the key
                    </button>
                    <button type="button" onClick={() => setPhase('key')}>
                      Cancel
                    </button>
                  </div>
                </>
              )}
              {phase === 'result' && verdict && (
                <>
                  <p className={'practice-line ' + verdict.tone} role="status" aria-live="polite">
                    {verdict.text}
                  </p>
                  {verdict.own ? (
                    <div className="practice-actions">
                      <button type="button" className="primary" ref={primary} onClick={() => own(true)}>
                        I had it
                      </button>
                      <button type="button" onClick={() => own(false)}>
                        I didn’t
                      </button>
                    </div>
                  ) : (
                    <div className="practice-actions">
                      <button type="button" className="primary" ref={primary} onClick={next}>
                        Next
                      </button>
                    </div>
                  )}
                </>
              )}
              {problem && (
                <p className="practice-line wrong" role="alert">
                  {problem}
                </p>
              )}
            </div>
          )}
        </article>
      )}
    </section>
  )
}
