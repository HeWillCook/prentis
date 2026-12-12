import { useEffect, useReducer, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowUp, BookOpen, HardDrive, Files, GraduationCap, Plus, ChevronRight, CircleHelp, GripVertical, Lightbulb,
  MessageCircle, PanelLeft, PanelsTopLeft, Sparkles, Square, Waypoints, Route, ListTree,
} from 'lucide-react'
import { ArtifactComposer } from './Artifacts'
import { requestedKind, courseOverview, createLesson, defaultDetails, preview, reduceLesson, runTurn, snapshotLesson, type Practice } from '../app'
import type { Artifact, Checkpoint, Draft, TeacherPort } from '../contracts'
import { useJournal } from './useJournal'
import { Workbench } from './Workbench'
import { newArtifact } from './Replay'
import { calendar, Progress, ProgressLink } from './Progress'
import type { CoursePage, Creation } from './courseNavigation'

export function Thread({ teacher, practice }: { teacher: TeacherPort; practice?: Practice }) {
  const [state, dispatch] = useReducer(reduceLesson, practice?.initial.lesson, initial => initial ?? createLesson())
  const [coursePage, setCoursePage] = useState<CoursePage>({ from: 'progress' })
  const [creation, setCreation] = useState<Creation>()
  const [notice, setNotice] = useState('')
  const [collapsed, setCollapsed] = useState(!!practice)
  const [split, setSplit] = useState(38)
  const [details, setDetails] = useState<Omit<Draft, 'lesson'>>(() => practice?.initial ?? defaultDetails())
  function edit(change: Partial<Omit<Draft, 'lesson'>>) {
    setDetails(previous => ({ ...previous, ...change }))
  }
  const { drafts } = details
  function saveArtifact(item: Artifact, pdf?: string) {
    if (pdf) {
      if (!practice?.store.stagePdf) throw Error('PDF storage unavailable')
      practice.store.stagePdf(item.id, pdf)
    }
    const simulation = 'order' in item
    if (simulation && item.activityId === 'first-trace') dispatch({ type: 'exposed' })
    edit({ artifacts: [...(details.artifacts ?? []), item],
      ...(simulation && item.activityId === 'photo-export' ? { challenge: { ...details.challenge, explored: true } } : {}) })
    if (creation) {
      setCreation(undefined)
      setNotice('Added to Artifacts')
    }
  }
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 3200)
    return () => window.clearTimeout(timeout)
  }, [notice])
  const setDrafts = (drafts: Draft['drafts']) => setDetails(previous => ({ ...previous, drafts }))
  const { status, flush, closeFailed } = useJournal(practice, state, details)
  const [review, setReview] = useState<Checkpoint>()
  const panes = useRef<HTMLDivElement>(null)
  const history = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLInputElement>(null)
  const hint = useRef<HTMLButtonElement>(null)
  const solution = useRef<HTMLButtonElement>(null)
  const answer = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef<Checkpoint['kind'] | undefined>(undefined)
  const { threadId, pending, messages } = state
  const guided = threadId === 'wake'
  const turn = pending?.turn
  const draft = drafts[threadId]
  const currentReview = review?.revision === state.revision && !pending ? review : undefined
  const resize = (percent: number) => setSplit(Math.max(30, Math.min(55, Math.round(percent))))

  useEffect(() => {
    const kind = restoreFocus.current
    if (kind && !review) {
      const target = { hint, solution, answer }[kind]
      target.current?.focus()
      restoreFocus.current = undefined
    }
  }, [review])

  useEffect(() => {
    if (!turn) return
    const controller = new AbortController()
    async function stream(request: NonNullable<typeof turn>) {
      if (practice && !await flush()) {
        if (!controller.signal.aborted) dispatch({ type: 'cancel' })
        return
      }
      if (controller.signal.aborted) return
      for await (const event of runTurn(teacher, request, controller.signal)) {
        dispatch({ type: 'event', turn: request, event })
      }
    }
    void stream(turn)
    return () => controller.abort()
  }, [teacher, turn, practice, flush])

  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight
  }, [threadId, messages, pending?.text, state.error, details.view])

  function ask(text: string) {
    if (!text.trim() || pending) return
    setReview(undefined)
    const kind = practice && requestedKind(text)
    if (kind) setCreation({ activity: 'first-trace', kind })
    else dispatch({ type: 'ask', text })
    composer.current?.focus()
  }

  function confirm() {
    if (!currentReview) return
    dispatch({ type: 'send', checkpoint: currentReview, at: Date.now() })
    setReview(undefined)
    composer.current?.focus()
  }

  const active = details.view === 'progress' ? coursePage.topic ? 'index' : coursePage.from : 'learn'
  type Destination = 'learn' | 'wake' | 'questions' | 'progress' | 'index' | 'export' | 'artifacts'
  async function switchThread(destination: Destination, page?: CoursePage) {
    if (practice && !await flush()) return
    setReview(undefined)
    setNotice('')
    if (destination === 'progress' || destination === 'index' || destination === 'artifacts') {
      setCoursePage(page ?? { from: destination })
      if (details.view !== 'progress') edit({ view: 'progress', activeLesson: details.view === 'export' ? 'export' : 'wake' })
      return
    }
    const id = destination === 'learn'
      ? details.view === 'export' ? 'export' : details.activeLesson
        ?? courseOverview({ ...details, lesson: snapshotLesson(state) }, Date.now(), calendar).next.exercise.route
      : destination
    if (id === 'export') {
      edit({ view: 'export', activeLesson: 'export' })
      return
    }
    edit({ view: 'lesson', activeLesson: 'wake' })
    if (destination !== 'learn') dispatch({ type: 'switch', threadId: id })
  }

  const current = practice ? active : threadId
  const navigation = practice ? [
    ['progress', 'Progress', Route], ['learn', 'Learn', GraduationCap],
    ['index', 'Topics', ListTree], ['artifacts', 'Artifacts', Files],
  ] as const : [['wake', 'Missed wake-ups', Waypoints], ['questions', 'Questions', MessageCircle]] as const
  return <div className={`workspace ${collapsed ? 'collapsed' : ''}`}>
    {practice && (status === 'Not saved' || closeFailed) && <div className="save-error" role="alert">
      {status === 'Not saved' ? 'Changes not saved. Keep this window open and check disk space or other Manywise windows.' : 'Check save status before quitting.'}
      <button className="outline" onClick={() => void flush()}>Retry save</button>
      {closeFailed && status === 'Not saved' && <button onClick={() => void practice.store.finishClose()}>
        Quit without saving
      </button>}
    </div>}
    <nav aria-label="Subjects and threads">
      <div className="nav-title">
        <button className="icon" aria-label={collapsed ? 'Show subjects' : 'Hide subjects'} aria-expanded={!collapsed} title={collapsed ? 'Show subjects' : 'Hide subjects'}
          onClick={() => setCollapsed(!collapsed)}><PanelLeft /></button>
        <span>Subjects</span>
      </div>
      <div className="subject"><BookOpen /><span>Operating Systems</span></div>
      {navigation.map(([id, name, Icon]) => {
        return <button key={id} className={id === current ? 'thread-link key' : 'thread-link'} data-section={id} aria-current={id === current ? 'page' : undefined}
          title={name} aria-label={name} onClick={() => void switchThread(id)}>
          <Icon /><span>{name}</span>
        </button>
      })}
      {practice && collapsed && <span className="save-indicator" title={status} aria-label={status} role="img"><HardDrive /></span>}
      <div className="nav-note"><small>{practice ? status : 'Offline example'}</small>
        {practice ? 'On this Mac only' : 'Work clears when you close Manywise.'}</div>
    </nav>
    {creation && <ArtifactComposer request={creation} close={() => setCreation(undefined)} save={saveArtifact} />}
    {notice && <div role="status" className="artifact-notice">{notice}</div>}
    {details.view !== 'lesson' ? <Progress library={{ store: practice?.store, save: saveArtifact, create: setCreation }} draft={{ ...details, lesson: snapshotLesson(state) }} edit={edit} go={switchThread} page={coursePage} />
      : <main className={`panes ${guided ? '' : 'chat-only'}`} ref={panes} style={{ '--split': `${split}%` } as CSSProperties}>
      <section className="conversation" aria-label="Teacher">
        <div className="pane-head"><h1>{guided ? 'Missed wake-ups' : 'Questions'}</h1>
          {practice && <button className="icon" title={guided ? 'Questions' : 'Return to timeline'}
            aria-label={guided ? 'Questions' : 'Return to timeline'} onClick={() => void switchThread(guided ? 'questions' : 'wake')}>
            {guided ? <MessageCircle /> : <Waypoints />}</button>}
        </div>
        <div className="history" ref={history}>
          <div className="teacher-name"><span><Sparkles /></span>Teacher</div>
          {guided ? <>
            <p><strong>One item. One signal.</strong> The worker checked an empty queue. Now the notifier has added an item.</p>
            <p>Only workers already on the wait list get the signal. Missed signals aren’t saved.</p>
            <p className="prompt">Pick a wake-up step or <strong>Stays asleep</strong>, then explain why.</p>
            {!messages.wake.length && <button className="suggestion" onClick={() => ask('What is a wait list?')}>
              <CircleHelp />What is a wait list?<ChevronRight />
            </button>}
          </> : <p>Ask about the queue, the wait list, or how a signal works. Your timeline is right where you left it.</p>}
          <div role="log" aria-label="Conversation" aria-relevant="additions">
          {messages[threadId].map(({ author, text, assessment, correct }, index) => <div className={author} key={`${threadId}-${index}`}>
            {author === 'teacher' && <div className="teacher-name"><span><Sparkles /></span>Teacher</div>}
            {assessment ? <>
              <p><strong>{correct ? 'Correct prediction' : 'Prediction did not match'}</strong> · Checked by the simulation</p>
              {details.corrections[assessment.attemptId] ? <p>Interpretation set aside. Check this reasoning again.</p> :
                <><p>{assessment.rationale}</p><p className="prompt">{assessment.nextPrompt}</p></>}
              {practice && assessment.attemptId === state.submissions.at(-1)?.checkpoint.attemptId &&
                <ProgressLink draft={{ ...details, lesson: snapshotLesson(state) }} go={switchThread} />}
            </> : <p>{text}</p>}
          </div>)}
          </div>
          {pending && <p aria-hidden="true" className="streaming">{pending.turn.checkpoint ? 'Thinking…' : pending.text || 'Thinking…'}</p>}
          {state.error && <div role="alert">{state.error} <button className="outline" onClick={() => {
            setReview(undefined); dispatch({ type: 'retry' }); composer.current?.focus()
          }}>Retry</button></div>}
        </div>
        <div className="composer">
          <div className="help">
            {practice && <button onClick={() => setCreation({ activity: 'first-trace' })}><Plus />Create artifact</button>}
            {guided && !state.saved && <>
            <button ref={hint} disabled={!!pending} onClick={() => setReview(preview(state, 'hint'))}><Lightbulb />Hint</button>
            <button ref={solution} disabled={!!pending} onClick={() => setReview(preview(state, 'solution'))}><PanelsTopLeft />Show answer</button>
            </>}
          </div>
          <form onSubmit={event => {
            event.preventDefault()
            if (!pending && draft.trim()) { ask(draft); setDrafts({ ...drafts, [threadId]: '' }) }
          }}>
            <input aria-label="Ask a question" ref={composer} placeholder="Ask a question…" value={draft} maxLength={1000}
              onChange={event => setDrafts({ ...drafts, [threadId]: event.target.value })} />
            {pending ? <button key="stop" className="primary icon" type="button" aria-label="Stop" onClick={() => {
              dispatch({ type: 'cancel' }); composer.current?.focus()
            }}><Square /></button> : <button key="send" type="submit" className="primary icon" disabled={!draft.trim()} aria-label="Send question"><ArrowUp /></button>}
          </form>
          <small>Questions share only your message, never your draft.</small>
        </div>
      </section>
      {guided && <>
        <div role="separator" aria-label="Resize workbench" aria-valuemin={30} aria-valuemax={55} aria-valuenow={split}
          aria-orientation="vertical" tabIndex={0} className="divider"
          onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={event => {
            const rect = panes.current?.getBoundingClientRect()
            if (rect && event.currentTarget.hasPointerCapture(event.pointerId)) resize(100 * (event.clientX - rect.left) / rect.width)
          }} onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            resize(split + (event.key === 'ArrowLeft' ? -2 : 2))
          }}><GripVertical /></div>
        <Workbench state={state} dispatch={dispatch} review={currentReview} answerRef={answer} onReview={() => setReview(preview(state))}
          saveTimeline={practice ? () => saveArtifact(newArtifact('first-trace', state.trace)) : undefined}
          text={details.textView ?? false} setText={textView => edit({ textView })}
          onConfirm={confirm} onDismiss={() => { restoreFocus.current = currentReview?.kind; setReview(undefined) }} />
      </>}
    </main>}
  </div>
}
