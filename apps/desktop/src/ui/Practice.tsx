import { createContext, useContext, useState, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Send, Square } from 'lucide-react'
import type { TeacherReply } from '../contracts'
import type { Checkpoint } from '../app'
import { MathText } from './MathText'
import { Modal } from './StudySetup'

type Mode = 'Guided' | 'Independent' | 'Explore'
type Connection = {
  scope: string
  materials: string
  busy: boolean
  blocked?: string
  send: (request: Checkpoint) => Promise<TeacherReply | undefined>
  stop: () => void
}
type Practice = Connection & {
  mode: Mode
  choose: (mode: Mode) => void
  allowed: boolean
  allow: () => void
}
const Session = createContext<Practice | null>(null)
export const PrivateCopy = createContext(false)

export function PracticeSession({ children, ...connection }: Connection & { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('Guided')
  const [approved, approve] = useState<string>()
  return (
    <Session
      value={{
        ...connection,
        mode,
        choose: (value) => {
          setMode(value)
          approve(undefined)
        },
        allowed: approved === connection.scope,
        allow: () => approve(connection.scope),
      }}
    >
      {children}
    </Session>
  )
}

export function PracticeMode() {
  const session = useContext(Session)
  if (!session) return null
  return (
    <select
      className="practice-mode"
      aria-label="Practice mode"
      value={session.mode}
      disabled={session.busy}
      onChange={(e) => session.choose(e.target.value as Mode)}
    >
      <option>Guided</option>
      <option>Independent</option>
      <option>Explore</option>
    </select>
  )
}

export function useCheckpoint(request: Checkpoint, revision: object, hasInput: boolean, ready: boolean) {
  const session = useContext(Session)
  const excluded = useContext(PrivateCopy)
  const [confirmation, confirm] = useState<{ revision: object; scope: string }>()
  const sequence = useRef(0)
  const [result, show] = useState<{
    revision: object
    message: string
    pending?: boolean
    advance?: boolean
    mode: Mode
  }>()
  const mode = session?.mode ?? 'Independent'
  const guided = mode === 'Guided' && !!session
  const feedback = result?.revision === revision && result.mode === mode ? result : undefined
  const blocked = excluded
    ? 'This activity uses material outside the current sharing selection.'
    : session?.blocked
  const unavailable = guided && (!!blocked || session.busy)
  async function submit(approved = false) {
    if (!ready || unavailable || mode === 'Explore') return
    if (!guided) {
      show({
        revision,
        mode,
        advance: request.local?.matches,
        message:
          request.local?.message ?? 'Review your reasoning, then reveal to compare. Your answer stays local.',
      })
      return
    }
    if (!approved && !session.allowed) {
      confirm({ revision, scope: session.scope })
      return
    }
    const id = ++sequence.current
    confirm(undefined)
    show({
      revision,
      mode,
      pending: true,
      message: (request.local ? request.local.message + ' ' : '') + 'Checking with your teacher…',
    })
    const reply = await session.send(request)
    if (sequence.current !== id) return
    show({
      revision,
      mode,
      advance: !!reply && reply.move !== 'retry' && (request.local?.matches ?? reply.move === 'continue'),
      message:
        reply?.text ??
        (request.local ? request.local.message + ' ' : '') +
          'Check interrupted. Your work is here. Submit again when ready.',
    })
  }
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (
      e.key !== 'Enter' ||
      e.shiftKey ||
      e.nativeEvent.isComposing ||
      e.nativeEvent.keyCode === 229 ||
      mode === 'Explore'
    )
      return
    e.preventDefault()
    if (hasInput && !e.repeat) void submit()
  }
  const controls =
    mode === 'Explore' || (!hasInput && !guided) ? null : (
      <>
        <div className="step-actions">
          <button className="primary" disabled={!ready || unavailable} onClick={() => void submit()}>
            {guided && <Send aria-hidden="true" />}
            {guided ? (hasInput ? 'Send step' : 'Discuss this view') : 'Check locally'}
          </button>
          <small>
            {guided && blocked
              ? blocked
              : guided && session.busy && !feedback?.pending
                ? 'Wait for the current reply to finish.'
                : (guided ? (session.allowed ? 'Sends to Google' : 'Review sharing first') : 'Stays local') +
                  (hasInput ? ' · Enter to submit' : '')}
          </small>
        </div>
        {feedback && (
          <div className="step-feedback" role="status" aria-label="Step feedback">
            <MathText>
              {feedback.pending && !session?.busy
                ? 'Check stopped. Submit again when ready.'
                : feedback.message}
            </MathText>
            {feedback.pending && session?.busy && (
              <button
                onClick={() => {
                  sequence.current++
                  show(undefined)
                  session.stop()
                }}
              >
                <Square /> Stop check
              </button>
            )}
          </div>
        )}
        {confirmation?.revision === revision && session && confirmation.scope === session.scope && (
          <Modal title="Start guided practice?" close={() => confirm(undefined)}>
            <p>
              Enter or Send step sends this answer and its visible activity to Google for feedback.
              Shift+Enter adds a line. Discuss this view sends the current settings. Typing and dragging stay
              local.
            </p>
            <p className="review-question">{request.check}</p>
            <small>
              {session.materials} Each submission uses one teacher turn and may use your quota. Google may
              retain and review it. Submissions appear in Learn. Your chat draft stays private.
            </small>
            <details>
              <summary>Review this activity</summary>
              <pre>{JSON.stringify(JSON.parse(request.focus), null, 2)}</pre>
            </details>
            <p>
              This applies to this subject while it’s open. Switch to Independent for local checks or Explore
              to work quietly.
            </p>
            <div className="study-line">
              <button onClick={() => confirm(undefined)}>Cancel</button>
              <button
                onClick={() => {
                  confirm(undefined)
                  session.choose('Independent')
                }}
              >
                Stay independent
              </button>
              <button
                disabled={!!unavailable}
                className="primary"
                onClick={() => {
                  session.allow()
                  void submit(true)
                }}
              >
                {hasInput ? 'Send this step' : 'Send this view'}
              </button>
            </div>
          </Modal>
        )}
      </>
    )
  return { onKeyDown, controls, mode, advance: feedback?.advance }
}
