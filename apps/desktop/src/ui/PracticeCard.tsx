import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { BankEntry, DrillOutcome, SlipClass, Subject } from '../contracts'
import {
  activeSitting,
  drillPrompt,
  dueReview,
  interviewRetries,
  recallResult,
  reviewCheckpoint,
  sittingAllows,
  type Recall,
  type ReviewAttempt,
  type ReviewItem,
} from '../app'
import { checkBeatCheckpoint, slipLabel, type LocalCheckResult } from '../teaching-tools'
import { BankLookup } from './BankLookup'
import { formulaPigments } from './AnnotatedEquation'
import { MathEntry } from './MathEntry'
import { MathText } from './MathText'
import { weekday } from './clock'
import { nestedDialogOwns } from './keys'
import './bank-common.css'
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
  /** The learner's own "I had it": no evidence. Holds the item for its own rung's interval. */
  hold: (item: ReviewItem) => { reason?: string }
  close: () => void
  /** A bank entry read beside this card's answer field, exactly as a Beat reads one. */
  lookup?: { entry: BankEntry; countsAsHelp: boolean; at?: { top: number; left: number } }
  closeLookup: () => void
  /** Opens the same entry in the one Bank module, leaving this card. */
  openInBank?: (entryId: string) => void
  openInterviewRetry?: (ref: Extract<ReviewItem['ref'], { kind: 'interview' }>) => void
}

type Phase = 'asking' | 'result' | 'summary'

type Reply = {
  tone: 'right' | 'close' | 'wrong'
  text: string
  /** The named slip, when the checker was confident about the mistake: the raw class, so
   *  the attempt can record it and the line can name it. */
  slip?: SlipClass
  note?: string
}

const statusCopy: Record<Recall, string> = {
  correct: 'Correct',
  close: 'Close',
  wrong: 'Not this time',
  unchecked: 'Did you have it?',
}

// What the local checker said, in the words the learner reads. A match is quiet; a miss
// carries the checker's own message and, when it is confident, the named slip.
function checkedReply(result: LocalCheckResult): Reply {
  if (result.matches) return { tone: 'right', text: result.message || 'Correct' }
  return {
    tone: result.kind === 'sign' || result.kind === 'factor' || result.kind === 'constant_c' ? 'close' : 'wrong',
    text: result.message,
    ...(result.slip ? { slip: result.slip } : {}),
  }
}

