import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Item, Subject } from '../contracts'
import { buildMixedSet, checkItem, recordConfusion, subjectItems } from '../app'
import { slipLabel } from '../teaching-tools'
import { MathText } from './MathText'
import { localClock, localDay } from './clock'
import { nestedDialogOwns } from './keys'
import './practice.css'

// Mixed practice (X7): a local, topic-blinded set of 6–10 items. The learner commits to a
// method before solving; a wrong method is sent to the discrimination log, never evidence.
// Answers are judged by the same local checker as the Practice card. Nothing here contacts
// the teacher, writes evidence, moves the path or claims mastery.
export type MixedPracticeProps = {
  data: Subject
  edit: (next: Subject) => void
  close: () => void
  /** 6 to 10. Defaults to 8. */
  size?: number
}

type Phase = 'method' | 'solve' | 'result' | 'summary'
type MethodChoice = { id: string; label: string }
type Outcome = 'right' | 'wrong' | 'shown' | 'unchecked' | 'self-right' | 'self-wrong'
type Line = { tone: 'right' | 'wrong' | 'close' | 'muted'; text: string; slip?: string }

const dayOf = (at: number) => localDay(new Date(at))

// The method label a learner reads. Journey steps carry the display title; older subjects
// use topics in order, and fixtures or loose entries may use the topic id itself.
function methodLabel(data: Subject, topicId: string): string {
  const step = data.journey?.steps.find((candidate) => candidate.id === topicId)
  if (step) return step.topic
  const archived = data.journey?.archived.find((candidate) => candidate.id === topicId)
  if (archived) return archived.name
  if (!data.journey) {
    const index = Number(topicId.replace(/^original-/, ''))
    if (/^original-\d+$/.test(topicId) && Number.isInteger(index) && data.topics[index]) return data.topics[index]!
  }
  return topicId
}

function methodsFor(data: Subject, items: readonly Item[]) {
  const topicOf = new Map(subjectItems(data).map((item) => [item.id, item.topic]))
  const correct = new Map<string, MethodChoice>()
  const choices = new Map<string, MethodChoice>()
  for (const item of items) {
    const topic = topicOf.get(item.id)
    if (!topic) continue
    const choice = { id: topic, label: methodLabel(data, topic) }
    correct.set(item.id, choice)
    if (!choices.has(topic)) choices.set(topic, choice)
  }
  return {
    correct,
    methods: [...choices.values()].sort((left, right) => left.label.localeCompare(right.label)),
  }
}

