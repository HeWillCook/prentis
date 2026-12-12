import { useEffect, useRef, useState, type Dispatch, type Ref } from 'react'
import {
  ArrowDown, ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight,
  Flag, Pause, Play, RotateCcw, StepForward,
} from 'lucide-react'
import { canSubmit, predictionPause, type LearnerAction, type LessonState } from '../app'
import { reasons, type Checkpoint } from '../contracts'
import { actor, currentTrace, eventLabels, tools, verify } from '../teaching-tools'

type Props = {
  state: LessonState
  dispatch: Dispatch<LearnerAction>
  review?: Checkpoint
  text: boolean
  setText(value: boolean): void
  answerRef: Ref<HTMLButtonElement>
  saveTimeline?: () => void
  onReview(): void
  onConfirm(): void
  onDismiss(): void
}
function Timeline({ state, dispatch, review, text, setText }: Pick<Props, 'state' | 'dispatch' | 'review' | 'text' | 'setText'>) {
  const [playing, setPlaying] = useState(false)
  const { trace, saved, response } = state
  const { order, cursor, buffered } = trace
  const live = currentTrace(trace)
  const limit = saved ? order.length : predictionPause
  const done = cursor === limit
  const locked = !!state.pending || !!review
  const signal = live.listeners === null ? 'Not sent' : live.delivered ? 'Delivered' : buffered ? 'Buffered' : 'Missed'
  const worker = live.skipped ? 'Skipped wait' : live.blocked ? 'Asleep' : live.delivered ? 'Notified' : 'Running'
  const marked = !saved && response.marker

  useEffect(() => {
    if (!playing) return
    if (done || locked) { setPlaying(false); return }
    const timer = window.setTimeout(() => dispatch({ type: 'step' }), 620)
    return () => window.clearTimeout(timer)
  }, [cursor, dispatch, done, locked, playing])

  function act(action: LearnerAction) {
    setPlaying(false)
    dispatch(action)
  }
  return <>
    <div className="tool-title">
      <h3>Event order</h3>
      <div className="tabs">
        <button aria-pressed={!text} onClick={() => setText(false)}>Timeline</button>
        <button aria-pressed={text} onClick={() => setText(true)}>Text</button>
      </div>
    </div>
    <div className="simulation">
      {text ? <ol className="text-trace">
        {order.map((event, index) => <li key={event}>
          {actor(event)}: {eventLabels[event]} · {index < cursor ? 'Done' : index === cursor ? 'Next' : 'Later'}
          {marked === index + 1 && ' · Predicted wake-up'}
        </li>)}
      </ol> : <div className="timeline">
        {order.map((event, index) => {
          const status = index < cursor ? 'past' : index === cursor ? 'upcoming' : 'future'
          const selected = marked === index + 1
          return <div className={`row ${status} ${selected ? 'marked' : ''}`} key={event}>
            <button className="event" aria-label={`Mark step ${index + 1}: ${actor(event)} ${eventLabels[event]}`}
              aria-pressed={selected} disabled={!!saved || locked}
              onClick={() => act({ type: 'predict', marker: index + 1 })}>
              <span className={'key mini ' + (status === 'upcoming' ? 'hot' : status === 'past' ? 'past' : '')}>
                {status === 'past' ? <Check /> : index + 1}
              </span>
              {eventLabels[event]}{selected && <Flag />}
              <small>{actor(event)}</small>
            </button>
            <div className="row-end">
              {saved ? ([-1, 1] as const).map(direction => {
                const adjacent = order[index + direction]
                return <button className="icon" key={direction} aria-label={`Move ${eventLabels[event]} ${direction < 0 ? 'earlier' : 'later'}`}
                  disabled={!adjacent || actor(adjacent) === actor(event) || locked}
                  onClick={() => act({ type: 'move', index, direction })}>
                  {direction < 0 ? <ArrowUp /> : <ArrowDown />}
                </button>
              }) : status === 'upcoming' ? 'Next' : null}
            </div>
          </div>
        })}
      </div>}
      <div className="values" role="status">
        <div>Queue<strong>{live.item ? '1 item' : 'Empty'}</strong></div>
        <div className={live.listeners === false && !buffered ? 'highlight' : ''}>Wait list<strong>{live.registered ? 'Worker' : 'Empty'}</strong></div>
        <div>Signal<strong>{signal}</strong></div>
        <div>Worker<strong>{worker}</strong></div>
      </div>
      <div className="playback">
        <button className="icon" aria-label="Reset timeline" disabled={locked} onClick={() => act({ type: 'reset' })}><RotateCcw /></button>
        <button className="icon" aria-label="Previous step" disabled={cursor === 0 || locked} onClick={() => act({ type: 'back' })}><ChevronLeft /></button>
        <span>Step {cursor} of {order.length}</span>
        <button className="icon" aria-label="Next step" disabled={done || locked} onClick={() => act({ type: 'step' })}><ChevronRight /></button>
        <button className="outline" disabled={locked} onClick={() => {
          if (!playing) dispatch({ type: 'reset' })
          setPlaying(!playing)
        }}>{playing ? <Pause /> : <Play />}{playing ? 'Pause' : 'Replay'}</button>
      </div>
    </div>
    {saved && text && <div className="text-order">
      {order.map((event, index) => <div key={event}>{eventLabels[event]}
        {([-1, 1] as const).map(direction => {
          const adjacent = order[index + direction]
          return <button key={direction} disabled={locked || !adjacent || actor(adjacent) === actor(event)}
            onClick={() => act({ type: 'move', index, direction })}>{direction < 0 ? 'Earlier' : 'Later'}</button>
        })}
      </div>)}
    </div>}
    {!saved && <p className="pause-note"><Pause />Replay stops before the signal</p>}
  </>
}

