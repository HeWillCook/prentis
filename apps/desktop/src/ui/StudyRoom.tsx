import { folderColor } from './folderColor'
import { useEffect, useRef, useState } from 'react'
import {
  FolderOpen,
  ArrowLeft,
  BookOpen,
  PanelRight,
  Sparkles,
  Square,
} from 'lucide-react'
import { ComposerDock } from './ComposerDock'
import { MethodGuide } from './MethodGuide'
import { Notebook } from './Notebook'
import { SpatialBoard } from './SpatialBoard'
import { TeacherStatus } from './TeacherStatus'
import { arrivalOf, boardKey, sideKey, type Arrival } from './arrival'
import './whiteboard.css'
import { useWorkbenchView } from './useWorkbenchView'
import { SubjectNav, ProposalView, SubjectViews, ReviewItem, type Page } from './SubjectViews'
import {
  continueBoard,returnToWork,currentMethod,retries,
  finishTurn,
  learnerBrief,
  applyProfile,
  openingOffer,
  unpark,
  recordStep,
  stepAt,
  activeExplanation,
  fitsWork,
  canShareHelp,
  canShareEntry,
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
  type Checkpoint,
} from '../app'
import {
  blankWork,
  modelNames,
  providerName,
  teacherModels,
  type TeacherModel,
  type Entry,
  type Install,
  type Reference,
  type SavedHelp,
  type StoredMaterial,
  type Work,
  type Share,
  type StudioPort,
  type StudyThread,
  type Subject,
  type LearnerProfile,
  emptyProfile,
} from '../contracts'
import { answerKeys, findSpoiler } from '../teaching-tools'
import { localClock, localDay } from './clock'
import { ProfileView } from './ProfileView'
import { Modal } from './StudySetup'
import { ExplanationView, anotherWay } from './Explanation'
import { PracticeSession, PracticeMode, PrivateCopy } from './Practice'
import { MathBench, MathText } from './MathBench'
import { SubjectFolder } from './SubjectFolder'
import { Sources } from './Sources'
import { useSubject } from './useSubject'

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
// The same test the host uses to send a keyed submission to the short checkpoint prompt.
function fastCheck(focus?: string) {
  if (!focus) return false
  try {
    const work = JSON.parse(focus)
    return typeof work.submission === 'string' && typeof work.keyMatches === 'boolean' && work.request === undefined
  } catch {
    return false
  }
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
  const { data, edit, flush, status, saveError, journal, addFiles, organize } = useSubject(initial, port, saves)
  const [leaveUnsaved, confirmLeave] = useState(false)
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
  const { narrow, setDrawing, reveal } = view
  const [book,showBook]=useState(false)
  const [history,showHistory]=useState(false)
  const [expandVisual,setExpandVisual]=useState(false)
  // Finished modules the teacher has not built on the board yet, in this session only.
  const [arrivals, setArrivals] = useState<Arrival[]>([])
  const [arrivalNote, announceArrival] = useState('')
  const [viewingFile,setViewingFile]=useState<StoredMaterial>()
  const active = activeExplanation(thread)
  const method=currentMethod(thread)
  const walking=!!method?.walkthrough&&!method.methodClosed
  const revisit=retries(thread)
  const note=entry.continuation&&!entry.tool?entry.insight:undefined
  const standaloneWalkthrough=!entry.tool&&!note&&!!method?.walkthrough
  const hasBoard=!!entry.tool||!!note||standaloneWalkthrough
  const showBench=hasBoard&&!history
  const showChat=!narrow||!showBench
  const restoring=useRef<number|undefined>(undefined)
  function changePane(open:boolean){
    showHistory(!open)
    if(narrow)view.changePane(open)
  }

  function showActivity() {
    showHistory(false)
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
    if (to !== 'Artifacts') setViewingFile(undefined)
    pick(undefined)
    visit(to)
  }
  function start() {
    stop()
    edit(acceptPlan(data, pending))
    go('Learn')
    showActivity()
  }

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
  const [unavailable, setUnavailable] = useState(0)
  const [review, preview] = useState<{ share: Share; approved: string }>()
  const [profile, setProfile] = useState<LearnerProfile>()
  // What the last reply saved, shown once under it with Undo. Cleared by the next reply.
  const [chips, setChips] = useState<{ entry: number; items: { label: string; undo?: () => void }[] }>()
  const [offerClosed, closeOffer] = useState(false)
  const [profileView, showProfileView] = useState(false)
  useEffect(() => {
    let active = true
    void port.loadProfile?.().then(
      (loaded) => {
        if (active) setProfile(loaded)
      },
      () => {},
    )
    return () => {
      active = false
    }
  }, [port])
  const generation = useRef(0)
  const input = useRef<HTMLTextAreaElement>(null)
  // Restore focus as the dialog or pane closes. A later animation frame could
  // steal Enter from the next control and send an unfinished draft.
  const focusDraft = useRef(false)
  useEffect(() => {
    if (!focusDraft.current) return
    focusDraft.current = false
    if (!document.querySelector('dialog[open]')) input.current?.focus()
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
  const following = useRef(true)
  useEffect(() => {
    if (!log.current || !following.current) return
    const introduction = thread.entries.length === 1 && !busy && !error && !entry.tool && pending < 0
    log.current.scrollTop = introduction ? 0 : log.current.scrollHeight
  }, [thread.entries.length, thread.id, busy, page, pending, error, visible, showChat, entry.tool])
  useEffect(() => {
    if(restoring.current!==undefined){
     if(panel.current){panel.current.scrollTop=restoring.current;panel.current.focus({preventScroll:true})}
     restoring.current=undefined
    }else panel.current?.scrollTo?.(0,0)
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
    const complete = !text.endsWith(' ')
    if (complete && !busy && !locked && !otherTeacher && !full && !review) {
      void submit('send', undefined, undefined, text)
      return
    }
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
    showHistory(false)
    update({ activeHelp: index })
    reveal()
    focusHelp.current = true
  }
  function dismissHelp() {
    const exercise = panel.current?.querySelector<HTMLElement>('.math-tool')
    const target =
      exercise?.querySelector<HTMLElement>('.teacher-point input,select.teacher-point') ??
      exercise?.querySelector<HTMLElement>(
        ':scope > .board-content > .board-instruction > .math-entry textarea,:scope > .board-content > .board-instruction > .math-option input:enabled,:scope > .board-content > .board-figure [data-practice-field]',
      )
    update({ activeHelp: undefined })
    setExpandVisual(false)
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
  const currentRequest = useRef(false)
  const lastLocal = useRef('')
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
  const canStart = library && !next && pending < 0 && !hasBoard && !draft.trim() && !thread.draft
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
    directQuestion?: string,
    request?: 'next' | 'recall',
  ) {
    const steering = mode === 'steer'
    if (
      otherTeacher ||
      (steering ? !sending || !currentRequest.current : busy) ||
      thread.entries.length >= 500 ||
      (!prepared && review)
    )
      return
    if (!checkpoint && !directQuestion && (mode === 'start' ? !canStart : !draft.trim())) return
    const question =
      directQuestion ??
      (steering
        ? steerQuestion(thread.draft, draft)
        : mode === 'start'
          ? firstLessonRequest
          : draft)
    if (question.length > 4000) {
      fail('Shorten your direction to fit the 4,000 character message limit.')
      return
    }
    if (!checkpoint && (question !== thread.draft || thread.nextDraft !== undefined)) {
      const keepDraft = directQuestion && thread.draft.trim() ? thread.draft : undefined
      update({ draft: question, nextDraft: keepDraft })
    }
    const snapshot = journal.data
    closeOffer(true)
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
    announceArrival('')
    let started = false
    try {
      if (steering) await port.cancel()
      if (id !== generation.current) return
      const revision = await flush()
      if (id !== generation.current) return
      if (!revision) throw Error()
      const reviewingStep=checkpoint?.location==='exercise'&&retries(mainThread(snapshot))
      const focus=checkpoint&&reviewingStep?JSON.stringify({...JSON.parse(checkpoint.focus),revisit:reviewingStep}):checkpoint?.focus
      const sharedFocus = checkpoint ? (focus && focus.length <= 12000 ? focus : checkpoint.focus) : undefined
      const share: Share = prepared?.share ?? {
        id: data.id,
        revision,
        install,
        model,
        refs,
        ...lessonContext(snapshot, sessionStart, refs, request),
        ...(checkpoint ? { check: checkpoint.check, focus: sharedFocus!, catalog: false, proposal: false } : {}),
        brief: learnerBrief(snapshot, profile, Date.now(), localDay(), fastCheck(sharedFocus) ? 'check' : 'lesson'),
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
      const groups = share.folder && !checkpoint ? parseFiling(raw) : undefined
      if (groups?.length && port.folder?.organize) {
        setStage('Filing uploaded copies')
        try {
          await organize(groups)
        } catch {
          fail('Your uploads are still available. Check Subject folder for changes.')
        }
      }
      if (id !== generation.current) return
      const unchanged = mainThread(snapshot).entries[thread.current]?.work===mainThread(journal.data).entries[thread.current]?.work&&mainThread(journal.data).current===thread.current
      const turn = finishTurn(snapshot, journal.data, reply, share, localClock())
      edit(turn.data)
      const landed = mainThread(turn.data).entries.length - 1
      const items: { label: string; undo?: () => void }[] = turn.saved.map((change) => ({
        label: change.label,
        undo: change.undo && (() => edit(change.undo!(journal.data))),
      }))
      setChips({ entry: landed, items })
      const arrival = arrivalOf(mainThread(turn.data).id, landed, mainThread(turn.data).entries[landed])
      if (arrival) {
        setArrivals((waiting) => [...waiting.filter((a) => a.key !== arrival.key), arrival])
        announceArrival(arrival.say)
      }
      if (turn.profile && port.saveProfile) {
        const save = port.saveProfile
        // Apply to the stored profile, never a stale or empty copy, so no note is lost.
        let before: LearnerProfile | undefined
        try {
          before = port.loadProfile ? await port.loadProfile() : emptyProfile
        } catch {
          before = undefined
        }
        const applied = before && applyProfile(before, turn.profile, turn.data, Date.now(), () => crypto.randomUUID())
        if (!before || !applied) items.push({ label: 'Couldn’t save to your profile' })
        else if (JSON.stringify(applied.profile) !== JSON.stringify(before)) {
          const previous = before
          try {
            await save(applied.profile)
            setProfile(applied.profile)
            items.push({
              label: 'Saved to your profile',
              undo: () => {
                setProfile(previous)
                void save(previous).catch(() => fail('Couldn’t undo the profile change. Open your profile to edit it.'))
              },
            })
          } catch {
            items.push({ label: 'Couldn’t save to your profile' })
          }
        }
        if (id === generation.current) setChips({ entry: landed, items: [...items] })
      }
      const shown = turn.reply
      if (shown.layout === 'visual-focus') setExpandVisual(true)
      else if (shown.layout === 'split' || shown.explanation?.kind === 'demonstrate' || shown.explanation?.kind === 'compare')
        setExpandVisual(false)
      if(shown.tool&&!shown.plan&&!checkpoint)showHistory(false)
      if((!checkpoint||checkpoint.location==='walkthrough')&&showBench&&unchanged&&location.current.visible&&location.current.page==="Learn"){
        requestAnimationFrame(()=>log.current?.scrollIntoView?.({block:'nearest'}))
      }
      if (!location.current.visible) notify('Reply ready')
      else if (location.current.page !== 'Learn') mark(true)
      return shown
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
  const provider = providerName(model)
  const scope = JSON.stringify([data.id, thread.id, install, model, data.sources.map((s) => s.id), refs])
  const previousBoard=thread.entries.findLastIndex((e,i)=>i<thread.current&&(!!e.tool||!!e.walkthrough)&&!e.continuation&&(!e.topicId||e.topicId===entry.topicId))
  const onBoard=(e:Entry)=>e.boardAt===thread.current&&(e.sentWork||!e.position||e.position.index===entry.work.index)
  const focusIndex=Math.max(thread.current,thread.entries.findLastIndex(e=>
    onBoard(e)&&(!e.checkIn||e.sentWork||e.help||e.parkId)&&!e.plan))
  const olderHelp=thread.entries.findLastIndex((e,i)=>e.help?.at===thread.current&&i!==thread.activeHelp&&i!==focusIndex)
  function requestWalkthrough(){
    const context=lessonContext(journal.data,sessionStart,refs)
    if(!context.focus)return
    const visible=JSON.parse(context.focus)
    delete visible.explanation
    const focus=JSON.stringify({...visible,request:'walkthrough'})
    void submit('check',undefined,{
      location:'walkthrough',focus,
      check:'Walk me through this method before I try. Show how each step works and why, using a nearby example. Keep my current problem open.'
    })
  }
  const here = stepAt(data)
  const pendingHelp = data.pendingHelp
  const hintLevel =
    here && pendingHelp && pendingHelp.thread === here.thread && pendingHelp.board === here.board && pendingHelp.step === here.step
      ? pendingHelp.hint
      : 0
  function requestHint() {
    const context = lessonContext(journal.data, sessionStart, refs)
    if (!context.focus || hintLevel >= 3) return
    const visible = JSON.parse(context.focus)
    delete visible.explanation
    const level = hintLevel + 1
    void submit('check', undefined, {
      location: 'walkthrough',
      focus: JSON.stringify({ ...visible, request: 'hint', hintLevel: level }),
      check: 'Give me a level ' + level + ' hint (of 3) for this step without revealing the answer.',
    })
  }
  const offer = !offerClosed && !busy && !thread.returnTo ? openingOffer(data, localDay()) : undefined
  function tryOne() {
    closeOffer(true)
    const text = 'Give me one fresh question on what I needed help with last time.'
    const context = lessonContext(journal.data, sessionStart, refs)
    if (!entry.tool || !context.focus) {
      void submit('send', undefined, undefined, text, 'recall')
      return
    }
    const visible = JSON.parse(context.focus)
    delete visible.explanation
    void submit('check', undefined, { location: 'walkthrough', focus: JSON.stringify({ ...visible, request: 'recall' }), check: text })
  }
  function nextExercise() {
    void submit('send', undefined, undefined, 'Give me the next exercise.', 'next')
  }
  // Seeing held material is a reveal for the step it belongs to.
  function revealAt(base: Subject, boardAt: number | undefined, index: number | undefined) {
    const current = mainThread(base)
    const board = boardAt === undefined ? undefined : current.entries[boardAt]
    if (!board?.tool || index === undefined) return base
    return recordStep(base, { thread: current.id, board: boardAt!, step: index }, 'revealed', false, localClock())
  }
  // The step whose answer this text would give away, if any.
  function spoiledStep(text: string, board: Entry | undefined) {
    const hit = board?.tool && findSpoiler(text, answerKeys(board.tool, 0))[0]
    return hit ? hit.step : undefined
  }
  function showSpoiler(index: number) {
    const live = journal.data
    const current = mainThread(live)
    const reply = current.entries[index]
    if (!reply?.spoiler) return
    const { spoiler, ...rest } = reply
    const opened = changeMain(live, {
      entries: current.entries.map((e, i) => (i === index ? { ...rest, text: spoiler } : e)),
    })
    const boardAt = reply.boardAt ?? (reply.tool ? index : undefined)
    const board = boardAt === undefined ? undefined : current.entries[boardAt]
    edit(revealAt(opened, boardAt, spoiledStep(spoiler, board) ?? reply.position?.index))
  }
  function showHeldPart(part: number) {
    if (!method?.walkthrough) return
    const live = journal.data
    const current = mainThread(live)
    const at = current.entries.indexOf(method)
    if (at < 0) return
    const steps = method.walkthrough.steps.map((s, i) => {
      if (i !== part) return s
      const { held: _held, ...open } = s
      return open
    })
    const opened = changeMain(live, {
      entries: current.entries.map((e, i) => (i === at ? { ...e, walkthrough: { ...method.walkthrough!, steps } } : e)),
    })
    const boardAt = method.boardAt ?? (method.tool ? at : undefined)
    const board = boardAt === undefined ? undefined : current.entries[boardAt]
    const shown = method.walkthrough.steps[part]!
    const index = spoiledStep(shown.how + '\n' + shown.why, board) ?? method.position?.index ?? board?.work.index
    edit(revealAt(opened, boardAt, index))
  }
  const heldPart = (() => {
    if (!walking || !method?.walkthrough) return undefined
    const part = Math.min(method.methodPart ?? 0, method.walkthrough.steps.length - 1)
    const step = method.walkthrough.steps[part]
    if (!step?.held) return undefined
    const found = spoiledStep(step.how + '\n' + step.why, method.tool ? method : entry)
    return { part, step: found === undefined ? undefined : found + 1 }
  })()
  const mainHasFigure =
    entry.tool?.kind === 'canvas' ||
    entry.tool?.kind === 'plot' ||
    entry.tool?.kind === 'ode' ||
    entry.tool?.kind === 'diagram' ||
    entry.tool?.kind === 'path'
  const demoCanvas =
    active?.help.action.kind === 'demonstrate' && active.help.action.tool.kind === 'canvas'
      ? active.help.action.tool
      : undefined
  const syncCanvas = entry.tool?.kind === 'canvas' ? entry.tool : demoCanvas
  const hasExercise =
    !!entry.tool &&
    (entry.tool.kind === 'steps' ||
      entry.tool.kind === 'quiz' ||
      entry.tool.kind === 'cards' ||
      (entry.tool.kind === 'canvas' && !!entry.tool.question))
  function validWalkthroughAt(at?: number) {
    if (at === undefined || !syncCanvas) return undefined
    const { min, max } = syncCanvas.control
    return at >= min && at <= max ? at : undefined
  }
  const activeMethodStep = walking
    ? method.walkthrough!.steps[Math.min(method.methodPart ?? 0, method.walkthrough!.steps.length - 1)]
    : undefined
  const hideSyncedStops = walking && !!method?.walkthrough?.steps.some((s) => s.at !== undefined)
  const syncedValue =
    entry.tool?.kind === 'canvas' ? entry.work.value ?? validWalkthroughAt(activeMethodStep?.at) : entry.work.value
  const syncedDemoValue =
    demoCanvas && active ? active.entry.work.value ?? validWalkthroughAt(activeMethodStep?.at) : active?.entry.work.value
  function showMethod(methodPart:number,methodClosed:boolean){
    if(!method)return
    const nextStep=!methodClosed?method.walkthrough?.steps[Math.min(methodPart,(method.walkthrough?.steps.length??1)-1)]:undefined
    const nextAt=validWalkthroughAt(nextStep?.at)
    update({entries:thread.entries.map(e=>{
      let next=e===method?{...e,methodPart,methodClosed}:e
      if(nextAt!==undefined){
        if(entry.tool?.kind==='canvas'&&e===entry)next={...next,work:{...next.work,value:nextAt}}
        else if(demoCanvas&&active&&e===active.entry)next={...next,work:{...next.work,value:nextAt}}
      }
      return next
    })})
    requestAnimationFrame(()=>{
      if(methodClosed){
        panel.current?.querySelector<HTMLElement>('.board-instruction > .math-entry textarea, .board-instruction > .math-option input:enabled')?.focus()
      }else panel.current?.querySelector('.walkthrough')?.scrollIntoView?.({block:'nearest'})
    })
  }
  const lessonLog=(
                <div
                  className={showBench?'study-log guidance-line':'study-log'}
                  tabIndex={0}
                  aria-label={showBench?'Teacher guidance':'Lesson conversation'}
                  ref={log}
                  onScroll={(e) => {
                    const node = e.currentTarget
                    following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
                  }}
                >
                  {!hasBoard && (
                    <h1>
                      <MathText>{next?.topic ?? 'Let’s plan your first lesson'}</MathText>
                    </h1>
                  )}
                  {!hasBoard&&!next&&pending<0&&<div className="starting-point">
                   <small>Finding your starting point</small>
                   <div role="group" aria-label="How to start">
                    <button disabled={busy||locked} aria-pressed={thread.approach==='explain'} onClick={()=>update({approach:'explain'})}>Explain first</button>
                    <button disabled={busy||locked} aria-pressed={thread.approach==='practice'} onClick={()=>update({approach:'practice'})}>Start with practice</button>
                   </div>
                  </div>}
                  {thread.entries.map((e, i) => {
                    if(showBench&&i!==focusIndex&&i!==pending){
                      if(e.help&&i===olderHelp)
                       return <button className="older-example" title={e.help.action.label} key={i} disabled={locked} onClick={()=>showHelp(i)}>Show again</button>
                      return null
                    }
                    if(!showBench&&e.continuation)return null
                    const candidate = e.recall ? items.get(e.recall.key) : undefined
                    const recalled = candidate?.entry.tool ? candidate : undefined
                    const file = data.sources.find((f) => 'source-' + f.id === e.recall?.key)
                    const isLiveSprite = !busy && (showBench ? i === focusIndex : i === thread.entries.length - 1)
                    return (
                      <article key={i}>
                        {!showBench&&e.question && <p className="learner"><MathText>{e.question}</MathText></p>}
                        {e.sentWork && <small className="work-snapshot">When you asked · {e.sentWork}</small>}
                        <div className={'teacher-turn' + (isLiveSprite ? ' live-sprite' : '')}>
                          <span className={'teacher-sprite' + (isLiveSprite ? ' alive' : '')} aria-hidden="true">
                            <Sparkles />
                          </span>
                          <div className="teacher-bubble">
                            {!showBench && (
                              <small className="teacher-name">
                                {e.origin === 'folder'
                                  ? 'Subject folder'
                                  : e.origin === 'local'
                                    ? 'Manywise'
                                    : modelNames[e.model ?? teacherModels[0]]}
                              </small>
                            )}
                            <p>
                              {library && thread.entries.length === 1 && e.origin === 'local' && !e.tool ? (
                                'Your teacher can use the ' +
                                (rawFiles.length === 1 ? 'file' : 'files') +
                                ' you added. What would you like to be ready for?'
                              ) : (
                                <MathText>{e.text}</MathText>
                              )}
                            </p>
                            {e.spoiler && (
                              <button className="suggestion" disabled={locked} onClick={() => showSpoiler(i)}>
                                Show anyway
                              </button>
                            )}
                            {e.parkId && data.parked?.some((p) => p.id === e.parkId) && (
                              <button className="suggestion" disabled={locked} onClick={() => edit(unpark(journal.data, e.parkId!))}>
                                Stay on this
                              </button>
                            )}
                            {chips?.entry === i &&
                              chips.items.map((chip, c) => (
                                <span className="saved-chip" key={c} role="status">
                                  <span>{chip.label}</span>
                                  {chip.undo && (
                                    <>
                                      {' · '}
                                      <button
                                        disabled={locked}
                                        onClick={() => {
                                          chip.undo!()
                                          setChips({ ...chips, items: chips.items.filter((_, k) => k !== c) })
                                        }}
                                      >
                                        Undo
                                      </button>
                                    </>
                                  )}
                                </span>
                              ))}
                            {e.visualUnavailable && (
                              <small role="status">Couldn’t show that example. Your work is unchanged.</small>
                            )}
                            {e.help && !(showBench && !mainHasFigure && thread.activeHelp === i && active && active.help.action.kind !== 'point') && (
                              <button disabled={locked} onClick={() => showHelp(i)}>
                                <BookOpen />{' '}
                                {thread.activeHelp === i && active ? 'View explanation' : 'Show again'}
                              </button>
                            )}
                            {!e.requestedMethod && i === thread.entries.length - 1 &&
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
                              e.tool && (!showBench||thread.current!==i) && (
                                <button
                                  disabled={locked}
                                  aria-pressed={thread.current === i}
                                  onClick={() => {
                                    if (thread.returnTo || e.topicId && e.topicId !== next?.id) {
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
                                <p><MathText>{e.recall.reason}</MathText></p>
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
                          </div>
                        </div>
                      </article>
                    )
                  })}
                  {offer && (
                    <article className="opening-offer">
                      <div className="teacher-turn">
                        <span className="teacher-sprite" aria-hidden="true">
                          <Sparkles />
                        </span>
                        <div className="teacher-bubble">
                          <p>{offer.text}</p>
                          <button className="suggestion" disabled={locked || !!otherTeacher || full} onClick={tryOne}>
                            Try one
                          </button>
                        </div>
                      </div>
                    </article>
                  )}
                  {busy && (
                    <article>
                      {(sending || checking) && <p className="learner"><MathText>{checking?.check ?? thread.draft}</MathText></p>}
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
                      <p className="learner"><MathText>{thread.draft}</MathText></p>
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
  )
  const pastEntries = thread.entries
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => !e.continuation)
  const teacherHistoryLog = (
    <div className="roaming-history-list">
      {pastEntries.map(({ e, i }) => (
        <article key={i} className="roaming-history-item">
          {e.question && (
            <p className="roaming-history-q">
              <MathText>{e.question}</MathText>
            </p>
          )}
          <div className="roaming-history-a">
            <p>
              <MathText>{e.text}</MathText>
            </p>
            {e.help && (
              <button disabled={locked} onClick={() => showHelp(i)}>
                <BookOpen /> {thread.activeHelp === i && active ? 'View explanation' : 'Show again'}
              </button>
            )}
          </div>
        </article>
      ))}
      {busy && (
        <article className="roaming-history-item">
          {(sending || checking) && (
            <p className="roaming-history-q">
              <MathText>{checking?.check ?? thread.draft}</MathText>
            </p>
          )}
          <TeacherStatus stage={stage} />
        </article>
      )}
    </div>
  )
  const room = (
    <main className="study-room" data-folder={folderColor(data.id)}>
      <div className="study-top">
        <button
          className="subjects-back"
          disabled={locked}
          onClick={async () => {
            if (await flush()) {
              if (!busy) working(false)
              home()
            } else {
              confirmLeave(true)
            }
          }}
        >
          <ArrowLeft /> Subjects
        </button>
        <strong title={data.name}>
          <BookOpen aria-hidden="true" />
          {data.name}
        </strong>
        <small className="save-status" data-save={status} title={saveError || undefined}>
          {root && status === 'Saved locally' ? 'Saved to folder' : status}
        </small>
        {status === 'Not saved' && (
          <button className="retry-save" onClick={() => void release(generation.current)}>
            Retry save
          </button>
        )}
        <span className="top-spacer" aria-hidden="true" />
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
        <button className="book-open" disabled={!!review} onClick={() => showBook(true)}>
          <BookOpen />Notebook
        </button>
        {thread.returnTo && (page !== 'Learn' || !showBench) && (
          <button
            className="return-work"
            disabled={locked}
            onClick={() => {
              if (busy) stop()
              restoring.current = thread.returnTo?.scroll ?? 0
              edit(returnToWork(journal.data))
              showHistory(false)
              go('Learn')
            }}
          >
            <ArrowLeft />Return to my work
          </button>
        )}
      </div>
      <p className="arrival-announce" aria-live="polite">{arrivalNote}</p>
      <div className="workspace guide-workspace">
        <SubjectNav data={data} page={page} go={go} disabled={locked}>{page==="Learn"&&showBench&&(                <div className="board-tools">
                  {!narrow&&<button className="history-switch" aria-label="Hide workbench" title="View lesson conversation" onClick={()=>changePane(false)}><PanelRight/>History</button>}
                  {narrow&&<button aria-label="Open workbench" onClick={()=>changePane(true)}>Focus board</button>}
                  {previousBoard>=0&&!thread.returnTo&&<button className="previous-board" disabled={locked} title="Return to previous activity" onClick={()=>{update({current:previousBoard});showActivity()}}>
                   <ArrowLeft/><MathText>{thread.entries[previousBoard]!.tool?.title??thread.entries[previousBoard]!.walkthrough?.title??''}</MathText>
                  </button>}
                  {entry.tool&&<PracticeMode />}
                  <span role="status" className="help-notice">
                    {active ? 'Teacher explanation available. ' + active.help.action.label : ''}
                  </span>
                  {narrow && (
                    <button
                      className="icon"
                      ref={view.backToChat}
                      title="History" aria-label="Back to chat"
                      onClick={() => changePane(false)}
                    >
                      <PanelRight />
                    </button>
                  )}
                </div>
)}</SubjectNav>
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
            viewingFile={viewingFile}
            onViewFile={setViewingFile}
            edit={edit}
            openParked={(parkId) => {
              stop()
              edit(unpark(journal.data, parkId))
              go('Learn')
              showActivity()
            }}
            showProfile={port.loadProfile ? () => showProfileView(true) : undefined}
            calibrate={() => {
              stop()
              setDrawing(false)
              edit(planOlderSubject(data))
              go('Learn')
              focusDraft.current = true
            }}
          />
        ) : (
          <section ref={view.panes} className={'guide-panes panes '+(showBench?'whiteboard':hasBoard?'chat-only':'chat-only planning')}>
              <div className="study-chat">
                {hasBoard&&!showBench&&<div className="pane-head">
                   <h1><MathText>{next?.topic??data.name}</MathText></h1>
                   <button ref={view.openDrawing} onClick={()=>changePane(true)}><PanelRight/>{narrow?'Open workbench':'Show workbench'}</button>
                </div>}
                {!showBench&&lessonLog}
                <ComposerDock
                  input={input}
                  modelLabel={modelNames[model]}
                  showBench={showBench}
                  hasBoard={hasBoard}
                  hasNext={!!next}
                  library={library}
                  rawCount={rawFiles.length}
                  unavailable={unavailable}
                  refs={refs}
                  draft={draft}
                  compose={compose}
                  locked={locked}
                  busy={busy}
                  sending={sending}
                  hasCurrentRequest={currentRequest.current}
                  full={full}
                  reviewOpen={!!review}
                  canStart={canStart}
                  otherTeacher={otherTeacher}
                  hasAnswer={hasAnswer}
                  included={included}
                  entryInput={entry.work.input}
                  includeWork={includeWork}
                  openMaterials={() => materials(null)}
                  openModel={setup}
                  submit={(mode) => void submit(mode)}
                  stop={stop}
                />
              </div>
            {(note||standaloneWalkthrough)&&showBench&&<div className="study-board" ref={panel} tabIndex={-1}>
                {thread.returnTo&&<div className="return-strip">
                  <small>Viewing from Notebook · Your current draft is saved.</small>
                  <button className="return-work" disabled={locked} onClick={()=>{
                    if(busy)stop()
                    restoring.current=thread.returnTo?.scroll??0
                    edit(returnToWork(journal.data))
                    showHistory(false);go('Learn')
                  }}><ArrowLeft/>Return to my work</button>
                </div>}
                <section className="note-board">
                  {note?<>
                    <small>Notebook</small>
                    <h1><MathText>{note.title}</MathText></h1>
                    {focusIndex!==thread.current&&<MathText>{note.body}</MathText>}
                    {lessonLog}
                    {method?.walkthrough&&<MethodGuide method={method} retry={false} busy={busy||!!otherTeacher||full}
                      shareable={canShareEntry(data,entry,refs)} provider={provider} hasExercise={false} ask={ask}
                      request={requestWalkthrough} update={showMethod} held={heldPart} showHeld={showHeldPart}/>}
                  </>:<>
                    {lessonLog}
                    <MethodGuide method={method} retry={false} busy={busy||!!otherTeacher||full}
                      shareable={canShareEntry(data,entry,refs)} provider={provider} hasExercise={false} ask={ask}
                      request={requestWalkthrough} update={showMethod} held={heldPart} showHeld={showHeldPart}/>
                  </>}
                </section>
              </div>}
            {entry.tool && showBench && (() => {
              const visualHelp = active && active.help.action.kind !== 'point' ? active : undefined
              const pointHelp = active && active.help.action.kind === 'point' ? active : undefined
              const hasSideCard = !!visualHelp || walking
              const sideIndex = visualHelp ? (thread.activeHelp ?? -1) : walking && method ? thread.entries.indexOf(method) : -1
              const responseTitle = visualHelp
                ? visualHelp.help.action.kind === 'compare'
                  ? 'Comparison'
                  : 'Visual explanation'
                : walking
                  ? 'Walkthrough'
                  : undefined
              const methodNode = (
                <MethodGuide
                  method={method}
                  retry={!!revisit}
                  busy={busy || !!otherTeacher || full}
                  shareable={canShareEntry(data, entry, refs)}
                  provider={provider}
                  hasExercise={hasExercise}
                  ask={ask}
                  request={requestWalkthrough}
                  update={showMethod}
                  held={heldPart}
                  showHeld={showHeldPart}
                />
              )
              const visualNode = visualHelp ? (
                <PrivateCopy value={!canShareHelp(data, refs)}>
                  <ExplanationView
                    key={thread.activeHelp}
                    identity={data.id + ':' + thread.id + ':help:' + thread.activeHelp}
                    help={visualHelp.help}
                    work={
                      syncedDemoValue !== visualHelp.entry.work.value
                        ? { ...visualHelp.entry.work, value: syncedDemoValue }
                        : visualHelp.entry.work
                    }
                    change={editHelp}
                    vary={(n) => editHelp({}, n)}
                    point={demoCanvas ? activeMethodStep?.target : undefined}
                    mark={demoCanvas ? activeMethodStep?.mark : undefined}
                    hideStops={demoCanvas ? hideSyncedStops : undefined}
                    expanded={expandVisual}
                    toggleExpand={() => setExpandVisual((v) => !v)}
                    includeAnswer={
                      visualHelp.entry.work.input.trim() &&
                      !draft.includes('My example answer: ' + visualHelp.entry.work.input)
                        ? () => includeWork('My example answer: ' + visualHelp.entry.work.input)
                        : undefined
                    }
                    dismiss={dismissHelp}
                    ask={ask}
                  />
                </PrivateCopy>
              ) : undefined
              const pointNode = pointHelp ? (
                <PrivateCopy value={!canShareHelp(data, refs)}>
                  <ExplanationView
                    key={thread.activeHelp}
                    identity={data.id + ':' + thread.id + ':help:' + thread.activeHelp}
                    help={pointHelp.help}
                    work={pointHelp.entry.work}
                    change={editHelp}
                    vary={(n) => editHelp({}, n)}
                    dismiss={dismissHelp}
                    ask={ask}
                  />
                </PrivateCopy>
              ) : undefined
              const responseCard = hasSideCard ? (
                <fieldset disabled={locked}>
                  {visualNode}
                  {walking && methodNode}
                </fieldset>
              ) : undefined
              const teacherStage = (
                <>
                  {lessonLog}
                  {pointNode}
                </>
              )
              const hasTeacher =
                busy ||
                !!offer ||
                !!pointNode ||
                !!thread.entries[focusIndex]?.text ||
                olderHelp >= 0 ||
                pending >= 0 ||
                !!error ||
                unavailable > 0
              const returnBanner = thread.returnTo ? (
                <div className="return-strip">
                  <small>Viewing from Notebook · Your current draft is saved.</small>
                  <button
                    className="return-work"
                    disabled={locked}
                    onClick={() => {
                      if (busy) stop()
                      restoring.current = thread.returnTo?.scroll ?? 0
                      edit(returnToWork(journal.data))
                      showHistory(false)
                      go('Learn')
                    }}
                  >
                    <ArrowLeft />
                    Return to my work
                  </button>
                </div>
              ) : undefined
              return (
                <SpatialBoard
                  boardKey={thread.id + ':' + thread.current}
                  boardRef={panel}
                  hasIntrinsicFigure={mainHasFigure}
                  expanded={hasSideCard && expandVisual}
                  busy={busy}
                  pointing={!!pointHelp}
                  pointKey={pointHelp ? String(pointHelp.help.action.kind === 'point' ? pointHelp.help.action.target : '') + ':' + thread.activeHelp : undefined}
                  hasTeacherContent={hasTeacher}
                  teacherContent={teacherStage}
                  teacherHistory={teacherHistoryLog}
                  messageCount={pastEntries.length}
                  response={responseCard}
                  responseTitle={responseTitle}
                  returnStrip={returnBanner}
                  arrival={
                    busy
                      ? undefined
                      : (arrivals.find((a) => a.key === boardKey(thread.id, thread.current)) ??
                        (sideIndex >= 0 ? arrivals.find((a) => a.key === sideKey(thread.id, sideIndex)) : undefined))
                  }
                  arrived={(key) => setArrivals((waiting) => waiting.filter((a) => a.key !== key))}
                  problem={
                    <fieldset disabled={locked}>
                      <PrivateCopy value={!canShareEntry(data, entry, refs)}>
                        <MathBench
                          spatial
                          separateWalkthrough
                          key={thread.id + ':' + thread.current}
                          identity={data.id + ':' + thread.id + ':' + thread.current}
                          walking={walking}
                          hideStops={hideSyncedStops}
                          savedCheck={(() => {
                            const ans = entry.work.input.trim()
                            if (!ans) return undefined
                            const match = thread.entries.findLast(
                              (e) =>
                                e.checkIn &&
                                e.boardAt === thread.current &&
                                e.position?.index === entry.work.index &&
                                !e.sentWork &&
                                e.question.endsWith('\nMy answer: ' + ans),
                            )
                            return match
                              ? { message: match.text, advance: match.followUp === 'continue' }
                              : undefined
                          })()}
                          method={!walking ? methodNode : undefined}
                          cue={thread.entries[focusIndex]?.text}
                          topic={(() => {
                            if (!entry.topicId || !data.journey) return undefined
                            const idx = data.journey.steps.findIndex((s) => s.id === entry.topicId)
                            if (idx < 0) return undefined
                            const step = data.journey.steps[idx]!
                            return data.journey.steps.length > 1
                              ? 'Path ' + (idx + 1) + ' of ' + data.journey.steps.length + ' · ' + step.topic
                              : step.topic
                          })()}
                          tool={entry.tool}
                          work={syncedValue !== entry.work.value ? { ...entry.work, value: syncedValue } : entry.work}
                          change={(patch) => {
                            closeOffer(true)
                            const live = journal.data
                            const current = mainThread(live)
                            const board = current.entries[current.current]!
                            const changed = changeMain(live, {
                              entries: current.entries.map((e, i) =>
                                i === current.current ? { ...e, work: { ...e.work, ...patch } } : e,
                              ),
                            })
                            // Only the learner choosing to see this step counts, not navigating back to one.
                            const revealed =
                              patch.shown === true &&
                              !board.work.shown &&
                              (patch.index === undefined || patch.index === board.work.index)
                            edit(revealed ? revealAt(changed, current.current, board.work.index) : changed)
                          }}
                          hint={hasExercise && !thread.returnTo ? { level: hintLevel, request: requestHint } : undefined}
                          nextExercise={!thread.returnTo ? nextExercise : undefined}
                          ask={ask}
                          diagramVisit={diagramVisit}
                          point={
                            pointHelp?.help.action.kind === 'point'
                              ? pointHelp.help.action.target
                              : entry.tool.kind === 'canvas'
                                ? activeMethodStep?.target
                                : undefined
                          }
                          mark={
                            pointHelp?.help.action.kind === 'point'
                              ? pointHelp.help.action.mark
                              : entry.tool.kind === 'canvas'
                                ? activeMethodStep?.mark
                                : undefined
                          }
                        />
                      </PrivateCopy>
                    </fieldset>
                  }
                />
              )
            })()}
          </section>
        )}
      </div>
      {profileView && <ProfileView port={port} close={() => showProfileView(false)} changed={setProfile} />}
      {book&&<Notebook data={data} busy={busy} close={()=>showBook(false)}
       write={(ti,i,annotation)=>edit({threads:journal.data.threads.map((t,j)=>j!==ti?t:{...t,entries:t.entries.map((e,k)=>k===i?{...e,annotation}:e)})})}
       open={(ti,i)=>{
        const changed=continueBoard(journal.data,ti,i,panel.current?.scrollTop??0)
        showBook(false)
        if(changed===journal.data){fail('This reference could not be reopened. Your board is unchanged.');return}
        edit(changed);go('Learn');showActivity()
       }}/>}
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
          viewFile={(file) => {
            materials(undefined)
            setViewingFile(file)
            visit('Artifacts')
          }}
          close={() => {
            materials(undefined)
            if (page === 'Learn') focusDraft.current = true
          }}
        />
      )}
      {leaveUnsaved && (
        <Modal title="Couldn’t save recent changes" close={() => confirmLeave(false)}>
          <p>{saveError || 'Your latest edit couldn’t be saved yet.'}</p>
          <div className="study-line">
            <button
              className="primary"
              onClick={async () => {
                if (await flush()) {
                  confirmLeave(false)
                  if (!busy) working(false)
                  home()
                }
              }}
            >
              Retry save
            </button>
            <button
              onClick={() => {
                confirmLeave(false)
                if (!busy) working(false)
                home()
              }}
            >
              Leave without saving
            </button>
          </div>
        </Modal>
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
            {review.share.brief ? ' · your learning record' : ''}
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
      provider={provider}
      busy={busy}
      stop={stop}
      send={(request) => submit('check', undefined, request)}
      recordLocal={(request, guided) => {
        if (request.location !== 'exercise' || !request.local) return
        const live = journal.data
        const current = mainThread(live)
        const at = stepAt(live)
        if (!at || current.entries.length >= 500) return
        const board = current.entries[current.current]!
        const { index, value, node, params, sample, tail } = board.work
        const matched = request.local.matches
        // One record per distinct submitted answer, so repeated Enter isn't a new attempt.
        const attempt = [at.thread, at.board, at.step, board.work.input.trim(), matched].join('|')
        if (lastLocal.current === attempt) return
        const already = matched && current.entries.findLast(
          (e) =>
            e.checkIn &&
            e.boardAt === current.current &&
            e.position?.index === index &&
            !e.sentWork &&
            e.question === request.check &&
            e.followUp === 'continue',
        )
        if (already) return
        lastLocal.current = attempt
        const recorded = recordStep(live, at, matched ? 'match' : 'mismatch', true, localClock())
        if (!guided || !matched) {
          edit(recorded)
          return
        }
        const record: Entry = {
          checkIn: true,
          followUp: 'continue',
          boardAt: current.current,
          position: { index, value, node, params, sample, tail },
          question: request.check,
          text: request.local.message,
          work: blankWork,
          origin: 'local',
          refs: [],
          topicId: current.returnTo ? board.topicId : guidance(live).next?.id,
        }
        const thread = mainThread(recorded)
        edit(changeMain(recorded, { entries: [...thread.entries, record] }))
      }}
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