export function PracticeCard({
  data,
  now,
  day,
  dayOf,
  record,
  defer,
  hold,
  close,
  lookup,
  closeLookup,
  openInBank,
  openInterviewRetry,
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
  const [counts, setCounts] = useState({ done: 0, right: 0, reference: 0, selfMarked: 0 })
  // The checker abstained on this item: the message stays in the asking phase and the
  // learner marks the answer themselves.
  const [abstained, setAbstained] = useState(false)
  // Items put off with Later. The rail shows them as set aside, never as finished.
  const [setAside, setSetAside] = useState<readonly string[]>([])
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
  const lookupPermission = entry ? sittingAllows(data, 'lookup', { entryId: entry.id }) : undefined
  const lookupRefusal = lookupPermission && !lookupPermission.allowed ? lookupPermission.refusal : undefined
  const bank = entry && !lookupRefusal ? drillPrompt(entry, data) : undefined
  const retry = ref?.kind === 'interview'
    ? interviewRetries(data).find((entry) => entry.entry === ref.entry && entry.source === ref.source)
    : undefined

  useEffect(() => {
    readReference.current = false
    settled.current = false
    setAbstained(false)
  }, [item])

  // The answer field has focus on each item, so typing and Enter work without a click. An
  // item with no field (a definition said aloud) puts that focus on Check instead; the
  // result and the empty card put it on the one button that continues.
  useEffect(() => {
    if (phase !== 'asking') {
      primary.current?.focus()
      return
    }
    const target = field.current ?? inputField.current ?? checkButton.current ?? primary.current
    target?.focus()
  }, [index, item, phase])

  // Reading a confirmed entry during an attempt is reference help (ADR 8), but only when
  // that entry counts as help: the exam's parity sheet is free, exactly as in a Beat. The
  // palette closes before it, so this is the one moment the card learns a lookup was read.
  useEffect(() => {
    if (lookup) readReference.current = readReference.current || lookup.countsAsHelp
  }, [lookup])

  function help() {
    return {
      hint: 0,
      walkthrough: false,
      visual: false,
      revealed: false,
      ...(readReference.current ? { reference: true } : {}),
    }
  }

  function counted(right: boolean, helped: boolean) {
    setCounts((current) => ({
      done: current.done + 1,
      // A right that read the bank is reference-assisted: it is counted there, never here.
      right: current.right + (right && !helped ? 1 : 0),
      reference: current.reference + (helped ? 1 : 0),
      selfMarked: current.selfMarked,
    }))
  }

  // The learner's own "I had it": held, not recorded, so the Done line says so plainly.
  function selfMarked() {
    setCounts((current) => ({ ...current, done: current.done + 1, selfMarked: current.selfMarked + 1 }))
  }

  // The actions themselves are what makes a repeated click harmless: a settled attempt cannot
  // record again, and the result phase cannot check again. So no click is dropped by its
  // position in a double-click: a quick click on the button that just replaced one still acts.
  function settledReply(written: { reason?: string; retention?: boolean }, line: Reply) {
    settled.current = true
    setAbstained(false)
    setRetained(!!written.retention)
    setReply(line)
    setPhase('result')
  }

  function checkCheckpoint(current: ReviewItem) {
    const found = reviewCheckpoint(data, current)
    if (!found) {
      const permission = sittingAllows(data, 'review')
      setReply({
        tone: 'wrong',
        text: activeSitting(data) && !permission.allowed
          ? permission.refusal
          : 'That item is no longer on the board, so nothing was recorded.',
      })
      setPhase('result')
      return
    }
    const result = checkBeatCheckpoint(found.block, answer, found.variant)
    // An answer the local engine cannot read is not an attempt: nothing is written, and the
    // field stays open so the learner can say it another way or mark it themselves.
    if (!result) {
      setAbstained(true)
      setReply({
        tone: 'wrong',
        text: found.keyed
          ? 'I can’t check that form here. Try a number or expression, or mark it yourself.'
          : 'This one has no local key, so review cannot check it. Mark it yourself.',
      })
      return
    }
    const helped = readReference.current
    const written = record(current, {
      kind: 'checkpoint',
      result: result.matches ? 'match' : 'mismatch',
      keyed: found.keyed,
      help: help(),
      ...(result.slip ? { slip: result.slip } : {}),
    })
    if (written.reason) {
      settledReply({}, { tone: 'wrong', text: written.reason })
      return
    }
    settledReply(written, checkedReply(result))
    counted(result.matches, helped)
  }

  // An answer the local checker cannot judge is the learner's own call, as it is in a drill
  // and on the Beat. "I had it" writes nothing — a self-mark is not teacher review and not a
  // local check — so the item is held for its own rung rather than read as a `continue`.
  // "I didn't" is a learner-reported miss: an unkeyed mismatch that resets the ladder.
  function selfMarkCheckpoint(had: boolean) {
    if (!item || item.ref.kind !== 'checkpoint' || settled.current) return
    if (had) {
      const written = hold(item)
      if (written.reason) {
        settledReply({}, { tone: 'wrong', text: written.reason })
        return
      }
      settledReply(written, {
        tone: 'right',
        text: 'Marked as yours. It comes back on its own day; your mark never certifies it.',
      })
      selfMarked()
      return
    }
    const written = record(item, {
      kind: 'checkpoint',
      result: 'mismatch',
      keyed: false,
      help: help(),
    })
    if (written.reason) {
      settledReply({}, { tone: 'wrong', text: written.reason })
      return
    }
    settledReply(written, { tone: 'wrong', text: 'Marked as not this time.' })
    counted(false, readReference.current)
  }

  function finishBank(outcome: DrillOutcome, line: Reply, note?: string, helped = false) {
    if (!item || !entry || settled.current) return
    const written = record(item, { kind: 'bank', outcome })
    if (written.reason) {
      settledReply({}, { tone: 'wrong', text: written.reason })
      return
    }
    setFact(entry.body)
    settledReply({}, { ...line, ...(note ? { note } : {}) })
    counted((outcome === 'correct' || outcome === 'self-correct') && !helped, helped)
  }

  function checkBank() {
    if (!entry) {
      setReply({ tone: 'wrong', text: 'That entry is no longer in your bank, so nothing was recorded.' })
      setPhase('result')
      return
    }
    const permission = sittingAllows(data, 'lookup', { entryId: entry.id })
    if (!permission.allowed) {
      setReply({ tone: 'wrong', text: permission.refusal })
      setPhase('result')
      return
    }
    const result = recallResult(entry, answer, data)
    // The learner marks anything the checker cannot judge; the fact is shown to compare.
    if (result.outcome === 'unchecked') {
      setFact(entry.body)
      setReply({ tone: 'wrong', text: statusCopy.unchecked })
      setPhase('result')
      return
    }
    // A lookup on this attempt was help: the answer is right, but it is not a clean right,
    // so it holds the rung and the session counts it under "with reference".
    if (result.outcome === 'correct' && readReference.current) {
      finishBank(
        'self-correct',
        { tone: 'right', text: 'Correct, with the entry open. The rung holds.' },
        result.note,
        true,
      )
    } else if (result.outcome === 'correct') finishBank('correct', { tone: 'right', text: statusCopy.correct }, result.note)
    else if (result.outcome === 'close')
      finishBank('wrong', { tone: 'close', text: statusCopy.close }, result.note, readReference.current)
    else finishBank('wrong', { tone: 'wrong', text: statusCopy.wrong }, undefined, readReference.current)
  }

  function check() {
    if (!item || phase !== 'asking' || settled.current) return
    if (item.ref.kind === 'bank') checkBank()
    else if (item.ref.kind === 'checkpoint') checkCheckpoint(item)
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
    if (!item || settled.current) return
    const written = defer(item)
    if (written.reason) {
      setReply({ tone: 'wrong', text: written.reason })
      return
    }
    setSetAside((current) => [...current, item.id])
    next()
  }

  function selfMark(had: boolean) {
    finishBank(
      had ? 'self-correct' : 'self-wrong',
      { tone: had ? 'right' : 'wrong', text: had ? statusCopy.correct : statusCopy.wrong },
      undefined,
      readReference.current,
    )
  }

  // Showing the answer is the learner marking themselves: they did not recall it, so the
  // drill records the same miss the desk's "Show it" does and returns the entry to rung 0.
  function reveal() {
    finishBank('self-wrong', { tone: 'wrong', text: 'Shown, so it counts as a miss.' }, undefined, readReference.current)
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // A dialog opened from this card owns its own keys: the Symbols search must not settle a
    // stale answer, and its Escape closes the dialog, never the card with the typed answer.
    if (nestedDialogOwns(event)) return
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
    ...(counts.selfMarked > 0 ? [`${counts.selfMarked} self-marked`] : []),
  ].join(' · ')
  // The next review day is a time: its own hook keeps the dot inside the span, so clock off
  // hides the whole phrase and never leaves a dangling separator.
  const nextReview = !waiting && after?.next ? weekday(after.next) : undefined

  return (
    <section className="practice" aria-label="Review" onKeyDown={onKeyDown}>
      <header className="practice-head">
        <div>
          <h2>Review</h2>
          {/* One live region at a time: the summary line announces Done, so the progress
              line stops speaking there. */}
          <p className="practice-progress" role={phase === 'summary' ? undefined : 'status'}>
            {phase === 'summary'
              ? 'Done'
              : session.length
                ? `Item ${index + 1} of ${session.length}`
                : ''}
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
            data-state={
              setAside.includes(entry.id)
                ? 'later'
                : phase === 'summary' || at < index
                  ? 'done'
                  : at === index
                    ? 'now'
                    : 'next'
            }
          />
        ))}
        <li data-state={phase === 'summary' ? 'now' : 'next'} className="practice-rail-done" />
      </ol>

      {phase === 'summary' ? (
        <div className="practice-summary">
          <p role="status" aria-live="polite">
            {summary}
            {nextReview && <span data-time> · next review {nextReview}</span>}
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
        // /review opens even with nothing due, so the card says it once and Close holds the key.
        <div className="practice-summary">
          <p role="status">Nothing due today.</p>
          <button className="primary" ref={primary} onClick={close}>
            Close
          </button>
        </div>
      ) : item.ref.kind === 'interview' ? (
        <article className="practice-item" key={item.id}>
          <p className="practice-label">Interview retry</p>
          <h3>{item.title}</h3>
          <p className="practice-note">{retry?.next ?? 'This retry is no longer due.'}</p>
          <div className="practice-actions">
            {retry && openInterviewRetry && (
              <button className="primary" ref={checkButton} onClick={() => {
                if (item.ref.kind === 'interview') openInterviewRetry(item.ref)
              }}>Open retry</button>
            )}
            <button className="outline" ref={primary} onClick={retry ? later : next}>{retry ? 'Later' : 'Next'}</button>
          </div>
        </article>
      ) : item.ref.kind === 'bank' ? (
        <article className="practice-item" key={item.id}>
          <p className="practice-label">Recall · from your bank</p>
          <h3>
            <MathText bareMath>{item.title}</MathText>
          </h3>
          {bank ? (
            <>
              <p className="practice-ask">{bank.ask}</p>
              {bank.appliesWhen && (
                <p className="practice-note">
                  <strong>Applies when</strong> <MathText bareMath>{bank.appliesWhen}</MathText>
                </p>
              )}
              {!!bank.symbols.length && (
                <ul className="practice-symbols">
                  {bank.symbols.map((symbol, at) => (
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
            </>
          ) : (
            <p className="practice-note">
              {lookupRefusal ?? 'This entry is no longer in your bank, so nothing can be recorded.'}
            </p>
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
              {reply && (
                <p className={'practice-line ' + reply.tone} role="status" aria-live="polite">
                  {reply.text}
                </p>
              )}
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
                  <MathText bareMath={!!bank}>{fact}</MathText>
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
        <article className="practice-item" key={item.id}>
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
              {reply && (
                <p className={'practice-line ' + reply.tone} role="status" aria-live="polite">
                  <MathText>{reply.text}</MathText>
                </p>
              )}
              {abstained && (
                <div className="practice-actions">
                  <button onClick={() => selfMarkCheckpoint(true)}>I had it</button>
                  <button onClick={() => selfMarkCheckpoint(false)}>I didn’t</button>
                </div>
              )}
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
                  {reply.slip && <span className="practice-slip">{slipLabel(reply.slip)} · </span>}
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
          {...(openInBank ? { openInBank: () => openInBank(lookup.entry.id) } : {})}
        />
      )}
    </section>
  )
}
