import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { BankEntry, DrillOutcome, Subject } from '../contracts'
import {
  drillPrompt,
  dueReview,
  recallResult,
  reviewCheckpoint,
  type Recall,
  type ReviewAttempt,
  type ReviewItem,
} from '../app'
import { checkBeatCheckpoint, slipLabel, type LocalCheckResult } from '../teaching-tools'
import { BankLookup } from './BankLookup'
import { MathEntry } from './MathEntry'
import { MathText } from './MathText'
import './practice.css'

// The Practice card: today's review queue, one item at a time. Every item is checked locally
// with the same checker its own card uses — a Beat checkpoint, or the bank's recall drill —
// and the attempt goes back through app/review. Nothing here messages the teacher.
export type PracticeActions = {
  data: Subject
  /** Now, today and the learner's own day for a stored time, all from the room's clock. */
  now: number
  day: string
  dayOf: (at: number) => string
  /** Writes one served attempt. A refusal comes back in the queue's own words. */
  record: (item: ReviewItem, attempt: ReviewAttempt) => { reason?: string; retention?: boolean }
  /** Puts one item off until tomorrow. No evidence, no rung, no judgment. */
  defer: (item: ReviewItem) => { reason?: string }
  close: () => void
  /** A bank entry read beside this card's answer field, exactly as a Beat reads one. */
  lookup?: { entry: BankEntry; countsAsHelp: boolean; at?: { top: number; left: number } }
  closeLookup: () => void
}

type Phase = 'asking' | 'result' | 'summary'

type Reply = {
  tone: 'right' | 'close' | 'wrong'
  text: string
  /** The named slip, when the checker was confident about the mistake. */
  slip?: string
  note?: string
}

const statusCopy: Record<Recall, string> = {
  correct: 'Correct',
  close: 'Close',
  wrong: 'Not this time',
  unchecked: 'Did you have it?',
}

// A day name, never a clock time: the review queue works in the learner's own days.
function weekday(day: string) {
  return new Date(day + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })
}

// What the local checker said, in the words the learner reads. A match is quiet; a miss
// carries the checker's own message and, when it is confident, the named slip.
function checkedReply(result: LocalCheckResult): Reply {
  if (result.matches) return { tone: 'right', text: result.message || 'Correct' }
  return {
    tone: result.kind === 'sign' || result.kind === 'factor' || result.kind === 'constant_c' ? 'close' : 'wrong',
    text: result.message,
    ...(result.slip ? { slip: slipLabel(result.slip) } : {}),
  }
}

