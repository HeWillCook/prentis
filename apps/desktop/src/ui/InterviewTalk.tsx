import { useEffect, useRef, useState } from 'react'
import {
  editInterview, endInterview, hearInterviewer, interviewFocus, interviewTurnDue, readInterviewReply, sayInInterview,
} from '../app'
import {
  interviewMessageLimit, maxInterviewBrief, maxInterviewPad, type InterviewSession,
} from '../contracts'
import type { InterviewEdit, InterviewSend } from './interviewActions'
import { MathText } from './MathText'
import './module-chat.css'

const quickAsks = ['Give me a hint', 'Let’s move on', 'How am I doing?']
const waitingLabels = { open: 'Start the conversation', reply: 'Get a reply', debrief: 'Get feedback' }

function timeLeft(timer: NonNullable<InterviewSession['timer']>, now: number) {
  const seconds = Math.ceil((timer.at + timer.minutes * 60_000 - now) / 1000)
  if (seconds <= 0) return 'Time’s up. Keep going if you like.'
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} left`
}

/**
 * One practice interview: a conversation beside a scratchpad. Nothing here moves the learner
 * along. They can redirect it, set a timer, or end it whenever they like (ADR 18).
 */
export function InterviewTalk({ session, edit, send, back }: {
  session: InterviewSession
  edit: InterviewEdit
  send?: InterviewSend
  back: () => void
}) {
  const [reply, setReply] = useState<string>()
  const [error, setError] = useState('')
  const [showPad, setShowPad] = useState(true)
  // A new interview opens by itself: pressing Start was the request to begin.
  const [wanted, want] = useState(!session.messages.length)
  const [now, setNow] = useState(Date.now)
  const turn = useRef<AbortController>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const busy = reply !== undefined
  const { timer, ended } = session
  const due = interviewTurnDue(session)
  const full = session.messages.length >= interviewMessageLimit - 1
  const canSay = !busy && !full && !!send && !!session.draft.trim()

  // Ask for whatever the interviewer owes next, read from the saved conversation.
  async function hear() {
    if (!send || !due || turn.current) return
    const controller = new AbortController()
    turn.current = controller
    setReply('')
    setError('')
    try {
      const raw = await send('mock', interviewFocus(session, due, Date.now()), controller.signal, (soFar) => {
        if (!controller.signal.aborted) setReply(readInterviewReply(soFar).text)
      })
      if (!controller.signal.aborted && !edit((live) => hearInterviewer(live, session.id, raw, Date.now()))) {
        setError('The reply came back empty. Try again.')
      }
    } catch (problem) {
      if (!controller.signal.aborted) setError(typeof problem === 'string' ? problem : 'The reply didn’t arrive. Try again.')
    } finally {
      // The next request waits for this one to unwind, even after Stop.
      turn.current = null
      setReply(undefined)
    }
  }
  function say(text: string) {
    if (busy || full || !send || !text.trim()) return
    const kept = session.draft
    const saved = edit((live) => {
      const next = sayInInterview(live, session.id, text, Date.now())
      // A quick ask is its own message. Whatever was being typed stays in the box.
      return next && text !== kept ? editInterview(next, session.id, { draft: kept }) : next
    })
    if (saved) want(true)
    else setError('That message couldn’t be saved. Try a shorter one.')
    input.current?.focus()
  }
  function finish() {
    turn.current?.abort()
    if (edit((live) => endInterview(live, session.id, Date.now()))) want(true)
    input.current?.focus()
  }

  // Start, Send and End each ask for one reply. It goes out once the change is saved in this
  // conversation and any stopped reply has finished unwinding.
  useEffect(() => {
    if (!wanted || busy || !due) return
    want(false)
    void hear()
  }, [wanted, busy, due])
  useEffect(() => {
    input.current?.focus()
    return () => turn.current?.abort()
  }, [])
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [session.messages.length, reply])
  useEffect(() => {
    if (!timer || ended) return
    setNow(Date.now())
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(tick)
  }, [timer, ended])

  return (
    <section className="interview-talk">
      <div className="interview-actions">
        <button type="button" onClick={back}>All interviews</button>
        <button type="button" aria-pressed={showPad} onClick={() => setShowPad(!showPad)}>Scratchpad</button>
        {!ended && (
          <select aria-label="Timer" value={timer?.minutes ?? ''} onChange={(event) => {
            const minutes = Number(event.target.value)
            edit((live) => editInterview(live, session.id, { timer: minutes ? { minutes, at: Date.now() } : undefined }))
          }}>
            <option value="">No timer</option>
            {[15, 30, 45, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
          </select>
        )}
        {timer && !ended && <span role="timer" data-time>{timeLeft(timer, now)}</span>}
        {session.helped && <span>With help</span>}
        {!ended && session.messages.length > 0 && (
          <button type="button" className="outline interview-end" onClick={finish}>End and get feedback</button>
        )}
      </div>
      <details>
        <summary>How this should go</summary>
        <textarea rows={3} maxLength={maxInterviewBrief} aria-label="How this should go" value={session.brief}
          onChange={(event) => edit((live) => editInterview(live, session.id, { brief: event.target.value }))} />
        <small>Change this anytime, or just say it. The interviewer sees it with your next message.</small>
      </details>
      <div className="interview-panes">
        <div className="interview-conversation">
          <div className="module-chat-log" role="log" aria-label="Conversation" aria-busy={busy}>
            {session.messages.map((message, index) => (
              <div key={index} className={'module-chat-msg from-' + (message.from === 'learner' ? 'learner' : 'teacher')}>
                {index === ended?.after && <small>Interview ended</small>}
                {/* The learner's own words may be code, so they show exactly as typed. */}
                <div className={'module-chat-text' + (message.from === 'learner' ? ' interview-said' : '')}>
                  {message.from === 'learner' ? message.text : <MathText>{message.text}</MathText>}
                </div>
              </div>
            ))}
            {busy && (
              <div className="module-chat-msg from-teacher">
                <div className="module-chat-text">
                  {reply ? <MathText>{reply}</MathText> : <span className="module-chat-dots" aria-label="Thinking">···</span>}
                </div>
              </div>
            )}
            {error && <p className="module-chat-error" role="alert">{error}</p>}
            {!busy && due && send && (
              <button type="button" onClick={() => want(true)}>{waitingLabels[due]}</button>
            )}
            <div ref={end} />
          </div>
          {!send && <p role="status">Connect a teacher to continue. Your conversation and scratchpad are saved.</p>}
          {full && <p role="status">This conversation is full. Start another interview to keep going.</p>}
          <div className="module-chat-row">
            <textarea ref={input} rows={2} maxLength={8000} aria-label="Your answer" value={session.draft}
              placeholder={ended ? 'Ask about the feedback…' : 'Answer, ask, or change direction…'}
              onChange={(event) => edit((live) => editInterview(live, session.id, { draft: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  if (canSay) say(session.draft)
                }
              }} />
            {busy
              ? <button type="button" onClick={() => turn.current?.abort()}>Stop</button>
              : <button type="button" className="primary" disabled={!canSay} onClick={() => say(session.draft)}>Send</button>}
          </div>
          {!ended && (
            <div className="interview-actions">
              {quickAsks.map((text) => (
                <button key={text} type="button" className="suggestion" disabled={busy || full || !send || !session.messages.length}
                  onClick={() => say(text)}>{text}</button>
              ))}
            </div>
          )}
        </div>
        {showPad && (
          <label className="interview-pad">Scratchpad
            <textarea maxLength={maxInterviewPad} className="interview-code" value={session.pad}
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              placeholder="Code, notes, anything. The interviewer sees it when you send a message."
              onChange={(event) => edit((live) => editInterview(live, session.id, { pad: event.target.value }))} />
          </label>
        )}
      </div>
    </section>
  )
}
