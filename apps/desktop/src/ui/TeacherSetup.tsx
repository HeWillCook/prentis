import { useRef, useState, type KeyboardEvent } from 'react'
import { CheckCircle2, Download, ExternalLink } from 'lucide-react'
import {
  harnessInfo,
  harnessModels,
  harnesses,
  laneNames,
  laneNotes,
  modelInfo,
  modelNames,
  teacherLanes,
  type ClassContract,
  type Connection,
  type Harness,
  type StudioPort,
  type TeacherLane,
  type TeacherModel,
} from '../contracts'
import {
  contractForTeacher,
  contractSummary,
  harnessInstall,
  laneModels,
  recommendedModel,
  switchTo,
  type TeacherChoice,
} from '../app'
import { Modal } from './StudySetup'
import { HarnessMark } from './HarnessMark'
import './teacher-setup.css'

const ready: Record<Harness, string> = {
  antigravity: 'Connected · Gemini quota available',
  claude: 'Connected · signed in with your Claude plan',
  codex: 'Connected · signed in with ChatGPT',
}
const missing: Record<Harness, string> = {
  antigravity: 'A signed CLI version 1.5.30 is required. Choose the Prentis installation above.',
  claude: 'Install Claude Code 2.1.348 or later from Anthropic, then check again.',
  codex: 'Install the Codex CLI 0.177.3 or later from OpenAI, then check again.',
}

/**
 * Where the teacher runs and which model each feature uses (ADR 15). One choice of app, a
 * recommended model per feature, and a single disclosure to change any of them.
 */
