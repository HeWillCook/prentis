import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CheckCircle2, Download, ExternalLink, X } from 'lucide-react'
import {
  modelNames,
  teacherModels,
  type ClassContract,
  type TeacherModel,
  type Connection,
  type Install,
  type StudioPort,
} from '../contracts'
import { contractForTeacher, contractSummary } from '../app'

export function Modal({
  title,
  close,
  className,
  children,
  initialFocus,
  onCancel,
}: {
  title: string
  close: () => void
  className?: string
  children: ReactNode
  /** The control that should hold focus once the dialog is open, such as its first field. */
  initialFocus?: RefObject<HTMLElement | null>
  /** Escape or the dialog's own cancel. It defaults to closing. */
  onCancel?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current!
    const before = document.activeElement
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    const target = initialFocus?.current ?? element.querySelector<HTMLInputElement>('input[required]')
    target?.focus()
    return () => {
      element.close?.()
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [])
  const cancel = onCancel ?? close
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      onKeyDown={(e) => {
        // A web view may not turn Escape into a cancel event. Handle it inside the dialog, so a
        // key pressed anywhere else never closes the panel, and let a field handle it first.
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          cancel()
        }
      }}
      className={className ? 'study-modal ' + className : 'study-modal'}
    >
      <div className="study-line">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={cancel}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function Setup({
  port,
  install,
  choose,
  model,
  changeModel,
  connected,
  offline,
  close,
  openProfile,
  contract,
}: {
  openProfile?: () => void
  port: StudioPort
  install: Install
  choose: (i: Install) => void
  model: TeacherModel
  changeModel: (v: TeacherModel) => void
  connected: () => void
  offline: () => void
  close: () => void
  contract?: ClassContract
}) {
  const [state, setState] = useState<Connection>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(false)
  const [agree, setAgree] = useState(false)
  // The disclosure must describe the copy a turn actually carries, not the stored one.
  const dispatched = contract ? contractForTeacher(contract) : undefined
  const summary = contractSummary(dispatched?.sent)
  const leftOut = !!dispatched?.omitted.length
  async function run(action: 'check' | 'install' | 'login' | 'terms') {
    setError(false)
    setBusy(
      {
        check: 'Checking Google sign-in and quota…',
        install: 'Downloading and verifying Google’s CLI…',
        login: 'Finish signing in with Google in your browser…',
        terms: 'Opening terms…',
      }[action],
    )
    try {
      const result = await port.setup(install, action)
      if (action !== 'terms') setState(result)
      if (result === 'ready') connected()
    } catch {
      setError(true)
      setState(undefined)
    } finally {
      setBusy('')
    }
  }
  function leave() {
    if (busy) void port.cancel()
    close()
  }
  return (
    <Modal title="Your teacher" close={leave}>
      <p>
        Use your personal Google plan with Antigravity. Google handles sign-in. The CLI runs in the background
        when you send a question and remembers earlier messages in the same subject session.
      </p>
      <label>
        Model
        <select disabled={!!busy} value={model} onChange={(e) => changeModel(e.target.value as TeacherModel)}>
          {teacherModels.map((id) => (
            <option value={id} key={id}>
              {modelNames[id]}
            </option>
          ))}
        </select>
      </label>
      <details open={install === 'managed' || state === 'missing' || state === 'incompatible'}>
        <summary>Install or change Antigravity CLI</summary>
        <label>
          Antigravity CLI
          <select
            value={install}
            disabled={!!busy}
            onChange={(e) => {
              choose(e.target.value as Install)
              setState(undefined)
              setError(false)
            }}
          >
            <option value="local">Use my installation · ~/.local/bin/agy</option>
            <option value="managed">Install and manage in Prentis</option>
          </select>
        </label>
        {install === 'managed' && state !== 'ready' && state !== 'signedOut' && (
          <>
            <p>
              Prentis downloads version 1.5.30 from Google and verifies its checksum and signing identity. It
              stays in Prentis’s local data folder.
            </p>
            <button onClick={() => run('terms')} disabled={!!busy}>
              Read Google’s terms <ExternalLink />
            </button>
            <label>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I agree to
              Google’s Antigravity terms
            </label>
            <button className="outline" disabled={!!busy || !agree} onClick={() => run('install')}>
              <Download /> Install Antigravity CLI
            </button>
          </>
        )}
      </details>
      <div role="status">
        {busy ||
          (state === 'ready' ? (
            <strong>
              <CheckCircle2 /> Connected · Gemini quota available
            </strong>
          ) : state === 'signedOut' ? (
            'Sign in with a personal Google account to continue.'
          ) : state === 'missing' || state === 'incompatible' ? (
            'A signed CLI version 1.5.30 is required. Choose the Prentis installation above.'
          ) : state === 'quota' ? (
            'No verified Gemini quota. Check your plan or wait for a reset.'
          ) : (
            'Check your connection without sharing any course material.'
          ))}
      </div>
      {error && (
        <p role="alert">
          Couldn’t complete setup. Check your connection and try again. Local activities remain available.
        </p>
      )}
      {openProfile && (
        <button className="suggestion" onClick={openProfile}>
          Your profile
        </button>
      )}
      <small>
        Each message includes your question, the work on screen, access to this subject’s files, a short summary of your learning record and your profile notes
        {summary ? `, and your class contract: ${summary}${leftOut ? ' (some of it was left out to fit)' : ''}` : ''}. Google may store and review interactions. Keep
        confidential material out of the subject. AI credit fallback is off.
      </small>
      <div className="study-line">
        {state !== 'ready' && (
          <button
            onClick={() => {
              if (!busy) offline()
              leave()
            }}
          >
            {busy ? 'Cancel' : 'Keep studying offline'}
          </button>
        )}
        {state === 'ready' ? (
          <button className="primary" onClick={leave}>
            Continue
          </button>
        ) : state === 'signedOut' ? (
          <button className="primary" disabled={!!busy} onClick={() => run('login')}>
            Sign in with Google
          </button>
        ) : (
          <button className="primary" disabled={!!busy} onClick={() => run('check')}>
            Check connection
          </button>
        )}
      </div>
    </Modal>
  )
}
