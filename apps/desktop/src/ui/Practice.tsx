import { createContext, useContext, useEffect, useState, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Loader2, Send, Square } from 'lucide-react'
import type { TeacherReply } from '../contracts'
import type { Checkpoint } from '../app'
import { MathText } from './MathText'

type Mode = 'Guided' | 'Independent' | 'Explore'
type Connection = {
  scope: string
  provider: string
  materials: string
  busy: boolean
  blocked?: string
  send: (request: Checkpoint) => Promise<TeacherReply | undefined>
  recordLocal?: (request: Checkpoint, guided: boolean) => void
  stop: () => void
}
type Practice = Connection & {
  mode: Mode
  choose: (mode: Mode) => void
}
const Session = createContext<Practice | null>(null)
export const PrivateCopy = createContext(false)

export function PracticeSession({ children, ...connection }: Connection & { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('Guided')
  return (
    <Session
      value={{
        ...connection,
        mode,
        choose: (value) => setMode(value),
      }}
    >
      {children}
    </Session>
  )
}

export function PracticeMode({ onSitting }: { onSitting?: () => void } = {}) {
  const session = useContext(Session)
  if (!session) return null
  return (
    <select
      className="practice-mode"
      aria-label="Practice mode"
      value={session.mode}
      disabled={session.busy}
      onChange={(e) => {
        if (e.target.value === 'Sitting') {
          onSitting?.()
          return
        }
        session.choose(e.target.value as Mode)
      }}
    >
      <option>Guided</option>
      <option>Independent</option>
      <option>Explore</option>
      {onSitting && <option>Sitting</option>}
    </select>
  )
}

export function useCheckpoint(
  request: Checkpoint,
  revision: object,
  hasInput: boolean,
  ready: boolean,
  saved?: { message: string; advance?: boolean },
) {
  const session = useContext(Session)
  const excluded = useContext(PrivateCopy)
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
  const live = result?.revision === revision && result.mode === mode ? result : undefined
  const feedback =
    live ?? (guided && saved ? { revision, mode, message: saved.message, advance: saved.advance } : undefined)
  const message = feedback?.message
  const pending = feedback?.pending
  const feedbackBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (message) feedbackBox.current?.scrollIntoView?.({ block: 'nearest' })
  }, [message, pending])
  const blocked = excluded
    ? 'This activity uses material outside the current sharing selection.'
    : session?.blocked
  const unavailable = guided && (!!blocked || session.busy)
  async function submit() {
    if (!ready || unavailable || mode === 'Explore') return
    // Exact local match: confirm immediately without calling the teacher.
    if (!guided || request.local?.matches === true) {
      // A Guided miss is recorded when the teacher's check returns; everything else here.
      if (request.local) session?.recordLocal?.(request, guided)
      show({
        revision,
        mode,
        advance: request.local?.matches,
        message:
          request.local?.message ?? 'Review your reasoning, then reveal to compare. Your answer stays local.',
      })
      return
    }
    const id = ++sequence.current
    show({
      revision,
      mode,
      pending: true,
      advance: false,
      message: request.local ? request.local.message : '',
    })
    const reply = await session.send(request)
    if (sequence.current !== id) return
    show({
      revision,
      mode,
      advance: reply?.move === 'retry' ? false : reply?.move === 'continue',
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
          <button
            className={feedback?.advance ? 'outline' : 'primary'}
            title={hasInput ? 'Enter to submit' : undefined}
            disabled={!ready || unavailable}
            onClick={() => void submit()}
          >
            {feedback?.pending && session?.busy ? (
              <Loader2 className="spin" aria-hidden="true" />
            ) : (
              guided && <Send aria-hidden="true" />
            )}
            {guided ? (hasInput ? 'Send step' : 'Discuss this view') : 'Check locally'}
          </button>
          {feedback?.pending && session?.busy && (
            <button
              className="outline"
              onClick={() => {
                sequence.current++
                show(undefined)
                session.stop()
              }}
            >
              <Square aria-hidden="true" /> Stop check
            </button>
          )}
          {guided && (blocked || (session.busy && !feedback?.pending)) && (
            <small>{blocked ?? 'Wait for the current reply to finish.'}</small>
          )}
        </div>
        {feedback && (feedback.message || (feedback.pending && !session?.busy)) && (
          <div ref={feedbackBox} className="step-feedback" role="status" aria-label="Step feedback">
            <MathText>
              {feedback.pending && !session?.busy
                ? 'Check stopped. Submit again when ready.'
                : feedback.message}
            </MathText>
          </div>
        )}
      </>
    )
  return { onKeyDown, controls, mode, advance: feedback?.advance }
}