export function PracticeCard({
  data,
  now,
  day,
  dayOf,
  record,
  defer,
  close,
  lookup,
  closeLookup,
}: PracticeActions) {
  // The queue is fixed when the card opens: recording one item must never reshuffle the
  // rest under the learner's hands. Its own backlog is kept too, so the end of the session
  // can say honestly how much the day's ceiling held back.
  const [opening] = useState(() => dueReview(data, now, day, dayOf))
  const session = opening.items
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('asking')
  const [answer, setAnswer] = useState('')
  const [reply, setReply] = useState<Reply>()
  const [fact, setFact] = useState<string>()
  const [retained, setRetained] = useState(false)
  const [counts, setCounts] = useState({ done: 0, right: 0, reference: 0 })
  const field = useRef<HTMLTextAreaElement>(null)
  const inputField = useRef<HTMLInputElement>(null)
  const checkButton = useRef<HTMLButtonElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  // A bank entry read for this item only; the next item starts clean.
  const readReference = useRef(false)
  const settled = useRef(false)
  const lookupId = useId()

  const item = session[index]
  const ref = item?.ref
  const entry = ref?.kind === 'bank' ? (data.bank ?? []).find((candidate) => candidate.id === ref.entry) : undefined
  const bank = entry ? drillPrompt(entry) : undefined

  useEffect(() => {
    readReference.current = false
    settled.current = false
  }, [item])

  // The answer field has focus on each item, so typing and Enter work without a click. An
  // item with no field (a definition said aloud) puts that focus on Check instead.
  useEffect(() => {
    ;(field.current ?? inputField.current ?? checkButton.current)?.focus()
  }, [index, item])

  // Reading a confirmed entry during an attempt is reference help (ADR 8). The palette
  // closes before it, so this is the one moment the card learns a lookup was read.
  useEffect(() => {
    if (lookup) readReference.current = true
  }, [lookup])

  // The result line is announced, and the one button that continues holds the next Enter.
  useEffect(() => {
    if (phase !== 'asking') primary.current?.focus()
  }, [phase])

  function help() {
    return {
      hint: 0,
      walkthrough: false,
      visual: false,
      revealed: false,
      ...(readReference.current ? { reference: true } : {}),
    }
  }

  function counted(result: 'up' | 'down', helped: boolean) {
    setCounts((current) => ({
      done: current.done + 1,
      right: current.right + (result === 'up' ? 1 : 0),
      reference: current.reference + (helped ? 1 : 0),
    }))
  }

  function checkCheckpoint(current: ReviewItem) {
    const found = reviewCheckpoint(data, current)
    if (!found) {
      setReply({ tone: 'wrong', text: 'That item is no longer on the board, so nothing was recorded.' })
      setPhase('result')
      return
    }
    const result = checkBeatCheckpoint(found.block, answer, found.variant)
    // An answer the local engine cannot read is not an attempt: nothing is written, and the
    // field stays open so the learner can say it another way.
    if (!result) {
      setReply({
        tone: 'wrong',
        text: found.keyed
          ? 'Could not read that expression locally. Try another form of the same answer.'
          : 'This one has no local key, so review cannot check it. Later brings it back another day.',
      })
      return
    }
    const helped = readReference.current
    const written = record(current, {
      kind: 'checkpoint',
      result: result.matches ? 'match' : 'mismatch',
      keyed: true,
      help: help(),
    })
    if (written.reason) {
      settled.current = true
      setReply({ tone: 'wrong', text: written.reason })
      setPhase('result')
      return
    }
    settled.current = true
    setRetained(!!written.retention)
    setReply(checkedReply(result))
    setPhase('result')
    counted(result.matches ? 'up' : 'down', helped)
  }

  function finishBank(outcome: DrillOutcome, line: Reply, note?: string) {
    if (!item || !entry || settled.current) return
    const written = record(item, { kind: 'bank', outcome })
    if (written.reason) {
      settled.current = true
      setReply({ tone: 'wrong', text: written.reason })
      setPhase('result')
      return
    }
    settled.current = true
    setFact(entry.body)
    setReply({ ...line, ...(note ? { note } : {}) })
    setPhase('result')
    counted(outcome === 'correct' || outcome === 'self-correct' ? 'up' : 'down', false)
  }

  function checkBank() {
    if (!entry) {
      setReply({ tone: 'wrong', text: 'That entry is no longer in your bank, so nothing was recorded.' })
      setPhase('result')
      return
    }
    const result = recallResult(entry, answer)
    // The learner marks anything the checker cannot judge; the fact is shown to compare.
    if (result.outcome === 'unchecked') {
      setFact(entry.body)
      setReply({ tone: 'wrong', text: statusCopy.unchecked })
      setPhase('result')
      return
    }
    if (result.outcome === 'correct') finishBank('correct', { tone: 'right', text: statusCopy.correct }, result.note)
    else if (result.outcome === 'close') finishBank('wrong', { tone: 'close', text: statusCopy.close }, result.note)
    else finishBank('wrong', { tone: 'wrong', text: statusCopy.wrong })
  }

  function check() {
    if (!item || phase !== 'asking' || settled.current) return
    if (item.ref.kind === 'bank') checkBank()
    else checkCheckpoint(item)
  }

  function next() {
    // A lookup belongs to the item whose field read it, never to the next one.
    if (lookup) closeLookup()
    if (index + 1 >= session.length) {
      setPhase('summary')
      return
    }
    setIndex(index + 1)
    setPhase('asking')
    setAnswer('')
    setReply(undefined)
    setFact(undefined)
    setRetained(false)
  }

  // Later is not a judgment: the queue moves when the item returns, never what it counts for.
  function later() {
    if (!item) return
    const written = defer(item)
    if (written.reason) {
      setReply({ tone: 'wrong', text: written.reason })
      return
    }
    next()
  }

  function selfMark(had: boolean) {
    finishBank(had ? 'self-correct' : 'self-wrong', {
      tone: had ? 'right' : 'wrong',
      text: had ? statusCopy.correct : statusCopy.wrong,
    })
  }

  // Showing the answer is the learner marking themselves: they did not recall it.
  function reveal() {
    finishBank('self-wrong', { tone: 'wrong', text: 'Shown, so it counts as a miss.' })
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // Reading beside the answer owns its own keys, so Enter never settles an attempt blind.
    if (lookup) return
    if (event.key === 'Escape') {
      if (event.nativeEvent.isComposing) return
      event.preventDefault()
      close()
      return
    }
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    // A focused button owns its own Enter, so Tab still reaches Check, Later and Next.
    if (event.target instanceof Element && event.target.closest('button')) return
    if (phase === 'asking') {
      if (!item) return
      const opens = item.ref.kind === 'bank' && (!bank || bank.kind === 'definition' || bank.kind === 'rule')
      if (!opens && !answer.trim()) return
      event.preventDefault()
      check()
    } else if (phase === 'result' && settled.current) {
      event.preventDefault()
      next()
    }
  }

  // What is left after an attempt is written: the waiting backlog and the next day anything
  // comes back. Both come from the same queue the card served from.
  const after = phase === 'summary' ? dueReview(data, now, day, dayOf) : undefined
  const waiting = Math.max(0, opening.backlog - session.length)
  const summary = [
    `${counts.done} done`,
    `${counts.right} right`,
    ...(counts.reference > 0 ? [`${counts.reference} with reference`] : []),
    ...(!waiting && after?.next ? [`next review ${weekday(after.next)}`] : []),
  ].join(' · ')

  return (
    <section className="practice" aria-label="Review" onKeyDown={onKeyDown}>
      <header className="practice-head">
        <div>
          <h2>Review</h2>
          <p className="practice-progress" role="status">
            {phase === 'summary'
              ? 'Done'
              : session.length
                ? `Item ${index + 1} of ${session.length}`
                : 'Nothing due'}
          </p>
        </div>
        <button className="outline" onClick={close}>
          Close
        </button>
      </header>
      <ol className="practice-rail" aria-hidden="true">
        {session.map((entry, at) => (
          <li
            key={entry.id}
            data-state={phase === 'summary' || at < index ? 'done' : at === index ? 'now' : 'next'}
          />
        ))}
        <li data-state={phase === 'summary' ? 'now' : 'next'} className="practice-rail-done" />
      </ol>

      {phase === 'summary' ? (
        <div className="practice-summary">
          <p role="status" aria-live="polite">
            {summary}
          </p>
          {waiting > 0 && (
            <p className="practice-waiting">
              {waiting} more waiting · they’ll come back over the next days
            </p>
          )}
          <button className="primary" ref={primary} onClick={close}>
            Close
          </button>
        </div>
      ) : !item ? (
        <div className="practice-summary">
          <p role="status">Nothing due today.</p>
          <button className="primary" ref={primary} onClick={close}>
            Close
          </button>
        </div>
      ) : item.ref.kind === 'bank' ? (
        <article className="practice-item">
          <p className="practice-label">Recall · from your bank</p>
          <h3>
            <MathText>{item.title}</MathText>
          </h3>
          {bank ? (
            <>
              <p className="practice-ask">{bank.ask}</p>
              {bank.appliesWhen && (
                <p className="practice-note">
                  <strong>Applies when</strong> <MathText>{bank.appliesWhen}</MathText>
                </p>
              )}
              {!!bank.symbols.length && (
                <ul className="practice-symbols">
                  {bank.symbols.map((symbol, at) => (
                    <li key={at}>
                      <MathText>{symbol.symbol}</MathText> — <MathText>{symbol.meaning}</MathText>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="practice-note">This entry is no longer in your bank, so nothing can be recorded.</p>
          )}
          {phase === 'asking' ? (
            <>
              {bank?.kind === 'formula' ? (
                <MathEntry
                  field={field}
                  rows={1}
                  aria-label="Your answer"
                  data-answer-field=""
                  data-practice-field=""
                  placeholder="Type the formula · Enter to check"
                  maxLength={1000}
                  value={answer}
                  set={setAnswer}
                />
              ) : bank?.kind === 'constant' ? (
                <input
                  ref={inputField}
                  aria-label="Your answer"
                  data-answer-field=""
                  data-practice-field=""
                  placeholder="Type the value · Enter to check"
                  maxLength={200}
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                />
              ) : bank ? (
                <p className="practice-note">Say it out loud or write it down, then check.</p>
              ) : null}
              <div className="practice-actions">
                <button
                  className="primary"
                  ref={checkButton}
                  onClick={check}
                  disabled={!bank || (bank.kind !== 'definition' && bank.kind !== 'rule' && !answer.trim())}
                >
                  Check
                </button>
                <button onClick={later} disabled={!item}>
                  Later
                </button>
                {bank && <button onClick={reveal}>Show it</button>}
              </div>
            </>
          ) : (
            <div className="practice-result">
              {reply && (
                <p className={'practice-line ' + reply.tone} role="status" aria-live="polite">
                  {reply.text}
                </p>
              )}
              {reply?.note && <p className="practice-note">{reply.note}</p>}
              {fact && (
                <div className="practice-fact">
                  <MathText>{fact}</MathText>
                </div>
              )}
              {!settled.current && bank ? (
                <div className="practice-actions">
                  <button className="primary" ref={primary} onClick={() => selfMark(true)}>
                    I had it
                  </button>
                  <button onClick={() => selfMark(false)}>I didn’t</button>
                </div>
              ) : (
                <div className="practice-actions">
                  <button className="primary" ref={primary} onClick={next}>
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </article>
      ) : (
        <article className="practice-item">
          {item.kind === 'recall' && <p className="practice-label">Recall · you’ve seen this one</p>}
          <h3>
            <MathText>{item.title}</MathText>
          </h3>
          {phase === 'asking' ? (
            <>
              <MathEntry
                field={field}
                rows={1}
                aria-label="Final answer"
                data-answer-field=""
                data-practice-field=""
                placeholder="Type your final answer · Enter to check"
                maxLength={1000}
                value={answer}
                set={setAnswer}
              />
              <div className="practice-actions">
                <button className="primary" onClick={check} disabled={!answer.trim()}>
                  Check
                </button>
                <button onClick={later}>Later</button>
              </div>
            </>
          ) : (
            <div className="practice-result">
              {reply && (
                <p className={'practice-line ' + reply.tone} role="status" aria-live="polite">
                  {reply.slip && <span className="practice-slip">{reply.slip} · </span>}
                  <MathText>{reply.text}</MathText>
                </p>
              )}
              {retained && <p className="practice-retained">Independent again after 7 days</p>}
              <div className="practice-actions">
                <button className="primary" ref={primary} onClick={next}>
                  Next
                </button>
              </div>
            </div>
          )}
        </article>
      )}

      {lookup && (
        <BankLookup
          id={lookupId}
          entry={lookup.entry}
          countsAsHelp={lookup.countsAsHelp}
          at={lookup.at}
          close={closeLookup}
        />
      )}
    </section>
  )
}