export function MixedPractice({ data, edit, close, size }: MixedPracticeProps) {
  // The set and its hidden method map are fixed when the card opens: logging a confusion
  // must never reshuffle the rest of the set under the learner's hands.
  const [opening] = useState(() => {
    const built = buildMixedSet(data, {
      size: size ?? 8,
      minTopics: 3,
      day: localDay(),
      dayOf,
    })
    return { built, ...methodsFor(data, built.items) }
  })
  const items = opening.built.items
  const reason = opening.built.reason

  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>('method')
  const [picked, setPicked] = useState<MethodChoice>()
  const [methodNotice, setMethodNotice] = useState<Line>()
  const [answer, setAnswer] = useState('')
  const [reply, setReply] = useState<Line>()
  const [fact, setFact] = useState<string>()
  const [outcome, setOutcome] = useState<Outcome>()
  const [counts, setCounts] = useState({ done: 0, right: 0, helped: 0, selfMarked: 0, confusions: 0 })

  const field = useRef<HTMLInputElement>(null)
  const firstChoice = useRef<HTMLButtonElement>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const settled = useRef(false)
  const counted = useRef(false)
  const methodChosen = useRef(false)
  const loggedChoices = useRef(new Set<string>())
  const helped = useRef(false)

  // Chain edits from the latest subject even if a parent has not yet re-rendered the prop.
  const lastProp = useRef(data)
  const live = useRef(data)
  if (data !== lastProp.current) {
    lastProp.current = data
    live.current = data
  }

  const item = items[index]

  useEffect(() => {
    if (reason) {
      primary.current?.focus()
      return
    }
    if (phase === 'summary' || phase === 'result') primary.current?.focus()
    else if (phase === 'solve') field.current?.focus()
    else firstChoice.current?.focus()
  }, [index, item, phase, reason, outcome, reply])

  // Count each item at most once, however many answers it took to settle it.
  function countDone(extra: { right?: boolean; helped?: boolean } = {}) {
    if (counted.current) return
    counted.current = true
    setCounts((current) => ({
      ...current,
      done: current.done + 1,
      right: current.right + (extra.right ? 1 : 0),
      helped: current.helped + (extra.helped ? 1 : 0),
    }))
  }

  function choose(choice: MethodChoice) {
    if (!item || phase !== 'method' || methodChosen.current) return
    const correct = opening.correct.get(item.id)
    if (!correct || correct.id === choice.id) {
      methodChosen.current = true
      setPicked(choice)
      setPhase('solve')
      return
    }
    // A wrong method is retryable: keep the choices open and never log the same pick twice.
    if (loggedChoices.current.has(choice.id)) {
      setMethodNotice({
        tone: 'close',
        text: `Already logged. Try ${correct.label}.`,
      })
      return
    }
    const result = recordConfusion(
      live.current,
      { itemId: item.id, picked: choice.label, correct: correct.label },
      localClock(),
    )
    if (result.reason) {
      setMethodNotice({ tone: 'wrong', text: result.reason })
      return
    }
    loggedChoices.current.add(choice.id)
    helped.current = true
    live.current = result.data
    edit(result.data)
    setCounts((current) => ({ ...current, confusions: current.confusions + 1 }))
    setMethodNotice({
      tone: 'close',
      text: `Method mix-up logged. You picked ${choice.label}. This one uses ${correct.label}. Choose another method.`,
    })
  }

  function check() {
    if (!item || phase !== 'solve' || settled.current || !answer.trim()) return
    const checked = checkItem(live.current, item, answer)
    if (!checked) {
      settled.current = true
      setPhase('result')
      setOutcome('unchecked')
      setFact(item.key)
      setReply({
        tone: 'muted',
        text: 'The local checker can’t check that form here. Compare with the stored answer, then mark it yourself.',
      })
      countDone({ helped: helped.current })
      return
    }
    if (checked.matches) {
      const withHelp = helped.current
      settled.current = true
      setPhase('result')
      setOutcome('right')
      setReply({
        tone: 'right',
        text: withHelp
          ? 'Correct, with help shown.'
          : checked.message || 'Correct',
      })
      countDone({ right: !withHelp, helped: withHelp })
      return
    }
    // A wrong answer stays in the editable solve field so Try again is real. It is not
    // counted or settled until the learner gets it, asks for the answer, or leaves with Next.
    const slip = checked.slip ? slipLabel(checked.slip) : undefined
    setOutcome('wrong')
    setReply({
      tone: 'wrong',
      text: checked.message || 'Try again.',
      ...(slip ? { slip } : {}),
    })
  }

  // Showing the answer is help, never a right answer and never evidence.
  function reveal() {
    if (!item || phase !== 'solve' || settled.current) return
    settled.current = true
    setPhase('result')
    setOutcome('shown')
    setFact(item.key)
    setReply({
      tone: 'muted',
      text: 'Answer shown — this counts as help, not right, and nothing is added to your mastery.',
    })
    countDone({ helped: true })
  }

  // Next stays optional after a wrong answer: leaving counts the item once, never as right.
  function leaveWrong() {
    if (!item || phase !== 'solve' || outcome !== 'wrong') return
    countDone({ helped: helped.current })
    next()
  }

  function selfMark(had: boolean) {
    if (!item || phase !== 'result' || outcome !== 'unchecked') return
    setOutcome(had ? 'self-right' : 'self-wrong')
    setReply({
      tone: 'muted',
      text: had
        ? 'Marked as yours. This is your own mark, not a local check, and it changes no mastery.'
        : 'Marked as not this time. This is your own mark, not a local check.',
    })
    setCounts((current) => ({ ...current, selfMarked: current.selfMarked + 1 }))
  }

  function next() {
    if (index + 1 >= items.length) {
      setPhase('summary')
      return
    }
    setIndex(index + 1)
    setPhase('method')
    setPicked(undefined)
    setMethodNotice(undefined)
    setAnswer('')
    setReply(undefined)
    setFact(undefined)
    setOutcome(undefined)
    settled.current = false
    counted.current = false
    methodChosen.current = false
    loggedChoices.current = new Set()
    helped.current = false
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // A Symbols dialog opened from an answer field owns its own keys, never this card.
    if (nestedDialogOwns(event)) return
    if (event.key === 'Escape') {
      if (event.nativeEvent.isComposing) return
      event.preventDefault()
      close()
      return
    }
    if (phase === 'method' && !event.metaKey && !event.ctrlKey && !event.altKey && /^[1-9]$/.test(event.key)) {
      const target = event.target
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]')) return
      const choice = opening.methods[Number(event.key) - 1]
      if (choice) {
        event.preventDefault()
        choose(choice)
      }
      return
    }
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (event.target instanceof Element && event.target.closest('button')) return
    if (phase === 'solve') {
      if (!answer.trim()) return
      event.preventDefault()
      check()
    } else if (phase === 'result' && outcome) {
      event.preventDefault()
      next()
    }
  }

  const summary = [
    `${counts.done} done`,
    `${counts.right} right`,
    ...(counts.helped ? [`${counts.helped} with help`] : []),
    ...(counts.selfMarked ? [`${counts.selfMarked} self-marked`] : []),
    ...(counts.confusions
      ? [`${counts.confusions} method mix-up${counts.confusions === 1 ? '' : 's'} logged`]
      : []),
  ].join(' · ')

  return (
    <section className="practice" aria-label="Mixed practice" onKeyDown={onKeyDown}>
      <header className="practice-head">
        <div>
          <h2>Mixed practice</h2>
          <p className="practice-progress" role={phase === 'summary' || reason ? undefined : 'status'}>
            {reason ? '' : phase === 'summary' ? 'Done' : items.length ? `Item ${index + 1} of ${items.length}` : ''}
          </p>
        </div>
        <button type="button" className="outline" onClick={close}>
          Close
        </button>
      </header>

      {reason ? (
        <div className="practice-summary">
          <p role="status">{reason}</p>
          <button type="button" className="primary" ref={primary} onClick={close}>
            Close
          </button>
        </div>
      ) : phase === 'summary' ? (
        <div className="practice-summary">
          <p role="status" aria-live="polite">
            {summary}
          </p>
          <p className="practice-waiting">Local practice only — nothing here changes your mastery or study path.</p>
          <button type="button" className="primary" ref={primary} onClick={close}>
            Close
          </button>
        </div>
      ) : !item ? (
        <div className="practice-summary">
          <p role="status">No questions in this mixed set.</p>
          <button type="button" className="primary" ref={primary} onClick={close}>
            Close
          </button>
        </div>
      ) : (
        <>
          <ol className="practice-rail" aria-hidden="true">
            {items.map((entry, at) => (
              <li
                key={entry.id}
                data-state={at < index ? 'done' : at === index ? 'now' : 'next'}
              />
            ))}
            <li data-state="next" className="practice-rail-done" />
          </ol>
          <article className="practice-item" key={item.id}>
            <p className="practice-label">
              {phase === 'method' ? 'Method first' : phase === 'solve' ? 'Solve' : 'Result'}
            </p>
            <h3>
              <MathText>{item.stem}</MathText>
            </h3>

            {phase === 'method' ? (
              <>
                <p className="practice-ask">
                  Which method fits this question? Choose before solving; no topic label is shown.
                </p>
                <div className="practice-actions" role="group" aria-label="Choose the method">
                  {opening.methods.map((choice, at) => (
                    <button
                      key={choice.id}
                      ref={at === 0 ? firstChoice : undefined}
                      type="button"
                      title={at < 9 ? `Press ${at + 1}` : undefined}
                      onClick={() => choose(choice)}
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
                {methodNotice && (
                  <p className={'practice-line ' + methodNotice.tone} role="status" aria-live="polite">
                    {methodNotice.text}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="practice-note">Method chosen: {picked?.label ?? '—'}</p>
                {methodNotice && <p className="practice-note">Method help used.</p>}
                {phase === 'solve' ? (
                  <>
                    <input
                      ref={field}
                      aria-label="Final answer"
                      data-answer-field=""
                      data-practice-field=""
                      placeholder="Type your final answer · Enter to check"
                      maxLength={1000}
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                    />
                    {reply && (
                      <p className={'practice-line ' + reply.tone} role="status" aria-live="polite">
                        {reply.slip && <span className="practice-slip">{reply.slip} · </span>}
                        {reply.text}
                      </p>
                    )}
                    <div className="practice-actions">
                      <button type="button" className="primary" onClick={check} disabled={!answer.trim()}>
                        Check
                      </button>
                      <button type="button" onClick={reveal}>
                        Show answer
                      </button>
                      {outcome === 'wrong' && (
                        <button type="button" onClick={leaveWrong}>
                          Next
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="practice-result">
                    {reply && (
                      <p className={'practice-line ' + reply.tone} role="status" aria-live="polite">
                        {reply.slip && <span className="practice-slip">{reply.slip} · </span>}
                        {reply.text}
                      </p>
                    )}
                    {fact && (
                      <div className="practice-fact">
                        <MathText bareMath={item.ref.kind === 'bank'}>{fact}</MathText>
                      </div>
                    )}
                    {outcome === 'unchecked' ? (
                      <div className="practice-actions">
                        <button type="button" className="primary" ref={primary} onClick={() => selfMark(true)}>
                          I had it
                        </button>
                        <button type="button" onClick={() => selfMark(false)}>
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
                  </div>
                )}
              </>
            )}
          </article>
        </>
      )}
    </section>
  )
}