function Review({ state, review, onConfirm, onDismiss }: Props) {
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => { confirm.current?.focus() }, [review])
  if (!review) return null
  return <section className="review" onKeyDown={event => { if (event.key === 'Escape') onDismiss() }}>
    <h3>What the demo teacher will see</h3>
    <p>{tools.response.describe({ ...state.response, ...review.response })}</p>
    <p>Step {review.stateDelta.cursor} · {review.stateDelta.order.map(event => eventLabels[event]).join(' → ')}</p>
    <p>{state.trace.buffered ? 'Buffered' : 'Unbuffered'} · {state.hintsUsed} hints · {state.solutionSeen ? 'Solution or exploration opened' : 'No solution opened'}</p>
    <small>This stays on your device. {review.kind !== 'answer' && 'Help does not count as an answer.'}</small>
    <div className="actions"><button onClick={onDismiss}>Go back</button>
      <button className="primary" onClick={onConfirm} ref={confirm}>
        {review.kind === 'answer' ? 'Send answer' : review.kind === 'hint' ? 'Request hint' : 'Reveal answer'}<ArrowRight />
      </button>
    </div>
  </section>
}

function Exploration({ state, dispatch }: Pick<Props, 'state' | 'dispatch'>) {
  const { trace, next } = state
  const live = currentTrace(trace)
  const finished = trace.cursor === trace.order.length
  const verification = verify({ observer: ['read', 'register', 'wait'], buffered: trace.buffered })
  const challenge = next === 'construct-counterexample' ? 'Make the worker miss a signal' : next === 'inspect-wait-list' ? 'Try registering earlier' : 'Try a different order'
  return <div className="explore">
    <h3>{challenge}</h3>
    <p>Use the arrows to move events, then replay. Each participant keeps its own steps in order.</p>
    <label><input type="checkbox" checked={trace.buffered} disabled={!!state.pending} onChange={() => dispatch({ type: 'buffer' })} />Save signals for future waiters</label>
    {finished && <div role="status" className="result">
      <strong>{live.blocked ? 'Missed wake-up.' : live.skipped ? 'The worker saw the item and skipped waiting.' : 'The signal reached the worker.'}</strong>{' '}
      {verification.safe ? `All ${verification.orderCount} legal orders avoid a missed wake-up with buffering.` : `${verification.missed.length} of ${verification.orderCount} legal orders can still fail without buffering.`}
    </div>}
  </div>
}

