import { useRef, useState } from 'react'
import {
  interviewDataFor, interviewName, interviewRetries, oldRoundWork, removeInterview, startInterview,
} from '../app'
import { interviewSessionLimit, maxInterviewBrief, type InterviewData, type Subject } from '../contracts'
import type { InterviewEdit, InterviewRetryRef, InterviewSend } from './interviewActions'
import { AttemptLog } from './InterviewAttempts'
import { StoryBank } from './InterviewStories'
import { InterviewTalk } from './InterviewTalk'
import { Modal } from './StudySetup'
import './interview.css'

export function InterviewPack({
  data, edit, send, close, retry, brief: asked,
}: {
  data: Subject
  edit: InterviewEdit
  send?: InterviewSend
  close: () => void
  retry?: InterviewRetryRef
  /** What the learner typed after /interview. It fills the box; Start still sends it. */
  brief?: string
}) {
  const stored = interviewDataFor(data)
  const [section, select] = useState<'talk' | 'story' | 'leetcode'>(retry ? 'leetcode' : 'talk')
  const [openId, open] = useState<string>()
  const [brief, setBrief] = useState(asked ?? '')
  const first = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const session = stored.sessions?.find(({ id }) => id === openId)
  const requested = retry && interviewRetries(data).find((item) => item.entry === retry.entry)

  return (
    <Modal title="Interview" initialFocus={section === 'talk' ? box : first} close={close}
      className={'interview-pack' + (session ? ' interview-open' : '')}>
      {session ? (
        <InterviewTalk key={session.id} session={session} edit={edit} send={send} back={() => {
          open(undefined)
          requestAnimationFrame(() => box.current?.focus())
        }} />
      ) : (
        <>
          <div className="interview-nav" role="group" aria-label="Interview practice">
            {([['talk', 'Practice interview'], ['story', 'Story Bank'], ['leetcode', 'LeetCode attempt log']] as const).map(([id, label]) => (
              <button key={id} ref={section === id ? first : undefined} type="button" aria-pressed={section === id}
                onClick={() => select(id)}>{label}</button>
            ))}
          </div>
          {section === 'story' ? <StoryBank data={stored} edit={edit} send={send} />
            : section === 'leetcode' ? (
              <AttemptLog key={retry?.entry ?? 'log'} data={stored} edit={edit} retry={requested?.attempt} />
            ) : (
              <section className="interview-section">
                <form onSubmit={(event) => {
                  event.preventDefault()
                  const id = crypto.randomUUID()
                  if (edit((live) => startInterview(live, id, brief, Date.now()))) {
                    setBrief('')
                    open(id)
                  }
                }}>
                  <label className="interview-field">What are you practicing for, and how should it go?
                    <textarea ref={box} rows={5} maxLength={maxInterviewBrief} value={brief}
                      placeholder={'Backend internship. Skip behavioral, one medium coding question, and push back on me.\n\nYou can paste a job ad or a problem too. Leave it empty and the interviewer will ask.'}
                      onChange={(event) => setBrief(event.target.value)} />
                  </label>
                  <p>You can change anything once it’s going. The interviewer sees this, your conversation and your scratchpad, and nothing else from this subject.</p>
                  <button className="primary" type="submit" disabled={!send || (stored.sessions?.length ?? 0) >= interviewSessionLimit}>Start</button>
                  {!send && <p role="status">Connect a teacher to start an interview.</p>}
                  {(stored.sessions?.length ?? 0) >= interviewSessionLimit && <p role="status">Delete an old interview to start another.</p>}
                </form>
                <PastInterviews stored={stored} edit={edit} open={open} />
              </section>
            )}
        </>
      )}
    </Modal>
  )
}

function PastInterviews({ stored, edit, open }: { stored: InterviewData; edit: InterviewEdit; open: (id: string) => void }) {
  const [deleting, setDeleting] = useState<string>()
  const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const old = stored.rounds.map((round) => ({ round, work: oldRoundWork(round) })).filter(({ work }) => work.length)
  if (!stored.sessions?.length && !old.length) return null
  return (
    <>
      <h3>Your interviews</h3>
      <ul className="interview-list" aria-label="Your interviews">
        {stored.sessions?.map((session) => {
          const name = interviewName(session)
          return (
            <li key={session.id} className="interview-actions">
              <button type="button" onClick={() => open(session.id)}>{name}</button>
              <span>{[day(session.startedAt), session.ended ? 'Ended' : 'In progress', session.helped && 'With help'].filter(Boolean).join(' · ')}</span>
              {deleting === session.id ? (
                <>
                  <button type="button" onClick={() => edit((live) => removeInterview(live, session.id))}>Delete for good</button>
                  <button type="button" onClick={() => setDeleting(undefined)}>Keep</button>
                </>
              ) : (
                <button type="button" aria-label={'Delete ' + name} onClick={() => setDeleting(session.id)}>Delete</button>
              )}
            </li>
          )
        }).reverse()}
      </ul>
      {old.map(({ round, work }) => (
        <details key={round.id}>
          <summary>Older timed round · {day(round.startedAt)}</summary>
          {work.map(({ label, text }) => <div key={label}><strong>{label}</strong><pre>{text}</pre></div>)}
        </details>
      ))}
    </>
  )
}
