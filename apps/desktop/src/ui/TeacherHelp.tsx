import type { LibraryActions } from './courseNavigation'
import { ReplyActions } from './ReplyActions'
import { QuestionComposer } from './QuestionComposer'
import { MessageCircle, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { requestedKind, studyExamples, studyReply } from '../app'
import type { ActivityId, Artifact, Draft } from '../contracts'

type Chat = NonNullable<Draft['exportChat']>

export function TeacherHelp({ activity, artifact, chat, update, create }: {
  activity: ActivityId
  artifact?: Artifact
  chat?: Chat
  update?(value: Chat): void
  create?: LibraryActions['create']
}) {
  const [open, setOpen] = useState(!!update)
  const [local, setLocal] = useState<Chat>({ draft: '', messages: [] })
  const { draft, messages } = chat ?? local
  const change = update ?? setLocal
  function send() {
    const text = draft.trim()
    if (!text) return
    const kind = requestedKind(text)
    if (kind && create) {
      create({ activity, kind })
      change({ messages, draft: '' })
      return
    }
    change({ draft: '', messages: [...messages,
      { author: 'learner', text }, { author: 'teacher', text: studyReply(activity, text, artifact) }] })
  }
  if (!open) return <button className="ask-local" onClick={() => setOpen(true)}><MessageCircle />Ask teacher</button>
  return <section className="local-chat" aria-label="Teacher">
    <div className="teacher-name">
      {!messages.length && <><span><Sparkles /></span>Teacher</>}
      {!update && <button className="icon" aria-label="Close teacher" onClick={() => setOpen(false)}><X /></button>}
    </div>
    <div className="local-log" role="log" ref={element => { if (element) element.scrollTop = element.scrollHeight }}>
      {!messages.length && <p>{update ? 'Which event could the panel miss? Try an order, or ask about subscriptions and flags.'
        : artifact && 'kind' in artifact && artifact.kind === 'pdf' ? 'I can discuss the topic. Paste a passage to ask about it.'
          : 'What would you like to understand about this ' + (artifact ? 'artifact?' : 'exercise?')}</p>}
      {messages.map(({ author, text }, index) => {
        const previous = messages[index - 1]
        return author === 'learner' ? <p key={index} className="learner">{text}</p> :
          <div className="teacher" key={index}>
            <div className="teacher-name"><span><Sparkles /></span>Teacher
              {create && <ReplyActions activity={activity} body={text} create={create}
                question={previous?.author === 'learner' ? previous.text : undefined} />}
            </div>
            <p>{text}</p>
          </div>
      })}
    </div>
    <QuestionComposer autoFocus={!update} label={update ? 'Ask a question' : 'Ask about this'}
      value={draft} onChange={value => change({ messages, draft: value })} onSend={send} />
  </section>
}

export function ManualReview({ activity, close }: { activity: ActivityId; close(): void }) {
  const cards = studyExamples[activity].cards
  const [position, setPosition] = useState(0)
  const [shown, setShown] = useState(false)
  const card = cards[position]!
  return <section className="manual-review">
    <div className="replay-head">
      <h2>Review · {position + 1} of {cards.length}</h2>
      <button className="icon" aria-label="End review" onClick={close}><X /></button>
    </div>
    <small>Practice only · Recall the answer before revealing it.</small>
    <h3 aria-live="polite">{card[0]}</h3>
    {shown ? <><p>{card[1]}</p><button className="primary" onClick={() => {
      if (position + 1 === cards.length) return close()
      setPosition(position + 1)
      setShown(false)
    }}>{position + 1 === cards.length ? 'Finish review' : 'Next question'}</button></>
      : <button className="outline" autoFocus onClick={() => setShown(true)}>Show explanation</button>}
    <TeacherHelp activity={activity} />
  </section>
}
