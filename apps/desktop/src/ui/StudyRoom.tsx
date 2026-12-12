import { folderColor } from './folderColor'
import { useEffect, useRef, useState } from 'react'
import {
  FolderOpen,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  FileText,
  Eye,
  PanelRight,
  X,
  Settings2,
  Sparkles,
  Square,
} from 'lucide-react'
import { OpenDrawing, StudyPanes } from './StudyPanes'
import { useWorkbenchView } from './useWorkbenchView'
import { SubjectNav, ProposalView, SubjectViews, ReviewItem, type Page } from './SubjectViews'
import {
  activeExplanation,
  fitsWork,
  canShareHelp,
  canShareEntry,
  finishLesson,
  steerQuestion,
  acceptPlan,
  guidance,
  mainThread,
  planOlderSubject,
  changeMain,
  subjectHistory,
  type SavedItem,
  localEntry,
  parseLesson,
  parseFiling,
  lessonContext,
  firstLessonRequest,
  starter,
  impulse,
  sampling,
  type Checkpoint,
} from '../app'
import {
  modelNames,
  teacherModels,
  type TeacherModel,
  type Activity,
  type Entry,
  type Install,
  type Reference,
  type SavedHelp,
  type Work,
  type Share,
  type StudioPort,
  type StudyThread,
  type Subject,
} from '../contracts'
import { Modal } from './StudySetup'
import { ExplanationView, anotherWay } from './Explanation'
import { PracticeSession, PracticeMode, PrivateCopy } from './Practice'
import { MathBench, MathText } from './MathBench'
import { SubjectFolder } from './SubjectFolder'
import { Sources } from './Sources'
import { useSubject } from './useSubject'