export function Workbench(props: Props) {
  const { state, dispatch, review, onReview } = props
  const { response, trace, saved, pending } = state
  const [savedOrder, setSavedOrder] = useState<string>()
  const signature = JSON.stringify([trace.order, trace.buffered])
  return <section className="bench" aria-label="Workbench">
    <div className="pane-head"><h2><StepForward />Workbench</h2>
      <button className="outline" disabled={!!pending || !!review} onClick={() => dispatch({ type: saved ? 'resume' : 'explore' })}>
        {saved ? 'Back to prediction' : 'Explore freely'}</button>
    </div>
    <div className="bench-body">
      <Timeline state={state} dispatch={dispatch} review={review} text={props.text} setText={props.setText} />
      {review ? <Review {...props} /> : saved ? <Exploration state={state} dispatch={dispatch} /> :
        <fieldset className="prediction" disabled={!!pending}>
          <legend>Will the worker wake up?</legend>
          <div className="choices">
            <button aria-pressed={response.prediction === false} onClick={() => dispatch({ type: 'predict', marker: null })}>Stays asleep</button>
            <select aria-label="Wakes at step" className={response.prediction ? 'selected' : ''} value={response.marker ?? ''}
              onChange={event => dispatch({ type: 'predict', marker: Number(event.target.value) })}>
              <option value="" disabled>Wakes at step…</option>
              {trace.order.map((event, index) => <option key={event} value={index + 1}>Step {index + 1} · {eventLabels[event]}</option>)}
            </select>
          </div>
          <label htmlFor="reason">My reasoning</label>
          <select id="reason" value={response.choice} onChange={event => dispatch({ type: 'choose', value: event.target.value })}>
            <option value="" disabled>Choose the closest explanation…</option>
            {response.choices.map(reason => <option key={reason}>{reason}</option>)}
          </select>
          {response.choice === reasons.other && <textarea aria-label="Explain your thinking" maxLength={2000} placeholder="Explain in your own words…"
            value={response.explanation} onChange={event => dispatch({ type: 'explain', text: event.target.value })} />}
          <div className="actions">
            <small>{response.choice === reasons.other ? 'The demo can’t grade free text.' : 'Review before sharing.'}</small>
            <button ref={props.answerRef} className="primary" disabled={!canSubmit(state)} onClick={onReview}>Review answer <ArrowRight /></button>
          </div>
        </fieldset>}
      {saved && props.saveTimeline && <button className="outline" disabled={signature === savedOrder}
        onClick={() => { props.saveTimeline?.(); setSavedOrder(signature) }}>
        {signature === savedOrder ? 'Added to topic artifacts' : 'Save timeline'}
      </button>}
      {state.submissions.length > 0 && <details className="attempts">
        <summary>Previous answers ({state.submissions.length})</summary>
        {state.submissions.map(({ checkpoint, correct, assessment }) => <p key={checkpoint.attemptId}>
          <strong>{correct ? 'Correct prediction' : 'Prediction did not match'} · {checkpoint.response.prediction ? `Step ${checkpoint.response.marker}` : 'Stays asleep'}</strong><br />
          {checkpoint.response.choice} {checkpoint.response.explanation}<br />
          <small>{checkpoint.hintsUsed} hints · {checkpoint.solutionSeen ? 'Prior exposure' : 'No reveal'} · {assessment ? 'Feedback received' : 'No feedback'}</small>
        </p>)}
      </details>}
    </div>
  </section>
}
