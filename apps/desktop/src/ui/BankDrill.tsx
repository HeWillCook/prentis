import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { BankEntry, DrillOutcome } from '../contracts'
import { drillPrompt, outsideSitting, recallResult, startDrill, type Recall, type SittingContext } from '../app'
import { MathEntry } from './MathEntry'
import { MathText } from './MathText'
import { formulaPigments } from './AnnotatedEquation'
import { nestedDialogOwns } from './keys'
import './bank-common.css'
import './bankDrill.css'

// A recall drill: one kept fact at a time, answered from memory and checked locally.
// It is loaded on demand from the Bank, writes only a last-drill hint on the entry, and
// never contacts the teacher, records evidence or moves the path.
export type DrillActions = {
  entries: BankEntry[]
  /** The sitting context; an active sitting refuses to serve any bank entry. */
  subject?: SittingContext
  record(entryId: string, outcome: DrillOutcome): void
  finish(count: number): void
  close(): void
}

type Phase = 'asking' | 'result' | 'summary'

const statusCopy: Record<Recall, string> = {
  correct: 'Correct',
  close: 'Close',
  wrong: 'Not this time',
  unchecked: 'Did you have it?',
}

export function BankDrill({ entries, subject, record, finish, close }: DrillActions) {
  // The session is fixed when the drill opens: recording an outcome must not reshuffle
  // the items under the learner's hands. The room unmounts the drill during a sitting, and
  // the passed sitting context keeps startDrill's own refusal as the second line of defence.
  const [opened] = useState(() => startDrill(entries, subject ?? outsideSitting, { random: Math.random }))
  const session = opened.entries
  const blocked = opened.reason
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('asking')
  const [answer, setAnswer] = useState('')
  const [outcome, setOutcome] = useState<Recall>()
  const [note, setNote] = useState<string>()
  const [recorded, setRecorded] = useState(false)
  const [results, setResults] = useState<DrillOutcome[]>([])
  const resultsRef = useRef<DrillOutcome[]>([])
  const finished = useRef(false)
  const finishedRef = useRef(finish)
  finishedRef.current = finish
  const field = useRef<HTMLTextAreaElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const item = session[index]
  const sitting = subject ?? outsideSitting
  const current = item ? drillPrompt(item, sitting) : undefined

  useEffect(() => {
    field.current?.focus()
  }, [index])

  // The next key belongs to the one button that continues, so Enter is never ambiguous.
  useEffect(() => {
    if (phase === 'summary' || (phase === 'result' && outcome !== undefined)) {
      primary.current?.focus()
    }
  }, [phase, outcome])

  function settle(stored: DrillOutcome) {
    if (!item || recorded) return
    record(item.id, stored)
    setRecorded(true)
    resultsRef.current = [...resultsRef.current, stored]
    setResults(resultsRef.current)
  }

  function finishSession() {
    setPhase('summary')
    if (finished.current) return
    finished.current = true
    finishedRef.current(resultsRef.current.length)
  }

  function check() {
    if (!item) return
    const result = recallResult(item, answer, sitting)
    setOutcome(result.outcome)
    setNote(result.note)
    setPhase('result')
    // The learner marks anything the checker could not judge; that is the only reason
    // the session waits for them instead of moving on.
    if (result.outcome === 'correct') settle('correct')
    else if (result.outcome !== 'unchecked') settle('wrong')
  }

  function reveal() {
    if (!item) return
    // Showing the answer is the learner marking themselves: they did not recall it.
    settle('self-wrong')
    setOutcome('wrong')
    setNote(undefined)
    setPhase('result')
  }

  function go() {
    setIndex(index + 1)
    setPhase('asking')
    setAnswer('')
    setOutcome(undefined)
    setNote(undefined)
    setRecorded(false)
  }

  function next() {
    if (index + 1 >= session.length) finishSession()
    else go()
  }

  function selfMark(had: boolean) {
    settle(had ? 'self-correct' : 'self-wrong')
    next()
  }

  function end() {
    if (phase === 'summary') close()
    else finishSession()
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // The Symbols dialog opened from the answer field owns its keys. Without this, Enter
    // would check the stale answer and Escape would end the drill behind the dialog.
    if (nestedDialogOwns(event)) return
    if (event.key === 'Escape') {
      event.preventDefault()
      end()
      return
    }
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    const target = event.target as HTMLElement
    // A focused button owns its own Enter, so tabbing to "I had it" works as it reads.
    if (target.closest('button')) return
    if (phase === 'asking') {
      if (!current) return
      if ((current.kind === 'formula' || current.kind === 'constant') && !answer.trim()) return
      event.preventDefault()
      check()
    } else if (phase === 'result' && outcome !== 'unchecked') {
      event.preventDefault()
      next()
    }
  }

  const right = results.filter((result) => result === 'correct' || result === 'self-correct').length
  const missed = results.length - right
  const summary = !results.length
    ? 'No entries answered.'
    : `${right} of ${results.length} right.` +
      (missed
        ? ` The ${missed} you missed ${missed === 1 ? 'comes' : 'come'} first next time.`
        : '')

  return (
    <section className="bank-drill" aria-label="Bank drill" onKeyDown={onKeyDown}>
      <header className="bank-drill-head">
        <div>
          <h2>Recall drill</h2>
          <p className="bank-drill-progress" role="status">
            {blocked ?? (phase === 'summary' ? 'Finished' : `Item ${index + 1} of ${session.length}`)}
          </p>
        </div>
        <button className="outline" onClick={end}>
          End
        </button>
      </header>
      {blocked ? (
        <p className="bank-note" role="status">
          {blocked}
        </p>
      ) : phase === 'summary' ? (
        <div className="bank-drill-summary">
          <p role="status">{summary}</p>
          <button className="primary" ref={primary} onClick={close}>
            Done
          </button>
        </div>
      ) : !item || !current ? (
        <p className="bank-note">Nothing kept to drill yet.</p>
      ) : (
        <article className="bank-drill-item">
          <h3>
            <MathText bareMath>{current.title}</MathText>
          </h3>
          <p className="bank-drill-ask">{current.ask}</p>
          {current.appliesWhen && (
            <p className="bank-note">
              <strong>Applies when</strong> <MathText bareMath>{current.appliesWhen}</MathText>
            </p>
          )}
          {!!current.symbols.length && (
            <ul className="bank-symbols">
              {current.symbols.map((symbol, at) => (
                <li
                  key={at}
                  className={'symbol-card pigment-' + (symbol.color ?? formulaPigments[at % formulaPigments.length]!)}
                >
                  <span className="symbol-term">
                    <MathText bareMath>{symbol.symbol}</MathText>
                  </span>
                  <span className="visually-hidden">: </span>
                  <span className="symbol-meaning">
                    <MathText bareMath>{symbol.meaning}</MathText>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {phase === 'asking' ? (
            <>
              {current.kind === 'formula' ? (
                <MathEntry
                  field={field}
                  rows={1}
                  aria-label="Your answer"
                  placeholder="Type the formula · Enter to check"
                  maxLength={1000}
                  value={answer}
                  set={setAnswer}
                />
              ) : current.kind === 'constant' ? (
                <input
                  aria-label="Your answer"
                  placeholder="Type the value · Enter to check"
                  maxLength={200}
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                />
              ) : (
                <p className="bank-note">Say it out loud or write it down, then check.</p>
              )}
              <div className="bank-drill-actions">
                <button
                  className="primary"
                  onClick={check}
                  disabled={current.kind !== 'definition' && current.kind !== 'rule' && !answer.trim()}
                >
                  Check
                </button>
                <button onClick={reveal}>Show it</button>
              </div>
            </>
          ) : (
            <div className="bank-drill-result">
              <p role="status">{statusCopy[outcome ?? 'wrong']}</p>
              {note && <p className="bank-note">{note}</p>}
              <div className="bank-drill-fact">
                <MathText bareMath>{item.body}</MathText>
              </div>
              {outcome === 'unchecked' ? (
                <div className="bank-drill-actions">
                  <button className="primary" ref={primary} onClick={() => selfMark(true)}>
                    I had it
                  </button>
                  <button onClick={() => selfMark(false)}>I didn&apos;t</button>
                </div>
              ) : (
                <div className="bank-drill-actions">
                  <button className="primary" ref={primary} onClick={next}>
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </article>
      )}
    </section>
  )
}
