import { useEffect, useRef, useState } from 'react'
import {
  abandonRound, advanceRound, asksForInterviewHint, behavioralPrompts, editRound, firstInterviewGap,
  guardInterviewReply, interviewNudge, interviewPhase, interviewRubric, interviewStages, interviewTiming,
  markRoundAssisted, mockProblem, recordInterviewQuestion, scoreRound,
} from '../app'
import type { InterviewRound, RoundWork } from '../contracts'
import { localDay } from './clock'
import type { InterviewEdit, InterviewSend } from './interviewActions'

const workItems = [
  { key: 'intro', phase: 'intro', label: 'Introduction', max: 1000 },
  { key: 'approach', phase: 'coding', label: 'Your approach', max: 1000 },
  { key: 'code', phase: 'coding', label: 'Code', max: 4000 },
  { key: 'tests', phase: 'coding', label: 'Normal and boundary tests', max: 1000 },
  { key: 'costs', phase: 'coding', label: 'Time and space costs', max: 600 },
  { key: 'behavioral', phase: 'behavioral', label: 'Behavioral and project answer', max: 2200 },
  { key: 'questions', phase: 'questions', label: 'Questions for the interviewer', max: 1000 },
] as const

function timeLabel(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function MockInterview({ round, edit, send, back }: {
  round: InterviewRound
  edit: InterviewEdit
  send?: InterviewSend
  back: () => void
}) {
  const [now, setNow] = useState(Date.now)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<{ phase: string; text: string; held?: boolean }>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [ending, setEnding] = useState(false)
  const turn = useRef<AbortController>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const { phase, deadline } = interviewTiming(round, now)
  const problem = mockProblem(round.problem)
  const scoring = !round.abandoned && !round.scored && (phase === 'scoring' || phase === 'finished')
  const speaking = phase !== 'scoring' && phase !== 'finished'
  const gap = round.scored ? firstInterviewGap(round.scored.items) : -1
  const stage = interviewStages.find(({ id }) => id === phase)

  useEffect(() => {
    if (phase === 'finished') return
    const interval = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(interval)
  }, [phase])
  useEffect(() => {
    heading.current?.focus()
  }, [phase])
  useEffect(() => () => turn.current?.abort(), [])

  function write(field: keyof RoundWork, text: string) {
    const at = Date.now()
    if (!edit((live) => editRound(live, round.id, field, text, at))) {
      setError('This stage has ended. Your earlier work is saved.')
      setNow(at)
    }
  }

  async function ask(mode: 'question' | 'follow-up' | 'score') {
    if (!send || turn.current) return
    const score = mode === 'score'
    const actualPhase = interviewPhase(round, Date.now())
    if (actualPhase !== phase && !(score && actualPhase === 'finished' && phase === 'scoring')) {
      setNow(Date.now())
      return
    }
    const submitted = mode === 'question' ? question.trim() : ''
    if (!score && phase === 'coding' && asksForInterviewHint(submitted)) {
      if (edit((live) => recordInterviewQuestion(live, round.id, submitted, Date.now()))) {
        setError('')
        setAnswer({ phase, text: interviewNudge })
        setQuestion('')
      }
      return
    }
    const controller = new AbortController()
    turn.current = controller
    setPending(true)
    setError('')
    const work = Object.fromEntries(workItems.filter(({ phase: workPhase }) => score
      ? workPhase === 'coding' || workPhase === 'behavioral'
      : workPhase === phase,
    ).map(({ key }) => [key, round[key] ?? '']))
    const focus = {
      scope: round.id,
      stage: phase,
      ...(score || phase === 'coding' ? { problem } : {}),
      ...(phase === 'behavioral' ? { prompt: behavioralPrompts[round.behavioralPrompt] } : {}),
      work,
      ...(score ? {} : {
        question: submitted,
        ...(answer?.phase === phase ? { previous: answer.text } : {}),
      }),
    }
    try {
      const raw = await send(score ? 'score' : 'mock', focus, controller.signal)
      if (controller.signal.aborted) return
      if (score) {
        const at = Date.now()
        if (!edit((live) => scoreRound(live, round.id, raw, { now: at, day: localDay(new Date(at)) }))) {
          setError('The teacher returned an incomplete score or cited work that wasn’t submitted. Try again.')
        }
      } else if (interviewPhase(round, Date.now()) === phase) {
        const checked = guardInterviewReply(raw, {
          ...(phase === 'coding' ? { problem } : {}),
          approach: phase === 'coding' ? (round.approach ?? '') : '',
          costs: phase === 'coding' ? round.costs : '',
        })
        setAnswer({ phase, ...checked })
        if (!checked.held && mode === 'question') {
          setQuestion((current) => current.trim() === submitted ? '' : current)
        }
      }
    } catch (problem) {
      if (!controller.signal.aborted) setError(typeof problem === 'string' ? problem : 'The teacher didn’t answer. Try again.')
    } finally {
      turn.current = null
      setPending(false)
    }
  }

  return (
    <section className="interview-section">
      <div className={stage ? 'interview-stage-head' : undefined}>
        <h3 tabIndex={-1} ref={heading}>{stage?.label ?? (round.abandoned ? 'Round ended early' : round.scored ? 'Round score' : 'Time’s up')}</h3>
        {stage && <span role="timer" data-time>{timeLabel(deadline - now)} left</span>}
      </div>
      {stage && (
        <ol className="interview-stages" aria-label="Round stages">
          {interviewStages.map((item) => (
            <li key={item.id} aria-current={item.id === phase ? 'step' : undefined}>{item.label}
              <span data-time> · {item.minutes} min</span>
            </li>
          ))}
        </ol>
      )}
      {phase === 'intro' && <p>Introduce yourself and explain what draws you to the role.</p>}
      {phase === 'coding' ? (
        <div className="interview-problem">
          <strong>{problem.title}</strong>
          <p style={{ whiteSpace: 'pre-wrap' }}>{problem.prompt}</p>
        </div>
      ) : (scoring || phase === 'finished') && (
        <details>
          <summary>Problem statement · {problem.title}</summary>
          <p style={{ whiteSpace: 'pre-wrap' }}>{problem.prompt}</p>
        </details>
      )}
      {phase === 'coding' && problem.facts && (
        <details><summary>Problem facts</summary><ul>{Object.values(problem.facts).map((fact) => <li key={fact}>{fact}</li>)}</ul></details>
      )}
      {phase === 'behavioral' && <p>{behavioralPrompts[round.behavioralPrompt]}</p>}
      {phase === 'questions' && <p>Ask the questions you’d want time for at the end of a real interview.</p>}
      {workItems.filter((item) => item.phase === phase).map((item) => (
        <label className="interview-field" key={item.key}>{item.label}
          <textarea rows={item.key === 'code' ? 9 : 3} maxLength={item.max} value={round[item.key] ?? ''}
            className={item.key === 'code' ? 'interview-code' : undefined}
            autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
            onChange={(event) => write(item.key, event.target.value)} />
        </label>
      ))}
      {(scoring || phase === 'finished') && (
        <details>
          <summary>Submitted work</summary>
          {workItems.filter(({ key }) => round[key]).map(({ key, label }) => (
            <div key={key}><strong>{label}</strong><pre>{round[key]}</pre></div>
          ))}
        </details>
      )}
      {speaking && send && (
        <div className="interview-turn">
          <label className="interview-field">Ask the interviewer
            <input value={question} maxLength={600} onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && !pending && question.trim()) {
                  event.preventDefault()
                  void ask('question')
                }
              }} />
          </label>
          <p>{phase === 'coding'
            ? 'Sending shares the problem, your current coding work, and this message.'
            : 'Sending shares the current section’s work and this message.'}</p>
          <div className="interview-actions">
            <button type="button" disabled={pending || !question.trim()} onClick={() => void ask('question')}>Send question</button>
            <button type="button" disabled={pending} onClick={() => void ask('follow-up')}>Ask for a follow-up</button>
          </div>
          {answer?.phase === phase && (
            <p role="status" className="interview-reply">{answer.held && 'Reply held back. '}{answer.text}</p>
          )}
        </div>
      )}
      {!send && (speaking || scoring) && <p>Teacher unavailable. You can continue and keep your work.</p>}
      {(phase === 'coding' || scoring) && (
        <label><input type="checkbox" checked={round.assisted ?? false} disabled={pending}
          onChange={(event) => edit((live) => markRoundAssisted(live, round.id, event.target.checked, Date.now()))} /> I used outside help on the code</label>
      )}
      {round.hintRequested && <p role="status">With help · You asked for a hint during coding.</p>}
      {scoring && (
        <div className="interview-turn">
          <p>Scoring shares the problem, approach, code, tests, costs and behavioral answer. The teacher judges by tracing.</p>
          <button type="button" className="primary" disabled={pending || !send} onClick={() => void ask('score')}>Ask teacher to score</button>
        </div>
      )}
      {round.scored && (
        <div>
          <ol className="interview-score">
            {interviewRubric.map(({ label }, index) => {
              const mark = round.scored!.items[index]!
              return <li key={label}><strong>{label} · {mark.yes ? 'Yes' : 'No'}</strong>
                {index === 0 && round.assisted && <p>You recorded outside help.</p>}
                {mark.quote ? <blockquote>{mark.quote}</blockquote> : <p>No supporting evidence in this answer.</p>}
              </li>
            })}
          </ol>
          <p>{gap < 0 ? 'All four rubric items passed.' : 'Next retry: ' + interviewRubric[gap]!.retry}</p>
        </div>
      )}
      {pending && <p role="status">Waiting for the interviewer… <button type="button" onClick={() => turn.current?.abort()}>Stop</button></p>}
      {error && <p role="alert">{error}</p>}
      <div className="interview-actions">
        {speaking && <button type="button" className="primary" onClick={() => {
          turn.current?.abort()
          const at = Date.now()
          edit((live) => advanceRound(live, round.id, phase, at))
          setNow(at)
          setQuestion('')
          setError('')
        }}>Finish section</button>}
        <button type="button" onClick={back}>Back to rounds</button>
        {speaking && !ending && <button type="button" onClick={() => setEnding(true)}>End round early</button>}
        {speaking && ending && (
          <button type="button" onClick={() => {
            const at = Date.now()
            turn.current?.abort()
            edit((live) => abandonRound(live, round.id, at))
            setNow(at)
          }}>End and keep work</button>
        )}
        {speaking && ending && <button type="button" onClick={() => setEnding(false)}>Keep going</button>}
      </div>
    </section>
  )
}