export function Setup({
  port,
  install,
  choose,
  choice,
  changeChoice,
  connectedTeachers,
  markConnected,
  connected,
  offline,
  close,
  openProfile,
  contract,
}: {
  openProfile?: () => void
  port: StudioPort
  /** Antigravity's own install choice; Claude Code and Codex are the learner's installs. */
  install: 'local' | 'managed'
  choose: (i: 'local' | 'managed') => void
  choice: TeacherChoice
  changeChoice: (next: TeacherChoice) => void
  connectedTeachers: readonly Harness[]
  markConnected: (harness: Harness, ready: boolean) => void
  connected: () => void
  offline: () => void
  close: () => void
  contract?: ClassContract
}) {
  const [state, setState] = useState<Connection>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(false)
  const [agree, setAgree] = useState(false)
  const cards = useRef<(HTMLButtonElement | null)[]>([])
  const harness = choice.harness
  const info = harnessInfo[harness]
  const lanes = laneModels(choice)
  const changed = teacherLanes.filter((lane) => choice.models[lane] && choice.models[lane] !== recommendedModel(harness, lane))
  // The disclosure must describe the copy a turn actually carries, not the stored one.
  const dispatched = contract ? contractForTeacher(contract) : undefined
  const summary = contractSummary(dispatched?.sent)
  const leftOut = !!dispatched?.omitted.length
  async function run(action: 'check' | 'install' | 'login' | 'terms') {
    setError(false)
    setBusy(
      {
        check: `Checking ${info.name} sign-in…`,
        install: 'Downloading and verifying Google’s CLI…',
        login: `Finish signing in with ${info.maker} in your browser…`,
        terms: 'Opening terms…',
      }[action],
    )
    try {
      const result = await port.setup(harnessInstall(harness, install), action)
      if (action !== 'terms') {
        setState(result)
        markConnected(harness, result === 'ready')
      }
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
  function pick(next: Harness) {
    if (busy || next === harness) return
    changeChoice(switchTo(choice, next))
    setState(undefined)
    setError(false)
  }
  function arrows(e: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = harnesses[(harnesses.indexOf(harness) + step + harnesses.length) % harnesses.length]!
    pick(next)
    cards.current[harnesses.indexOf(next)]?.focus()
  }
  function setLane(lane: TeacherLane, model: string) {
    const models = { ...choice.models }
    if (model) models[lane] = model as TeacherModel
    else delete models[lane]
    changeChoice({ harness, models })
  }
  return (
    <Modal title="Your teacher" close={leave} className="teacher-setup">
      <p className="teacher-lede">
        Choose the AI app that teaches you. It runs on your own plan and sign-in, and each feature starts on the
        lightest model that can do it.
      </p>
      <div className="harness-picker" role="radiogroup" aria-label="Teacher app" onKeyDown={arrows}>
        {harnesses.map((id, index) => {
          const card = harnessInfo[id]
          const on = id === harness
          return (
            <button
              key={id}
              ref={(el) => {
                cards.current[index] = el
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              disabled={!!busy && !on}
              className={'harness-card' + (on ? ' is-on' : '')}
              onClick={() => pick(id)}
            >
              <HarnessMark harness={id} />
              <span className="harness-name">
                <strong>{card.name}</strong>
                <small>
                  {card.maker} · {card.plan}
                </small>
              </span>
              <span className="harness-state">{connectedTeachers.includes(id) ? 'Connected' : 'Not connected'}</span>
            </button>
          )
        })}
      </div>
      <section className="lane-plan" aria-labelledby="lane-plan-title">
        <h3 id="lane-plan-title">{changed.length ? 'Your models' : 'Recommended for your plan'}</h3>
        <ul>
          {teacherLanes.map((lane) => {
            const supported = info.lanes.includes(lane)
            const model = lanes[lane]
            const mine = supported && changed.includes(lane)
            return (
              <li key={lane} className={supported ? undefined : 'is-unavailable'}>
                <span className="lane-name">{laneNames[lane]}</span>
                <span className="lane-model">{supported ? modelNames[model] : 'Not available'}</span>
                <span className={'lane-tag' + (mine ? ' is-mine' : '')}>
                  {supported ? (mine ? 'Your choice' : 'Recommended') : '—'}
                </span>
                {!supported && <small className="lane-why">{info.unavailable?.[lane]}</small>}
              </li>
            )
          })}
        </ul>
        <details className="lane-change">
          <summary>Change models</summary>
          {teacherLanes
            .filter((lane) => info.lanes.includes(lane))
            .map((lane) => {
              const recommended = recommendedModel(harness, lane)!
              return (
                <label key={lane}>
                  {laneNames[lane]}
                  <select
                    aria-label={laneNames[lane]}
                    disabled={!!busy}
                    value={choice.models[lane] && choice.models[lane] !== recommended ? choice.models[lane] : ''}
                    onChange={(e) => setLane(lane, e.target.value)}
                  >
                    <option value="">Recommended · {modelNames[recommended]}</option>
                    {harnessModels(harness)
                      .filter((model) => model !== recommended)
                      .map((model) => (
                        <option value={model} key={model}>
                          {modelNames[model]} · {modelInfo[model].note}
                        </option>
                      ))}
                  </select>
                  <small>{laneNotes[lane]}</small>
                </label>
              )
            })}
          {changed.length > 0 && (
            <button type="button" className="suggestion" onClick={() => changeChoice({ harness, models: {} })}>
              Use the recommendations
            </button>
          )}
        </details>
      </section>
      {harness === 'antigravity' && (
        <details open={install === 'managed' || state === 'missing' || state === 'incompatible'}>
          <summary>Install or change Antigravity CLI</summary>
          <label>
            Antigravity CLI
            <select
              value={install}
              disabled={!!busy}
              onChange={(e) => {
                choose(e.target.value as 'local' | 'managed')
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
                Prentis downloads version 1.5.30 from Google and verifies its checksum and signing identity. It stays
                in Prentis’s local data folder.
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
      )}
      <div role="status">
        {busy ||
          (state === 'ready' ? (
            <strong>
              <CheckCircle2 /> {ready[harness]}
            </strong>
          ) : state === 'signedOut' ? (
            harness === 'antigravity'
              ? 'Sign in with a personal Google account to continue.'
              : `Sign in to ${info.name} with your own ${info.plan}. Prentis keeps its own sign-in, so your other ${info.name} settings, instructions and history stay out.`
          ) : state === 'missing' || state === 'incompatible' ? (
            missing[harness]
          ) : state === 'quota' ? (
            'No verified quota on your plan. Check your plan or wait for a reset.'
          ) : (
            'Check your connection without sharing any course material.'
          ))}
      </div>
      {harness !== 'antigravity' && (state === 'missing' || state === 'incompatible') && (
        <button className="suggestion" onClick={() => run('terms')} disabled={!!busy}>
          {info.maker}’s terms <ExternalLink />
        </button>
      )}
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
        Each message includes your question, the work on screen, access to this subject’s files, a short summary of your
        learning record and your profile notes
        {summary ? `, and your class contract: ${summary}${leftOut ? ' (some of it was left out to fit)' : ''}` : ''}.{' '}
        {info.retention} Keep confidential material out of the subject.
        {harness !== 'antigravity' && ' For your own study on this Mac; whether the provider allows more is unverified.'}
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
            Sign in with {harness === 'codex' ? 'ChatGPT' : info.maker}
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