const tools = [
  ['Normal distribution', 'plot'],
  ['Binomial', 'binomial'],
  ['Poisson', 'poisson'],
  ['Exponential', 'exponential'],
  ['Slope field', 'ode'],
  ['Worked example', 'steps'],
  ['Quiz', 'quiz'],
  ['Flashcards', 'cards'],
  ['Diagram', 'diagram'],
  ['Dirac delta · Impulse', 'impulse'],
  ['Dirac delta · Sampling', 'sampling'],
] as const
type Props = {
  port: StudioPort
  saves: Map<string, () => Promise<number | null>>
  working: (active: boolean) => void
  visible: boolean
  otherTeacher?: string
  notify: (status: string) => void
  initial: { data: Subject; revision: number }
  model: TeacherModel
  install: Install
  setup: () => void
  home: () => void
}
function TeacherStatus({ stage }: { stage: string }) {
  const [seconds, elapsed] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = window.setInterval(() => elapsed(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="teacher-status">
      <span role="status">
        <Sparkles />
        {stage}…
      </span>
      <span aria-hidden="true">{seconds}s</span>
    </div>
  )
}

export function StudyRoom({
  port,
  saves,
  working,
  visible,
  otherTeacher,
  notify,
  initial,
  install,
  model,
  setup,
  home,
}: Props) {
  const { data, edit, flush, status, journal, addFiles, organize } = useSubject(initial, port, saves)
  const [folderOpen, showFolder] = useState(false)
  const [root, link] = useState<string | null>(null)
  const rawFiles = data.sources.filter((s) => s.disk)
  useEffect(() => {
    let active = true
    void port.folder?.status(data.id).then(
      (path) => {
        if (active) link(path)
      },
      () => {
        if (active) fail('Couldn’t check the subject folder.')
      },
    )
    return () => {
      active = false
    }
  }, [data.id, port])
  const thread = mainThread(data)
  const { next, pending } = guidance(data)
  const [page, visit] = useState<Page>(next && !data.journey ? 'Progress' : 'Learn')
  const [topic, pick] = useState<string>()
  const [item, open] = useState<SavedItem>()
  const entry = thread.entries[thread.current]!
  const view = useWorkbenchView({ inLesson: visible && page === 'Learn', guided: !!entry.tool })
  const { narrow, showChat, showBench, changePane, setDrawing, reveal } = view
  function showActivity() {
    reveal()
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }))
  }
  const items = new Map(subjectHistory(data).flatMap((t) => t.items.map((item) => [item.key, item] as const)))
  const [unread, mark] = useState(false)
  const location = useRef({ visible, page })
  location.current = { visible, page }
  function go(to: Page) {
    if (to === 'Learn') {
      following.current = true
      mark(false)
    }
    pick(undefined)
    visit(to)
  }
  function start() {
    stop()
    edit(acceptPlan(data, pending))
    go('Learn')
    showActivity()
  }

  const active = activeExplanation(thread)
  const [reviewHelp, inspectHelp] = useState<{
    help: SavedHelp
    work: Work
    identity: string
    entry: Entry
  }>()
  const [refs, select] = useState<Reference[]>([])
  const [source, materials] = useState<Reference | null>()
  const library = rawFiles.length > 0
  const [stage, setStage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [sessionStart, resetContext] = useState(mainThread(initial.data).entries.length)
  const previous = thread.entries.length > sessionStart
  const [unavailable, setUnavailable] = useState(0)
  const [review, preview] = useState<{ share: Share; approved: string }>()
  const generation = useRef(0)
  const input = useRef<HTMLTextAreaElement>(null)
  // Restore focus as the dialog or pane closes. A later animation frame could
  // steal Enter from the next control and send an unfinished draft.
  const focusDraft = useRef(false)
  useEffect(() => {
    if (!focusDraft.current) return
    focusDraft.current = false
    if (showChat && !document.querySelector('dialog[open]')) input.current?.focus()
  })
  const log = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  const [diagramVisit, revisitDiagram] = useState(0)
  const focusHelp = useRef(false)
  useEffect(() => {
    if (!focusHelp.current) return
    focusHelp.current = false
    const target =
      panel.current?.querySelector<HTMLElement>(
        '.teacher-point input, select.teacher-point, .teacher-point[tabindex]',
      ) ?? panel.current?.querySelector<HTMLElement>('.explanation')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: target.matches('.explanation') ? 'start' : 'center' })
  })
  const [replacement, replace] = useState('')
  const math = /2552|differential/i.test(data.name)
  const following = useRef(true)
  useEffect(() => {
    if (!log.current || !following.current) return
    const introduction = thread.entries.length === 1 && !busy && !error && !entry.tool && pending < 0
    log.current.scrollTop = introduction ? 0 : log.current.scrollHeight
  }, [thread.entries.length, thread.id, busy, page, pending, error, visible, showChat, entry.tool])
  useEffect(() => {
    panel.current?.scrollTo?.(0, 0)
  }, [thread.id, thread.current, page])
  useEffect(
    () => () => {
      generation.current++
    },
    [],
  )
  async function register(files: Parameters<typeof addFiles>[0]) {
    stop()
    await addFiles(files)
    setUnavailable(0)
  }
  function update(patch: Partial<StudyThread>) {
    edit(changeMain(journal.data, patch))
  }
  function append(item: Entry) {
    if (full) return
    update({ entries: [...thread.entries, { ...item, topicId: next?.id }], current: thread.entries.length })
    open(undefined)
    go('Learn')
    showActivity()
  }
  function ask(text: string) {
    setDrawing(false)
    go('Learn')
    if (draft.trim()) replace(text)
    else compose(text)
    focusDraft.current = true
  }
  function showHelp(index: number) {
    const reply = thread.entries[index]!
    if (!reply.help) return
    if (!fitsWork(thread, reply.help)) {
      inspectHelp({
        entry: reply,
        help: reply.help,
        work: reply.work,
        identity: data.id + ':' + thread.id + ':review-help:' + index,
      })
      return
    }
    if (reply.help.action.kind === 'point' && typeof reply.help.action.target === 'number')
      revisitDiagram((visit) => visit + 1)
    update({ activeHelp: index })
    reveal()
    focusHelp.current = true
  }
  function dismissHelp() {
    const exercise = panel.current?.querySelector<HTMLElement>('.math-tool')
    const target =
      exercise?.querySelector<HTMLElement>('.teacher-point input,select.teacher-point') ??
      exercise?.querySelector<HTMLElement>(
        ':scope > textarea,:scope > .math-option input:enabled,:scope > .math-fields [data-practice-field]',
      )
    update({ activeHelp: undefined })
    if (target) target.focus()
    else panel.current?.focus()
  }
  function editHelp(patch: Partial<Work>, variation?: number) {
    if (!active) return
    update({
      entries: thread.entries.map((e) =>
        e === active.entry
          ? {
              ...e,
              work: { ...e.work, ...patch },
              help: variation === undefined ? active.help : { ...active.help, variation },
            }
          : e,
      ),
    })
  }
  function includeWork(text: string) {
    const combined = (draft.trim() ? draft + '\n\n' : '') + text
    if (combined.length > 4000) {
      fail('Shorten your question before including your answer.')
      return
    }
    compose(combined)
    setDrawing(false)
    focusDraft.current = true
  }
  function openTool(kind: string) {
    if (!kind) return
    const builtIn = [...starter(math), ...starter(!math)].find((t) => t.kind === kind)
    const other: Record<string, Activity> = {
      impulse,
      sampling,
      binomial: {
        kind: 'plot',
        title: 'How likely are at most three successes?',
        family: 'binomial',
        a: 10,
        b: 0.5,
        x: 3,
      },
      poisson: { kind: 'plot', title: 'Count arrivals in one interval', family: 'poisson', a: 4, b: 0, x: 2 },
      exponential: {
        kind: 'plot',
        title: 'How long until the first arrival?',
        family: 'exponential',
        a: 2,
        b: 0,
        x: 0.5,
      },
    }
    append(localEntry(builtIn ?? other[kind]))
  }
  const currentRequest = useRef(false)
  const [checking, checkStep] = useState<Checkpoint>()
  const sending = busy && !checking && stage !== 'Preparing preview'
  // A second draft can also survive a stop, failure or app restart.
  const draft = thread.nextDraft ?? (sending ? '' : thread.draft)
  function compose(value: string) {
    update(
      sending || thread.nextDraft !== undefined
        ? { nextDraft: sending && !value ? undefined : value }
        : { draft: value },
    )
  }
  const hasAnswer = !!entry.work.input.trim()
  const included =
    hasAnswer &&
    (draft.includes('My work: ' + entry.work.input) ||
      draft.includes('My response was “' + entry.work.input + '”'))
  const full = thread.entries.length >= (busy ? 499 : 500)
  const locked = !!review || (busy && !sending && !checking)
  const canStart = library && !next && pending < 0 && !entry.tool && !draft.trim() && !thread.draft
  async function release(id: number) {
    const saved = await flush()
    if (generation.current !== id || currentRequest.current) return
    if (saved) working(false)
    else notify('Retry save')
  }
  async function submit(
    mode: 'preview' | 'send' | 'start' | 'steer' | 'check',
    prepared?: { share: Share; approved: string },
    checkpoint?: Checkpoint,
  ) {
    const steering = mode === 'steer'
    if (
      otherTeacher ||
      (steering ? !sending || !currentRequest.current : busy) ||
      thread.entries.length >= 500 ||
      (!prepared && review)
    )
      return
    if (!checkpoint && (mode === 'start' ? !canStart : !draft.trim())) return
    const question = steering
      ? steerQuestion(thread.draft, draft)
      : mode === 'start'
        ? firstLessonRequest
        : draft
    if (question.length > 4000) {
      fail('Shorten your direction to fit the 4,000 character message limit.')
      return
    }
    if (!checkpoint && (question !== thread.draft || thread.nextDraft !== undefined))
      update({ draft: question, nextDraft: undefined })
    const snapshot = journal.data
    const id = ++generation.current
    currentRequest.current = true
    following.current = true
    working(true)
    checkStep(checkpoint)
    if (mode !== 'preview' && !checkpoint) input.current?.focus({ preventScroll: true })
    preview(undefined)
    setBusy(true)
    setStage(mode === 'preview' ? 'Preparing preview' : steering ? 'Redirecting' : 'Preparing message')
    fail('')
    let started = false
    try {
      if (steering) await port.cancel()
      if (id !== generation.current) return
      const revision = await flush()
      if (id !== generation.current) return
      if (!revision) throw Error()
      const share: Share = prepared?.share ?? {
        id: data.id,
        revision,
        install,
        model,
        refs,
        ...lessonContext(snapshot, sessionStart, refs),
        ...(checkpoint
          ? { check: checkpoint.check, focus: checkpoint.focus, catalog: false, proposal: false }
          : {}),
      }
      if (revision !== share.revision) throw Error()
      const approved = prepared?.approved ?? (await port.preview(share))
      if (id !== generation.current) return
      const missing = share.folder ? (port.folder?.unavailable?.(data.id) ?? 0) : 0
      setUnavailable(missing)
      if (mode === 'preview') {
        preview({ share, approved })
        return
      }
      started = true
      setStage('Thinking')
      const raw = await port.teach(share, approved, (stage) => {
        if (id === generation.current) setStage(stage)
      })
      if (id !== generation.current) return
      const reply = parseLesson(raw, true)
      currentRequest.current = false
      const groups = share.folder ? parseFiling(raw) : undefined
      if (groups?.length && port.folder?.organize) {
        setStage('Filing uploaded copies')
        try {
          await organize(groups)
        } catch {
          fail('Your uploads are still available. Check Subject folder for changes.')
        }
      }
      if (id !== generation.current) return
      edit(finishLesson(snapshot, journal.data, reply, share))
      if (!location.current.visible) notify('Reply ready')
      else if (location.current.page !== 'Learn') mark(true)
      return reply
    } catch {
      if (id === generation.current && !location.current.visible) notify('No reply · Draft saved')
      if (id === generation.current)
        fail(
          started
            ? 'No usable reply. Your draft is here. Check the connection with the model button, then try again.'
            : library
              ? 'Check Subject folder for changes and retry your question.'
              : 'Couldn’t prepare this question. Check your save and try again.',
        )
    } finally {
      if (id === generation.current) {
        currentRequest.current = false
        setBusy(false)
        checkStep(undefined)
        void release(id)
      }
    }
  }
  function dismissPreview() {
    preview(undefined)
    void port.cancel()
    focusDraft.current = true
  }
  function stop() {
    if (!currentRequest.current) return
    const id = ++generation.current
    currentRequest.current = false
    void port.cancel()
    setBusy(false)
    checkStep(undefined)
    void release(id)
    if (checking) {
      fail('Stopped checking. Your work is still here.')
      return
    }
    fail(
      stage === 'Preparing preview'
        ? 'Preview cancelled.'
        : 'Stopped. You can edit and resend your question.',
    )
    if (narrow && !showChat) {
      setDrawing(false)
      focusDraft.current = true
    } else input.current?.focus()
  }
  useEffect(() => {
    if (!busy || !visible) return
    const interrupt = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        stop()
      }
    }
    window.addEventListener('keydown', interrupt)
    return () => window.removeEventListener('keydown', interrupt)
  }, [busy, stage, visible, narrow, showChat])
  if (!visible) return null
  const scope = JSON.stringify([data.id, thread.id, install, model, data.sources.map((s) => s.id), refs])
  const room = (
    <main className="study-room" data-folder={folderColor(data.id)}>
      <div className="study-top">
        <button
          disabled={locked}
          onClick={async () => {
            if (await flush()) {
              if (!busy) working(false)
              home()
            }
          }}
        >
          <ArrowLeft /> Subjects
        </button>
        <strong title={data.name}>
          <BookOpen aria-hidden="true" />
          {data.name}
        </strong>
        <small data-save={status}>{root && status === 'Saved locally' ? 'Saved to folder' : status}</small>
        {status === 'Not saved' && (
          <button onClick={() => void release(generation.current)}>Retry save</button>
        )}
        {port.folder && (
          <button
            className="folder-setup"
            title="Subject folder"
            disabled={locked}
            onClick={() => showFolder(true)}
          >
            <FolderOpen />
            <span>Subject folder</span>
            {port.folder.warning(data.id) ? ' · Check sync' : ''}
          </button>
        )}
        {busy && currentRequest.current && (
          <button
            className={page === 'Learn' && showChat ? 'compact-interrupt' : 'interrupt'}
            aria-label="Stop reply"
            onClick={stop}
          >
            <Square />
            <span>{stage}… · </span>Stop
          </button>
        )}
        {unread && <button onClick={() => go('Learn')}>Reply ready</button>}
        <button
          className="model-setup"
          title={modelNames[model]}
          disabled={locked || busy || !!otherTeacher}
          onClick={setup}
        >
          <Settings2 /> <span>{modelNames[model]}</span>
        </button>
      </div>
      <div className="workspace guide-workspace">
        <SubjectNav data={data} page={page} go={go} disabled={locked} />
        {page !== 'Learn' ? (
          <SubjectViews
            port={port}
            data={data}
            page={page}
            topic={topic}
            pick={pick}
            go={go}
            ask={ask}
            open={open}
            materials={materials}
            start={start}
            calibrate={() => {
              stop()
              setDrawing(false)
              edit(planOlderSubject(data))
              go('Learn')
              focusDraft.current = true
            }}
          />
        ) : (
          <StudyPanes
            as="section"
            view={view}
            className={entry.tool ? 'guide-panes' : 'guide-panes planning'}
            chat={
              <div className="study-chat" hidden={!showChat}>
                {entry.tool && (
                  <div className="pane-head">
                    <h1>
                      <MathText>{next?.topic ?? data.name}</MathText>
                    </h1>
                    {!narrow && (
                      <button
                        className="icon"
                        onClick={() => changePane(!showBench)}
                        title={showBench ? 'Hide workbench' : 'Show workbench'}
                        aria-label={showBench ? 'Hide workbench' : 'Show workbench'}
                      >
                        <PanelRight />
                      </button>
                    )}
                  </div>
                )}
                <div
                  className="study-log"
                  tabIndex={0}
                  aria-label="Lesson conversation"
                  ref={log}
                  onScroll={(e) => {
                    const node = e.currentTarget
                    following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
                  }}
                >
                  {!entry.tool && (
                    <h1>
                      <MathText>{next?.topic ?? 'Let’s plan your first lesson'}</MathText>
                    </h1>
                  )}
                  {thread.entries.map((e, i) => {
                    const candidate = e.recall ? items.get(e.recall.key) : undefined
                    const recalled = candidate?.entry.tool ? candidate : undefined
                    const file = data.sources.find((f) => 'source-' + f.id === e.recall?.key)
                    return (
                      <article key={i}>
                        {e.question && <p className="learner">{e.question}</p>}
                        {e.sentWork && <small className="work-snapshot">When you asked · {e.sentWork}</small>}
                        <small className="teacher-name">
                          <Sparkles />{' '}
                          {e.origin === 'folder'
                            ? 'Subject folder'
                            : e.origin === 'local'
                              ? 'Manywise'
                              : modelNames[e.model ?? teacherModels[0]]}
                        </small>
                        <p>
                          {library && thread.entries.length === 1 && e.origin === 'local' && !e.tool ? (
                            'Your teacher can use the ' +
                            (rawFiles.length === 1 ? 'file' : 'files') +
                            ' you added. What would you like to be ready for?'
                          ) : (
                            <MathText>{e.text}</MathText>
                          )}
                        </p>
                        {e.visualUnavailable && (
                          <small role="status">Couldn’t show that example. Your work is unchanged.</small>
                        )}
                        {e.help && (
                          <button disabled={locked} onClick={() => showHelp(i)}>
                            <BookOpen />{' '}
                            {thread.activeHelp === i && active ? 'View explanation' : 'Show again'}
                          </button>
                        )}
                        {i === thread.entries.length - 1 &&
                          e.origin === 'agent' &&
                          !e.help &&
                          !e.plan &&
                          !e.tool &&
                          !busy && (
                            <button className="suggestion" disabled={locked} onClick={() => ask(anotherWay)}>
                              Try another way
                            </button>
                          )}
                        {e.plan && pending === i ? (
                          <ProposalView
                            plan={e.plan}
                            start={start}
                            revise={() => ask('I’d like to change ')}
                            disabled={locked}
                          />
                        ) : (
                          e.tool && (
                            <button
                              disabled={locked}
                              aria-pressed={thread.current === i}
                              onClick={() => {
                                if (e.topicId && e.topicId !== next?.id) {
                                  open(items.get('activity-' + data.threads.indexOf(thread) + '-' + i))
                                } else {
                                  update({ current: i })
                                  showActivity()
                                }
                              }}
                            >
                              <BookOpen /> <MathText>{e.tool.title}</MathText>
                            </button>
                          )
                        )}
                        {e.recall && (recalled || file) && (
                          <div>
                            <p>{e.recall.reason}</p>
                            <button
                              className="suggestion"
                              disabled={locked}
                              onClick={() => (file ? materials({ id: file.id, page: 0 }) : open(recalled))}
                            >
                              Revisit <MathText>{file?.name ?? recalled?.entry.tool?.title ?? ''}</MathText>
                            </button>
                          </div>
                        )}
                        {e.refs.map((r) => {
                          const file = data.sources.find((f) => f.id === r.id)
                          return file ? (
                            <button
                              className="suggestion"
                              disabled={locked}
                              key={r.id + r.page}
                              onClick={() => materials(r)}
                            >
                              {file.name} · {r.label ?? 'Excerpt ' + (r.page + 1)}
                            </button>
                          ) : (
                            <small key={r.id + r.page}>Source removed</small>
                          )
                        })}
                      </article>
                    )
                  })}
                  {busy && (
                    <article>
                      {(sending || checking) && <p className="learner">{checking?.check ?? thread.draft}</p>}
                      <TeacherStatus stage={stage} />
                    </article>
                  )}
                  {unavailable > 0 && (
                    <p role="alert">
                      {unavailable === 1 ? 'One file is' : unavailable + ' files are'} missing or changed.
                      Open Subject folder to check for updates.
                    </p>
                  )}
                  {!busy && thread.nextDraft !== undefined && (
                    <article>
                      <p className="learner">{thread.draft}</p>
                      <button
                        onClick={() => update({ draft: thread.nextDraft ?? '', nextDraft: thread.draft })}
                      >
                        Edit interrupted question
                      </button>
                    </article>
                  )}
                  {error && <p role="alert">{error}</p>}
                  {thread.entries.length >= 500 && (
                    <p role="alert">This subject has reached its limit of 500 entries. Your work is saved.</p>
                  )}
                </div>
                <div className="study-compose">
                  {entry.tool && <OpenDrawing view={view} label="Open workbench" />}
                  <div className="question-form">
                    <textarea
                      aria-label="Ask the teacher"
                      ref={input}
                      rows={2}
                      readOnly={locked}
                      aria-keyshortcuts="Enter Shift+Enter"
                      title={
                        sending
                          ? 'Enter to interrupt and resend with your direction · Shift+Enter for a new line'
                          : 'Enter to send · Shift+Enter for a new line'
                      }
                      maxLength={4000}
                      placeholder={
                        sending
                          ? 'Steer your teacher…'
                          : next || entry.tool
                            ? 'Ask about this step…'
                            : library
                              ? 'What would you like to work on?'
                              : 'I’d like to learn…'
                      }
                      value={draft}
                      onChange={(e) => compose(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing &&
                          e.nativeEvent.keyCode !== 229
                        ) {
                          e.preventDefault()
                          if (!e.repeat && !locked) void submit(sending ? 'steer' : 'send')
                        }
                      }}
                    />
                    <div className="study-line">
                      {hasAnswer && !included && (
                        <button
                          className="suggestion"
                          disabled={locked}
                          onClick={() => includeWork('My work: ' + entry.work.input)}
                        >
                          Include my work
                        </button>
                      )}
                      <button
                        className="study-files"
                        disabled={locked}
                        onClick={() => materials(null)}
                        title="Add or manage course materials"
                      >
                        <FileText />
                        {library
                          ? rawFiles.length + (rawFiles.length === 1 ? ' file' : ' files')
                          : 'Add materials'}
                        {refs.length ? ' · ' + refs.length + ' excerpts' : ''}
                      </button>
                      <details className="guide-options">
                        <summary>More</summary>
                        <small>
                          Your teacher remembers this subject’s conversation while connected. Google may
                          retain and review shared messages and files. AI credit fallback is off.
                        </small>
                        <button
                          disabled={locked || full || busy || !!otherTeacher || !draft.trim()}
                          aria-label="Preview message"
                          onClick={(e) => {
                            e.currentTarget.closest('details')!.open = false
                            void submit('preview')
                          }}
                        >
                          <Eye /> Preview message
                        </button>
                        <select
                          aria-label="Open a local activity"
                          value=""
                          disabled={locked || full}
                          onChange={(e) => {
                            openTool(e.target.value)
                            e.target.closest('details')!.open = false
                          }}
                        >
                          <option value="" disabled>
                            Offline math examples…
                          </option>
                          {tools.map(([name, kind]) => (
                            <option key={kind} value={kind}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </details>
                      {busy && !currentRequest.current ? null : busy ? (
                        <button className="outline" onClick={stop}>
                          <Square /> Stop
                        </button>
                      ) : (
                        <button
                          className="primary"
                          disabled={!!otherTeacher || (!canStart && !draft.trim()) || full || !!review}
                          onClick={() => void submit(canStart ? 'start' : 'send')}
                        >
                          {canStart ? 'Plan my first lesson' : 'Send'} <ArrowUp />
                        </button>
                      )}
                      {sending && currentRequest.current && draft.trim() && (
                        <button
                          className="primary"
                          title="Interrupt and resend with this direction"
                          onClick={() => void submit('steer')}
                        >
                          Steer <ArrowUp />
                        </button>
                      )}
                    </div>
                  </div>
                  {sending && currentRequest.current && draft.trim() && (
                    <small className="chat-scope">
                      Steer stops this reply and adds your direction to the question.
                    </small>
                  )}
                  {otherTeacher && (
                    <small role="status">
                      Teacher working in {otherTeacher}. You can send when it finishes.
                    </small>
                  )}
                  {!busy && (
                    <small className="chat-scope">
                      Google
                      {unavailable
                        ? ' · ' +
                          (rawFiles.length - unavailable) +
                          ' of ' +
                          rawFiles.length +
                          ' files available'
                        : library
                          ? ' · Subject files included'
                          : ''}
                      {entry.tool ? ' · Current step' : ''}
                      {active &&
                        (canShareHelp(data, refs) ? ' · Explanation included' : ' · Explanation excluded')}
                      {hasAnswer ? (included ? ' · Work in message' : ' · Draft answer excluded') : ''}
                      {pending >= 0 ? ' · Proposed path' : ''}
                      {previous ? ' · Recent chat' : ''}
                    </small>
                  )}
                </div>
              </div>
            }
          >
            {entry.tool && showBench && (
              <div className="study-board" ref={panel} tabIndex={-1}>
                <div className="pane-head">
                  <strong>Workbench</strong>
                  <PracticeMode />
                  <span role="status" className="help-notice">
                    {active ? 'Teacher explanation available. ' + active.help.action.label : ''}
                  </span>
                  {narrow && (
                    <button
                      className="icon"
                      ref={view.backToChat}
                      aria-label="Back to chat"
                      onClick={() => changePane(false)}
                    >
                      <X />
                    </button>
                  )}
                </div>
                <fieldset disabled={locked}>
                  <PrivateCopy value={!canShareEntry(data, entry, refs)}>
                    <MathBench
                      key={thread.id + ':' + thread.current}
                      identity={data.id + ':' + thread.id + ':' + thread.current}
                      tool={entry.tool}
                      work={entry.work}
                      change={(patch) =>
                        update({
                          entries: thread.entries.map((e) =>
                            e === entry ? { ...e, work: { ...e.work, ...patch } } : e,
                          ),
                        })
                      }
                      ask={ask}
                      diagramVisit={diagramVisit}
                      point={active?.help.action.kind === 'point' ? active.help.action.target : undefined}
                      explanation={
                        active && (
                          <PrivateCopy value={!canShareHelp(data, refs)}>
                            <ExplanationView
                              key={thread.activeHelp}
                              identity={data.id + ':' + thread.id + ':help:' + thread.activeHelp}
                              help={active.help}
                              work={active.entry.work}
                              change={editHelp}
                              vary={(n) => editHelp({}, n)}
                              includeAnswer={
                                active.entry.work.input.trim() &&
                                !draft.includes('My example answer: ' + active.entry.work.input)
                                  ? () => includeWork('My example answer: ' + active.entry.work.input)
                                  : undefined
                              }
                              dismiss={dismissHelp}
                              ask={ask}
                            />
                          </PrivateCopy>
                        )
                      }
                    />
                  </PrivateCopy>
                </fieldset>
              </div>
            )}
          </StudyPanes>
        )}
      </div>
      {reviewHelp && (
        <Modal title="Earlier explanation" close={() => inspectHelp(undefined)}>
          <small>Practice copy · your current exercise stays open.</small>
          {reviewHelp.help.pointedText && (
            <p>
              <MathText>{reviewHelp.help.pointedText}</MathText>
            </p>
          )}
          <PracticeMode />
          <PrivateCopy value={!canShareEntry(data, reviewHelp.entry, refs)}>
            <ExplanationView
              review
              identity={reviewHelp.identity}
              help={reviewHelp.help}
              work={reviewHelp.work}
              change={(patch) => inspectHelp({ ...reviewHelp, work: { ...reviewHelp.work, ...patch } })}
              vary={(n) => inspectHelp({ ...reviewHelp, help: { ...reviewHelp.help, variation: n } })}
            />
          </PrivateCopy>
        </Modal>
      )}
      {item && (
        <PrivateCopy value={!canShareEntry(data, item.entry, refs)}>
          <ReviewItem
            subjectId={data.id}
            item={item}
            close={() => open(undefined)}
            reuse={
              full
                ? undefined
                : () =>
                    append({
                      ...localEntry(item.entry.tool),
                      refs: item.entry.refs,
                      library: item.entry.library,
                      sourceIds: item.entry.sourceIds,
                    })
            }
          />
        </PrivateCopy>
      )}
      {folderOpen && port.folder && (
        <SubjectFolder
          data={data}
          folder={port.folder}
          root={root}
          setRoot={link}
          flush={flush}
          addFiles={register}
          close={() => showFolder(false)}
          apply={async (next) => {
            if (journal.data !== data) throw 'The lesson changed. Refresh before applying edits.'
            stop()
            edit(next)
            if (!(await flush())) throw 'Edits are open but unsaved. Close and retry save.'
            showFolder(false)
            go('Learn')
          }}
        />
      )}
      {source !== undefined && (
        <Sources
          port={port}
          subjectId={data.id}
          linked={!!root || library}
          chooseFolder={async () => {
            if (!port.folder || !(await flush())) throw Error()
            const result = await port.folder.manage(data.id, 'link')
            if (result) link(result.root)
          }}
          addFiles={register}
          sources={data.sources}
          save={(sources) => {
            setUnavailable(0)
            stop()
            resetContext(thread.entries.length)
            edit({ sources })
          }}
          refs={refs}
          select={select}
          initial={source ?? undefined}
          close={() => {
            materials(undefined)
            if (page === 'Learn') focusDraft.current = true
          }}
        />
      )}
      {!!replacement && (
        <Modal title="Keep your draft?" close={() => replace('')}>
          <p>{replacement}</p>
          <div className="study-line">
            <button onClick={() => replace('')}>Keep draft</button>
            <button
              onClick={() => {
                focusDraft.current = true
                compose(replacement)
                replace('')
              }}
            >
              Replace draft
            </button>
          </div>
        </Modal>
      )}
      {review && (
        <Modal title="Message preview" close={dismissPreview}>
          <p>{modelNames[review.share.model]} · Google sign-in · AI credit fallback off</p>
          <small>
            Your question and the context below go to Google with teaching instructions. Antigravity can
            remember earlier turns in this subject’s session. Google may retain and review it. Avoid
            confidential content. Sending uses your quota.
          </small>
          <p className="review-question">{thread.draft}</p>
          <small>
            Includes {data.name}
            {data.goal ? ' and your goal' : ''}
            {next ? ' · learning path' : ''}
            {data.deadline ? ' · exam date' : ''}
            {review.share.focus ? ' · visible step' : ''}
            {active && canShareHelp(data, refs) ? ' · visible explanation' : ''}
            {review.share.previous ? ' · up to 3 recent turns' : ''}
            {review.share.proposal ? ' · proposed path' : ''}
            {review.share.catalog ? ' · artifact names' : ''}
          </small>
          {refs.map((ref) => {
            const f = data.sources.find((f) => f.id === ref.id)
            return (
              <small key={ref.id + ref.page}>
                Excerpt · {f?.name} · {ref.label ?? 'Excerpt ' + (ref.page + 1)}
              </small>
            )
          })}
          {review.share.folder && (
            <section className="folder-section">
              <strong>Subject files for this question</strong>
              <p>
                Antigravity can consult {rawFiles.length - unavailable} subject{' '}
                {rawFiles.length - unavailable === 1 ? 'file' : 'files'} and their teacher notes as needed. It
                can group new uploads. It can save reference notes in Manywise/Teacher. Other drafts and saved
                answers stay private. Google may retain shared content.
              </p>
              {unavailable > 0 && (
                <p>{unavailable} missing or changed. Check Subject folder to update them.</p>
              )}
              <details>
                <summary>Subject files</summary>
                <ul>
                  {rawFiles.map((s) => (
                    <li key={s.id}>{s.disk?.path}</li>
                  ))}
                </ul>
              </details>
            </section>
          )}
          <details>
            <summary>
              {review.share.folder ? 'Review question and file permissions' : 'Review exact data'}
            </summary>
            <pre>{review.approved}</pre>
          </details>
          <div className="study-line">
            <button onClick={dismissPreview}>Go back</button>
            <button className="primary" onClick={() => void submit('send', review)}>
              Send to Antigravity
            </button>
          </div>
        </Modal>
      )}
    </main>
  )
  return (
    <PracticeSession
      scope={scope}
      busy={busy}
      stop={stop}
      send={(request) => submit('check', undefined, request)}
      blocked={
        otherTeacher
          ? 'Teacher working in ' + otherTeacher
          : full
            ? 'Conversation full'
            : review
              ? 'Close the preview first'
              : undefined
      }
      materials={
        data.name +
        ' · ' +
        modelNames[model] +
        ' · ' +
        rawFiles.length +
        ' subject files · ' +
        refs.length +
        ' excerpts · Subject goal, path and recent chat.'
      }
    >
      {room}
    </PracticeSession>
  )
}
