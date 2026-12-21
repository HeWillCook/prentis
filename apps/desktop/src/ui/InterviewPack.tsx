import { useRef, useState } from 'react'
import {
  interviewDataFor, interviewPhase, interviewProblems, interviewRetries, startRound,
} from '../app'
import { maxInterviewStatement, problemId, type InterviewProblem, type InterviewProblemId, type Subject } from '../contracts'
import type { InterviewEdit, InterviewRetryRef, InterviewSend } from './interviewActions'
import { AttemptLog } from './InterviewAttempts'
import { MockInterview } from './InterviewRound'
import { StoryBank } from './InterviewStories'
import { Modal } from './StudySetup'
import './interview.css'

export function InterviewPack({
  data, edit, send, close, retry,
}: {
  data: Subject
  edit: InterviewEdit
  send?: InterviewSend
  close: () => void
  retry?: InterviewRetryRef
}) {
  const stored = interviewDataFor(data)
  const [section, select] = useState<'mock' | 'story' | 'leetcode'>(retry?.source === 'leetcode' ? 'leetcode' : 'mock')
  const [roundId, pickRound] = useState<string>()
  const [notice, setNotice] = useState('')
  const [choice, chooseProblem] = useState<InterviewProblemId | 'next' | 'paste'>('next')
  const [pastedTitle, setPastedTitle] = useState('')
  const [statement, setStatement] = useState('')
  const first = useRef<HTMLButtonElement>(null)
  const round = stored.rounds.find(({ id }) => id === roundId)
  const requested = retry && interviewRetries(data).find((item) => item.entry === retry.entry && item.source === retry.source)
  const current = stored.rounds.findLast((item) => {
    const phase = interviewPhase(item, Date.now())
    return phase !== 'finished' && phase !== 'scoring'
  })
  function start(retryOf?: string) {
    let problem: InterviewProblem | undefined
    if (!retryOf) {
      if (choice === 'paste') {
        if (!statement.trim()) {
          setNotice('Paste a problem statement to start the round.')
          return
        }
        if (statement.length > maxInterviewStatement) {
          setNotice('Shorten the problem statement to 12,000 characters or fewer.')
          return
        }
        problem = { title: pastedTitle.trim() || 'Pasted problem', prompt: statement }
      } else if (choice !== 'next') {
        problem = choice
      }
    }
    const id = crypto.randomUUID()
    if (edit((live) => startRound(live, id, Date.now(), { problem, retryOf }))) {
      if (choice === 'paste' && !retryOf) {
        chooseProblem('next')
        setPastedTitle('')
        setStatement('')
      }
      pickRound(id)
      setNotice('')
    } else {
      setNotice('Couldn’t start another mock. Finish the current round or check whether the retry is still open.')
    }
  }
  return (
    <Modal title="Interview pack" initialFocus={first} className="interview-pack" close={close}>
      {!round && (
        <div className="interview-nav" role="group" aria-label="Interview practice">
          <button ref={section === 'mock' ? first : undefined} type="button" aria-pressed={section === 'mock'} onClick={() => select('mock')}>
            Mock interview
          </button>
          <button ref={section === 'story' ? first : undefined} type="button" aria-pressed={section === 'story'} onClick={() => select('story')}>
            Story Bank
          </button>
          <button ref={section === 'leetcode' ? first : undefined} type="button" aria-pressed={section === 'leetcode'} onClick={() => select('leetcode')}>
            LeetCode attempt log
          </button>
        </div>
      )}
      {round ? (
        <MockInterview key={round.id} round={round} edit={edit} send={send} back={() => {
          pickRound(undefined)
          requestAnimationFrame(() => first.current?.focus())
        }} />
      ) : section === 'mock' ? (
        <section className="interview-section">
          <h3>Mock interview</h3>
          <p>One 60-minute round with live coding and behavioral questions. Write and trace your code in a plain editor.</p>
          {requested?.source === 'mock' && (
            <div className="interview-retry">
              <strong>{requested.title}</strong>
              <p>{requested.next}</p>
              <button type="button" disabled={!!current} onClick={() => start(requested.entry)}>Start mock retry</button>
            </div>
          )}
          {current ? (
            <button className="primary" type="button" onClick={() => pickRound(current.id)}>Resume round</button>
          ) : (
            <form onSubmit={(event) => { event.preventDefault(); start() }}>
              <label className="interview-field">Coding problem
                <select value={choice} onChange={(event) => {
                  const selected = event.target.value
                  const builtIn = problemId.safeParse(selected)
                  chooseProblem(builtIn.success ? builtIn.data : selected === 'paste' ? 'paste' : 'next')
                  setNotice('')
                }}>
                  <option value="next">Next built-in problem</option>
                  {problemId.options.map((id) => <option value={id} key={id}>{interviewProblems[id].title}</option>)}
                  <option value="paste">Paste a problem</option>
                </select>
              </label>
              {choice === 'paste' && (
                <>
                  <label className="interview-field">Problem title (optional)
                    <input maxLength={120} value={pastedTitle} onChange={(event) => setPastedTitle(event.target.value)} />
                  </label>
                  <label className="interview-field">Problem statement
                    <textarea required rows={7} autoComplete="off" spellCheck={false} value={statement}
                      onChange={(event) => setStatement(event.target.value)} />
                  </label>
                  <p>The statement is saved with this round. The interviewer sees it when you send from Live coding or ask for a score.</p>
                </>
              )}
              <button className="primary" type="submit">Start round</button>
            </form>
          )}
          {notice && <p role="status">{notice}</p>}
          {!!stored.rounds.length && (
            <ul className="interview-list" aria-label="Saved rounds">
              {stored.rounds.map((item, index) => (
                <li key={item.id}>
                  <button type="button" onClick={() => pickRound(item.id)}>Open round {index + 1}</button>
                  <span>{item.scored ? 'Scored' : item.abandoned ? 'Ended early' :
                    interviewPhase(item, Date.now()) === 'finished' ? 'Ready to score' : 'Unscored'}</span>
                </li>
              )).reverse()}
            </ul>
          )}
        </section>
      ) : section === 'story' ? (
        <StoryBank data={stored} edit={edit} send={send} />
      ) : (
        <AttemptLog key={retry?.entry ?? 'log'} data={stored} edit={edit}
          retry={requested?.source === 'leetcode' ? requested.attempt : undefined} />
      )}
    </Modal>
  )
}
