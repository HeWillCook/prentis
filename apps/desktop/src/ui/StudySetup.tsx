import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Download, ExternalLink, X } from 'lucide-react'
import { type TeacherModel, type Connection, type Install, type StudioPort, modelMaker } from '../contracts'
import { ModelPicker } from './ModelPicker'

export function Modal({
  title,
  close,
  className,
  children,
}: {
  title: string
  close: () => void
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current!
    const before = document.activeElement
    if (element.showModal) element.showModal()
    else element.setAttribute('open', '')
    element.querySelector<HTMLInputElement>('input[required]')?.focus()
    return () => {
      element.close?.()
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className={className ? 'study-modal ' + className : 'study-modal'}
    >
      <div className="study-line">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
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
}) {
  const [state, setState] = useState<Connection>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(false)
  const [agree, setAgree] = useState(false)
  const maker = modelMaker(model)
  async function run(action: 'check' | 'install' | 'login' | 'terms') {
    setError(false)
    setBusy(
      {
        check: 'Checking Google sign-in and ' + maker + ' quota…',
        install: 'Downloading and verifying Google’s CLI…',
        login: 'Finish signing in with Google in your browser…',
        terms: 'Opening terms…',
      }[action],
    )
    try {
      const result = await port.setup(install, action, model)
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
        when you send a question and remembers earlier messages in the same subject session. Claude runs
        through Antigravity too, on your plan’s separate Claude allowance.
      </p>
      <ModelPicker
        model={model}
        disabled={!!busy}
        change={(next) => {
          // Gemini and Claude draw on different quota, so a new choice needs a new check.
          if (modelMaker(next) !== maker) setState(undefined)
          setError(false)
          changeModel(next)
        }}
      />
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
              <CheckCircle2 /> Connected · {maker} quota available
            </strong>
          ) : state === 'signedOut' ? (
            'Sign in with a personal Google account to continue.'
          ) : state === 'missing' || state === 'incompatible' ? (
            'A signed CLI version 1.5.30 is required. Choose the Prentis installation above.'
          ) : state === 'quota' ? (
            `No ${maker} quota left. Check your plan, wait for a reset or choose another teacher.`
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
        Each message includes your question, the work on screen, access to this subject’s files, a short summary of your learning record and your profile notes. Google may store and review interactions.{' '}
        {maker === 'Claude' && 'With Claude, Anthropic’s commercial terms also apply. '}Keep confidential material
        out of the subject. AI credit fallback is off.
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
