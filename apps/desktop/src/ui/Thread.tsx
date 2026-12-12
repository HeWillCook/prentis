import { useLayoutEffect, useEffect, useReducer, useRef, useState } from 'react'
import {
  PanelRight, BookOpen, HardDrive, Files, GraduationCap, Plus, CircleHelp, Lightbulb,
  MessageCircle, PanelLeft, PanelsTopLeft, Sparkles, Waypoints, Route, ListTree,
} from 'lucide-react'
import { ArtifactComposer } from './Artifacts'
import { ReplyActions } from './ReplyActions'
import { requestedKind, courseOverview, createLesson, defaultDetails, preview, reduceLesson, runTurn, snapshotLesson, type Practice } from '../app'
import type { Artifact, Checkpoint, Draft, TeacherPort } from '../contracts'
import { useJournal } from './useJournal'
import { formatQuestion, partForQuestion, partLabel, parts, type FigurePart } from './figureReferences'
import { DrawingSession } from './Illustration'
import { OpenDrawing, StudyPanes } from './StudyPanes'
import { useWorkbenchView } from './useWorkbenchView'
import { QuestionComposer } from './QuestionComposer'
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
  const following = useRef(true)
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
  const history = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const hint = useRef<HTMLButtonElement>(null)
  const solution = useRef<HTMLButtonElement>(null)
  const answer = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef<Checkpoint['kind'] | 'composer'>(undefined)
  const { threadId, pending, messages } = state
  const guided = threadId === 'wake'
  const turn = pending?.turn
  const draft = drafts[threadId]
  const currentReview = review?.revision === state.revision && !pending ? review : undefined
  const scope = threadId + ':first-trace:' + state.revision
  const [selection, select] = useState<{ scope: string; part: FigurePart; pinned: boolean }>()
  const selected = selection?.scope === scope ? selection.part : undefined
  const pin = selection?.pinned ? selected : undefined
  const [references, setReferences] = useState<{ scope: string; links: Record<number, FigurePart> }>()
  const view = useWorkbenchView({ inLesson: details.view === 'lesson', guided, reviewing: !!currentReview })
  const { panes, hidden, narrow, setDrawing, backToChat, showBench, showChat, changePane, reveal } = view

  function inspect(part: FigurePart) {
    reveal()
    select({ scope, part, pinned: false })
  }
  useLayoutEffect(() => {
    if (!selected) return
    if (pin) composer.current?.focus()
    else panes.current?.querySelector<HTMLButtonElement>('[data-part="' + selected + '"]')?.focus()
  }, [selection])

  function pick(part: FigurePart) {
    if (currentReview) return
    setDrawing(false)
    select({ scope, part, pinned: true })
  }

  useEffect(() => {
    const kind = restoreFocus.current
    if (kind && !review) {
      const target = { hint, solution, answer, composer }[kind]
      target.current?.focus()
      restoreFocus.current = undefined
    }
  }, [review])

  useEffect(() => {
    if (!turn) return
    const controller = new AbortController()
    const part = guided && !turn.checkpoint && partForQuestion(turn.text)
    const replyIndex = messages.wake.length
    async function stream(request: NonNullable<typeof turn>) {
      if (practice && !await flush()) {
        if (!controller.signal.aborted) dispatch({ type: 'cancel' })
        return
      }
      if (controller.signal.aborted) return
      for await (const event of runTurn(teacher, request, controller.signal)) {
        if (controller.signal.aborted) return
        if (part && event.type === 'done') {
          setReferences(previous => ({ scope, links: {
            ...(previous?.scope === scope ? previous.links : {}), [replyIndex]: part,
          } }))
        }
        dispatch({ type: 'event', turn: request, event })
      }
    }
    void stream(turn)
    return () => controller.abort()
  }, [teacher, turn, practice, flush, scope, guided, messages.wake.length])

  useEffect(() => {
    following.current = true
  }, [threadId, details.view])

  useEffect(() => {
    if (following.current && history.current) {
      history.current.scrollTop = messages[threadId].length ? history.current.scrollHeight : 0
    }
  }, [threadId, messages, pending?.text, state.error, details.view])

  function ask(text: string, pinned = false) {
    if (!text.trim() || text.trim().length > 1000 || pending) return false
    setReview(undefined)
    const kind = practice && !pinned && requestedKind(text)
    if (kind) setCreation({ activity: 'first-trace', kind })
    else {
      following.current = true
      dispatch({ type: 'ask', text })
      composer.current?.focus()
    }
    return true
  }

  function confirm() {
    if (!currentReview) return
    dispatch({ type: 'send', checkpoint: currentReview, at: Date.now() })
    setReview(undefined)
    setDrawing(false)
    following.current = true
    restoreFocus.current = 'composer'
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
      select(undefined)
      setReferences(undefined)
      edit({ view: 'export', activeLesson: 'export' })
      return
    }
    edit({ view: 'lesson', activeLesson: 'wake' })
    if (destination !== 'learn') {
      setDrawing(false)
      dispatch({ type: 'switch', threadId: id })
    }
  }

  const current = practice ? active : threadId
  const navigation = practice ? [
    ['progress', 'Progress', Route], ['learn', 'Learn', GraduationCap],
    ['index', 'Topics', ListTree], ['artifacts', 'Artifacts', Files],
  ] as const : [['wake', 'Missed wake-ups', Waypoints], ['questions', 'Questions', MessageCircle]] as const
  return <DrawingSession><div className={`workspace ${collapsed ? 'collapsed' : ''}`}>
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
      {practice && collapsed && <span className="save-indicator" title={status} aria-label={status} role="img"><HardDrive /><span>{status}</span></span>}
      <div className="nav-note"><small>{practice ? status : 'Offline example'}</small>
        <span>{practice ? 'On this Mac only' : 'Work clears when you close Manywise.'}</span></div>
    </nav>
    {creation && <ArtifactComposer request={creation} close={() => setCreation(undefined)} save={saveArtifact} />}
    {notice && <div role="status" className="artifact-notice">{notice}</div>}
    {details.view !== 'lesson' ? <Progress library={{ store: practice?.store, save: saveArtifact, create: setCreation }}
      draft={{ ...details, lesson: snapshotLesson(state) }} edit={edit} go={switchThread} page={coursePage} />
    : <StudyPanes view={view} chat={
      <section className="conversation" hidden={!showChat} aria-label="Teacher">
        <div className="pane-head"><h1>{guided ? 'Missed wake-ups' : 'Questions'}</h1>
          {practice && <button className="icon" title={guided ? 'Questions' : 'Return to timeline'}
            aria-label={guided ? 'Questions' : 'Return to timeline'} onClick={() => void switchThread(guided ? 'questions' : 'wake')}>
            {guided ? <MessageCircle /> : <Waypoints />}</button>}
          {guided && !narrow && <button className="icon" disabled={!!currentReview}
            aria-label={hidden ? 'Show workbench' : 'Hide workbench'} title={hidden ? 'Show workbench' : 'Hide workbench'}
            onClick={() => changePane(hidden)}><PanelRight /></button>}
        </div>
        <div className="history" tabIndex={0} ref={history} onScroll={({ currentTarget: log }) => {
          following.current = log.scrollHeight - log.scrollTop - log.clientHeight < 32
        }}>
          <div className="teacher-name"><span><Sparkles /></span>Teacher</div>
          {guided ? <>
            <p><strong>One item. One signal.</strong> The worker checked an empty queue. Now the notifier has added an item.</p>
            <p>Only workers already on the wait list get the signal. Missed signals aren’t saved.</p>
            <p className="prompt">Pick a wake-up step or <strong>Stays asleep</strong>, then explain why.</p>
          </> : <p>Ask about the queue, the wait list, or how a signal works. Your timeline is right where you left it.</p>}
          <div role="log" aria-label="Conversation" aria-relevant="additions">
            {messages[threadId].map(({ author, text, assessment, correct }, index) => {
              const previous = messages[threadId][index - 1]
              const question = previous?.author === 'learner' ? previous.text : undefined
              const part = references?.scope === scope && references.links[index]
              return <div className={author} key={`${threadId}-${index}`}>
                {author === 'teacher' && <div className="teacher-name"><span><Sparkles /></span>Teacher
                  {practice && !assessment && text.trim() && <ReplyActions activity="first-trace"
                    question={question} body={text} create={setCreation} />}
                </div>}
                {assessment ? <>
                  <p><strong>{correct ? 'Correct prediction' : 'Prediction did not match'}</strong> · Checked by the simulation</p>
                  {details.corrections[assessment.attemptId] ? <p>Interpretation set aside. Check this reasoning again.</p> :
                    <><p>{assessment.rationale}</p><p className="prompt">{assessment.nextPrompt}</p></>}
                  {practice && assessment.attemptId === state.submissions.at(-1)?.checkpoint.attemptId &&
                    <ProgressLink draft={{ ...details, lesson: snapshotLesson(state) }} go={switchThread} />}
                </> : <p>{text}</p>}
                {assessment && state.saved && assessment.attemptId === state.submissions.at(-1)?.checkpoint.attemptId &&
                  <button className="figure-link" onClick={() => reveal(true)}>Reorder and replay</button>}
                {author === 'teacher' && !assessment && part && <button className="figure-link"
                  aria-label={partLabel(part) + ' — Inspect ' + parts[part].name.toLowerCase()}
                  disabled={!!currentReview} onClick={() => inspect(part)}>{partLabel(part)}</button>}
              </div>
            })}
          </div>
          {pending && <p aria-hidden="true" className="streaming">{pending.turn.checkpoint ? 'Thinking…' : pending.text || 'Thinking…'}</p>}
          {state.error && <div role="alert">{state.error} <button className="outline" onClick={() => {
            setReview(undefined); dispatch({ type: 'retry' }); composer.current?.focus()
          }}>Retry</button></div>}
        </div>
        <div className="composer">
          {guided && <OpenDrawing view={view} />}
          {guided && !messages.wake.length && <button className="suggestion" disabled={!!pending}
            onClick={() => ask('What is a wait list?')}><CircleHelp />What is a wait list?</button>}
          <QuestionComposer prefix={formatQuestion('', pin)} removePart={() => { select(undefined); composer.current?.focus() }}
            inputRef={composer} value={draft} pending={!!pending}
            onChange={text => setDrafts({ ...drafts, [threadId]: text })}
            onSend={() => {
              if (ask(formatQuestion(draft, pin), !!pin)) {
                setDrafts({ ...drafts, [threadId]: '' })
                select(undefined)
              }
            }}
            onStop={() => { dispatch({ type: 'cancel' }); composer.current?.focus() }}>
            {practice && <button type="button" onClick={() => setCreation({ activity: 'first-trace' })}><Plus />Create artifact</button>}
            {guided && !state.saved && <>
              <button type="button" ref={hint} disabled={!!pending} onClick={() => setReview(preview(state, 'hint'))}><Lightbulb />Hint</button>
              <button type="button" ref={solution} disabled={!!pending} onClick={() => setReview(preview(state, 'solution'))}><PanelsTopLeft />Show answer</button>
            </>}
          </QuestionComposer>
          <small>Questions share only your message, never your draft.</small>
        </div>
      </section>}>
      {guided && <Workbench selected={selected} onPick={pick} visible={showBench} backRef={backToChat}
        onBack={narrow ? () => changePane(false) : undefined} state={state} dispatch={dispatch} review={currentReview} answerRef={answer} onReview={() => setReview(preview(state))}
        saveTimeline={practice ? () => saveArtifact(newArtifact('first-trace', state.trace)) : undefined}
        text={details.textView ?? false} setText={textView => edit({ textView })}
        onConfirm={confirm} onDismiss={() => {
          restoreFocus.current = currentReview?.kind
          setDrawing(currentReview?.kind === 'answer')
          setReview(undefined)
        }} />}
    </StudyPanes>}
  </div></DrawingSession>
}
