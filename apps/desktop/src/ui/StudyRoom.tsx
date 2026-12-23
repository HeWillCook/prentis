import { folderColor } from './folderColor'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import {
  ArrowLeft,
  BookOpen,
  PanelRight,
  Sparkles,
  Square,
} from 'lucide-react'
import { BeatView, type BeatBankBlock, type BeatBankOutcome } from './BeatView'
import { ComposerDock } from './ComposerDock'
import { ModuleTile } from './ModuleTile'
import { ChatBubble, ModuleChat } from './ModuleChat'
import { TeacherStatus } from './TeacherStatus'
import { TiledWorkspace, type PulseTarget } from './TiledWorkspace'
import { SurfaceBoundary } from './SurfaceBoundary'
import { SittingBoundary, SittingFallback } from './SittingBoundary'
import type { InterviewEdit, InterviewRetryRef, InterviewSend } from './interviewActions'
import './whiteboard.css'
import { useWorkbenchView } from './useWorkbenchView'
import { SubjectTabs, ProposalView, ReviewItem, type Page } from './SubjectViews'
import type { DraftOffer } from './Overview'
import {
  continueBoard,returnToWork,currentMethod,retries,
  advancePath,
  finishTurn,
  learnerBrief,
  applyProfile,
  openingOffer,
  openKeyDispute,
  resolveKeyDispute,
  unpark,
  recordBeatEvidence,
  evidenceTaskId,
  clearBoardPendingHelp,
  recordStep,
  openBankModule,
  interviewEnabled,
  pinBankEntry,
  keepDetourOnDesk,
  stepAt,
  noteHelp,
  activeExplanation,
  activeSitting,
  examDate,
  subjectItems,
  examItems,
  answer as answerSitting,
  abandon as abandonSitting,
  fitsWork,
  flag as flagSitting,
  submit as submitSitting,
  toggleSittingClock,
  sittingAllows,
  canShareEntry,
  steerQuestion,
  acceptPlan,
  guidance,
  mainThread,
  planOlderSubject,
  changeMain,
  subjectHistory,
  keepSlipDraft,
  notNowSlipDraft,
  neverSuggestSlip,
  loadToday,
  type TodayPlan,
  type TodayReturn,
  type SavedItem,
  type WatchForDraft,
  type KeyDisputeResult,
  localEntry,
  localAnswer,
  parseLesson,
  parseFiling,
  lessonContext,
  lessonShare,
  firstLessonRequest,
  type Checkpoint,
  ensureWorkspace,
  setDeskSplit,
  openModule,
  closeModule,
  deleteModule,
  focusModule,
  updateModuleWork,
  updateModulePart,
  updateModuleCompanionWork,
  updateModuleDocument,
  dismissModuleIntro,
  revealModuleIntroSpoiler,
  dismissModuleNote,
  revealModuleNoteSpoiler,
  openDocumentSource,
  createActivityModule,
  addModule,
  describeModuleFocus,
  canShareModule,
  addChatMessage,
  chatAbout,
  chatFocus,
  holdBackText,
  revealChatSpoiler,
  beatSummary,
  isBeatComplete,
  nextCheckpointBlock,
  isPracticeCopy,
  isBankModule,
  saveModule,
  savedFor,
  savedItems,
  openSaved,
  renameSaved,
  removeSaved,
  suggestSavedName,
  parseSlash,
  commands,
  commandsFor,
  quickItems,
  searchWithPage,
  searchBank,
  findMentions,
  lookupCountsAsHelp,
  setPacks,
  setAccess,
  accessData,
  accessTypeScale,
  type Access,
  updateContract,
  confirmBankEntry,
  addBankEntry,
  bankBodyKeys,
  findBankDuplicate,
  saveSheet,
  addDays,
  recordReviewResult,
  deferReview,
  holdReview,
  type ReviewAttempt,
  type ReviewItem as ServedReviewItem,
  type Command,
  type CommandId,
  type PaletteScope,
  type QuickItem,
  type Refusal,
  type ChangeItem,
  changedSince,
} from '../app'
import {
  blankWork,
  workMatchesTool,
  modelNames,
  providerName,
  teacherModels,
  type BankEntry,
  type TeacherModel,
  type Entry,
  type Install,
  type Reference,
  type SavedHelp,
  type StoredMaterial,
  type Work,
  type WorkspaceModule,
  type Share,
  type StudioPort,
  type StudyThread,
  type Subject,
  type LearnerProfile,
  emptyProfile,
  type PackId,
  type ClassContract,
} from '../contracts'
import { answerKeys, findSpoiler } from '../teaching-tools'
import { localClock, localDay } from './clock'
import { isMac } from './platform'
import type { ContractSaveOutcome } from './ContractSettings'
import { useBankState, type SuggestionOffer } from './useBankState'
import './access.css'
import { Modal } from './StudySetup'
import { laneModel, teacherTrouble, TeacherSwitch, type RoomTeacher, type TeacherTrouble } from './TeacherSwitch'
import { anotherWay } from './anotherWay'
import { PracticeSession, PracticeMode, PrivateCopy } from './Practice'
import { MathBench, MathText } from './MathBench'
import { useSubject } from './useSubject'
import { useReadingFocus } from './useReadingFocus'
import { AccessScaleProvider } from './accessScale'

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
  // The learner's teacher choice per feature (ADR 15). Absent, every request uses `model`.
  teacher?: RoomTeacher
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

const walkthroughAsk =
  'Walk me through this method before I try. Show how each step works and why, using a nearby example. Keep my current problem open.'
const hintAsk = (level: number) => 'Give me a level ' + level + ' hint (of 3) for this step without revealing the answer.'

// The exam sheet is its own lazy chunk: the Bank, MathText and print styles are already
// loaded, but a learner who never opens it never pays for its panel.
const InterviewPack = lazy(() => import('./InterviewPack').then((module) => ({ default: module.InterviewPack })))
const SittingSetup = lazy(() => import('./SittingSetup').then(m => ({ default: m.SittingSetup })))
const SittingReview = lazy(() => import('./SittingReview').then(m => ({ default: m.SittingReview })))
const MixedPractice = lazy(() => import('./MixedPractice').then(m => ({ default: m.MixedPractice })))
const PracticeExam = lazy(() => import('./PracticeExam').then(m => ({ default: m.PracticeExam })))
const SubjectExport = lazy(() => import('./SubjectExport').then(m => ({ default: m.SubjectExport })))
const SittingSurface = lazy(() =>
  import('./SittingSurface').then((module) => ({ default: module.SittingSurface })),
)
const SheetPanel = lazy(() => import('./SheetPanel').then((module) => ({ default: module.SheetPanel })))
// The Practice card is its own lazy chunk for the same reason: a subject with nothing due
// never loads the queue's card.
const PracticeCard = lazy(() => import('./PracticeCard').then((module) => ({ default: module.PracticeCard })))
// Today is lazy for the same reason: the card itself is only fetched on an empty desk or from
// /today. The ranking is its own lazy chunk too, requested when a room mounts so Progress's
// line and the card share one loaded module without the initial bundle paying for it.
const TodayCard = lazy(() => import('./TodayCard').then((module) => ({ default: module.TodayCard })))

// Surfaces a learner opens on purpose: settings, the bank's lookup card, the folder panel,
// Library, Progress and the command palette. None is needed for the first paint, so each fetches its
// own chunk on the keystroke or click that opens it. Contract and access settings ride with
// subject settings, and SaveDialog shares the palette's chunk.
const SubjectSettings = lazy(() => import('./SubjectSettings').then((module) => ({ default: module.SubjectSettings })))
const SubjectProgress = lazy(() => import('./SubjectProgress').then((module) => ({ default: module.SubjectProgress })))
const SubjectLibrary = lazy(() => import('./SubjectLibrary').then((module) => ({ default: module.SubjectLibrary })))
const BankLookup = lazy(() => import('./BankLookup').then((module) => ({ default: module.BankLookup })))
const DeskBankModule = lazy(() => import('./BankModule').then((module) => ({ default: module.BankModule })))
const loadBankAnswer = () =>
  import('./BankAnswer').then((module) => ({ default: module.BankAnswer }))
const BankAnswer = lazy(loadBankAnswer)
const SuggestionOfferSlot = lazy(() => import('./SuggestionOfferSlot').then((module) => ({ default: module.SuggestionOfferSlot })))
const Sources = lazy(() => import('./Sources').then((module) => ({ default: module.Sources })))
const CommandPalette = lazy(() => import('./CommandPalette').then((module) => ({ default: module.CommandPalette })))
const SaveDialog = lazy(() => import('./CommandPalette').then((module) => ({ default: module.SaveDialog })))
const ProfileView = lazy(() => import('./ProfileView').then((module) => ({ default: module.ProfileView })))
const SubjectFolder = lazy(() => import('./SubjectFolder').then((module) => ({ default: module.SubjectFolder })))
const FileViewer = lazy(() => import('./FileViewer').then((module) => ({ default: module.FileViewer })))
const MethodGuide = lazy(() => import('./MethodGuide').then((module) => ({ default: module.MethodGuide })))
// The earlier-explanation viewer is only needed when a past reply is reopened.
const ExplanationView = lazy(() => import('./Explanation').then((module) => ({ default: module.ExplanationView })))
const ReferenceView = lazy(() => import('./ReferenceView').then((module) => ({ default: module.ReferenceView })))

// ⌘K and ⌘, should paint their first field in the frame of the keypress, not the one after a
// chunk lands, so warm those chunks while the desk is idle. The network cost is on the idle
// path; a learner who never presses the keys still pays nothing for the code itself.
let warmed = false
function warmOpenedSurfaces() {
  if (warmed) return
  warmed = true
  const warm = () =>
    void Promise.all([
      import('./CommandPalette'),
      import('./BankLookup'),
      import('./BankModule'),
      loadBankAnswer(),
      import('./SuggestionOfferSlot'),
      import('./SubjectSettings'),
      import('./SubjectProgress'),
      import('./SubjectLibrary'),
    ])
  if ('requestIdleCallback' in window) window.requestIdleCallback(() => void warm())
  else setTimeout(warm, 0)
}

// What a turn says for assistive technology: its labels in order, then where Undo lives,
// but only when some change actually has an Undo to find.
export function changesNote(items: { label: string; undo?: () => void }[]): string {
  if (!items.length) return ''
  return items.map((c) => c.label).join('. ') + (items.some((c) => c.undo) ? '. Undo is in History.' : '')
}

// A chip's Undo asks the change first: when the record has moved past it, the refusal
// is announced, kept visibly with the chip, and the chip stays instead of vanishing with
// nothing undone.
export type SavedChip = {
  historyLabel?: string
  label: string
  undo?: () => void
  refusal?: (data: Subject) => Refusal | undefined
  item?: ChangeItem
  /** Why this chip's last Undo was refused, shown in place beside the chip. */
  error?: string
}
type LoggedChip = SavedChip & { id: string }

export type LibrarySection = 'all' | 'files' | 'notes' | 'bank' | 'saved' | 'history'
export function undoChip(chip: SavedChip, data: Subject, announce: (note: string) => void): boolean {
  if (!chip.undo) return true
  const refusal = chip.refusal?.(data) ?? (chip.item ? changedSince(chip.item, data) : undefined)
  if (refusal) {
    announce(refusal)
    return false
  }
  chip.undo()
  return true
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
  teacher,
  setup,
  home,
}: Props) {
  const { data, edit, flush, status, saveError, journal, addFiles, organize } = useSubject(initial, port, saves)
  const roomRoot = useRef<HTMLElement>(null)
  const boardScroll = useRef(0)
  const typeScale = accessTypeScale(data.access)
  // Text size is one factor on the document root, set before paint so every rem-sized
  // surface and the layout-reading JS scale agree on the first frame.
  // A hidden room (one kept mounted while its reply finishes) never owns the root: only the
  // visible room does, and it claims it again each time it is shown.
  useLayoutEffect(() => {
    if (!visible) return
    const root = document.documentElement
    if (typeScale === 1) root.style.removeProperty('--access-type')
    else root.style.setProperty('--access-type', String(typeScale))
    return () => {
      root.style.removeProperty('--access-type')
    }
  }, [typeScale, visible])
  useReadingFocus(roomRoot, visible && data.access?.lineFocus === true)
  // Dev-only review harness: loaded lazily so production never carries its code or content.
  const [visualCheckModule, setVisualCheckModule] = useState<typeof import('./VisualCheck')>()
  useEffect(() => {
    if (import.meta.env.DEV) {
      let active = true
      void import('./VisualCheck').then(
        (module) => {
          if (active) setVisualCheckModule(() => module)
        },
        () => {},
      )
      return () => {
        active = false
      }
    }
  }, [])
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
  const [progressFocus, setProgressFocus] = useState<{ kind: 'ledger' | 'watch'; nonce: number }>()
  // One offer per session, across Today and Progress: the first watch-for draft shown is the
  // session's offer, and a later class waits for the next session. Session-only: a reload
  // offers the next class again.
  const [sessionOffer, markOffer] = useState<DraftOffer['slip']>()
  const [topic, pick] = useState<string>()
  const [item, open] = useState<SavedItem>()
  const entry = thread.entries[thread.current]!
  // Confirmed bank entries by id: a thread full of cards reads each live entry once per
  // render instead of scanning the bank for every card.
  const confirmedBank = useMemo(
    () => new Map((data.bank ?? []).filter((item) => item.status === 'confirmed').map((item) => [item.id, item])),
    [data.bank],
  )
  const view = useWorkbenchView({ inLesson: visible && page === 'Learn', guided: !!entry.tool })
  const { narrow, setDrawing, reveal } = view
  const [librarySection, setLibrarySection] = useState<LibrarySection>('all')
  const [subjectSettings,showSubjectSettings]=useState(false)
  const [exporting, showExport] = useState(false)
  const [interview, setInterview] = useState<{ retry?: InterviewRetryRef; brief?: string }>()
  const interviewRequest = useRef(false)
  const [exam, showExam] = useState<{ mode: 'mix' | 'sit' | 'blind' | 'paper'; size?: number; name?: string; itemIds?: string[] }>()
  const closeExam = () => showExam(undefined)
  const [sheetOpen, showSheet] = useState<{ topic?: string }>()
  // The Practice card takes the desk while open. It is local: opening or answering it never
  // messages the teacher.
  const [practiceOpen, showPractice] = useState(false)
  // A bank entry read beside the card's answer field, with whether it counts as help.
  const [practiceLookup, setPracticeLookup] = useState<{
    entry: BankEntry
    countsAsHelp: boolean
    at?: { top: number; left: number }
  }>()
  // The lookup belongs to the card's open attempt. Leaving the card by any route drops it,
  // so the next visit never marks its first item with a reference nobody read.
  useEffect(() => {
    if (!practiceOpen || page !== 'Learn') setPracticeLookup(undefined)
  }, [practiceOpen, page])
  const [palette, showPalette] = useState<PaletteScope>()
  // The words after /f, so the bank opens already searching.
  const [paletteQuery, setPaletteQuery] = useState('')
  // A bank entry read beside an answer. `countsAsHelp` is decided once, when it is opened.
  const [lookup, setLookup] = useState<{
    entry: BankEntry
    countsAsHelp: boolean
    at?: { top: number; left: number }
    /** The Beat block whose answer field read it, so only that attempt carries the reference. */
    block?: string
  }>()
  const bankLookupId = useId()
  // Local answers that counted as help, named by the entry and words that asked for them and
  // keeping the one checkpoint each counted for. Session-only: a reload does not re-claim it.
  const countedAnswers = useRef(new Map<string, string>())
  const answerTarget = useRef<HTMLElement | null>(null)
  const [naming, nameCard] = useState<{ moduleId: string; savedId?: string; suggested: string }>()
  const [history,showHistory]=useState(false)
  const [maximizedId, setMaximizedId] = useState<string>()
  // What the learner just asked for must be on screen, so a different maximized tile steps aside.
  const showTiles = (ids: (string | undefined)[]) =>
    setMaximizedId((current) => (current && ids.some((id) => id && id !== current) ? undefined : current))
  const [tileArrivals, setTileArrivals] = useState<string[]>([])
  // Teacher proposals from the latest turn, shown inline on that reply and left as
  // suggestions if the learner chooses Not now. The offer belongs to the reply object
  // itself, not an array index, and which rows were put off lives in the Bank state so
  // switching between the desk, the chat log and History never resets it.
  const [suggestionOffer, setSuggestionOffer] = useState<SuggestionOffer>()
  // The visible room owns all Bank state: operations, exact Undo tokens, reveal nonce,
  // and the inline offer's dismissed rows. Plain props go down; nothing is global.
  const bankState = useBankState({
    data,
    live: () => journal.data,
    edit,
    go,
    showTiles,
    setTileArrivals,
    showHistory,
    record: (next, change) => recordSaved(thread.current, next, change),
    pushChip,
    say,
    noteOrigin: noteBankOrigin,
    reveal,
  })
  // Where focus was before the Bank module opened, so closing it returns there.
  const bankReturnFocus = useRef<HTMLElement | null>(null)
  // The card the Bank module was opened from, when it was a live Beat tile.
  const bankOriginModuleId = useRef<string | null>(null)
  function rememberBankReturnFocus() {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.isConnected && !active.closest('.bank-module')) {
      bankReturnFocus.current = active
    }
  }
  function restoreBankReturnFocus() {
    const target = bankReturnFocus.current
    bankReturnFocus.current = null
    window.setTimeout(() => {
      if (target?.isConnected) {
        target.focus({ preventScroll: true })
        return
      }
      // The Library row that opened the Bank is gone now; land on the board's main
      // heading when there is one, else the composer, rather than losing focus.
      const heading = roomRoot.current?.querySelector<HTMLElement>('.study-board h1, .pane-head h1')
      if (heading) {
        heading.focus({ preventScroll: true })
        return
      }
      roomRoot.current?.querySelector<HTMLElement>('textarea[aria-label="Ask the teacher"]')?.focus({ preventScroll: true })
    }, 0)
  }
  // Remember the last control focused outside the Bank module, whether that was the
  // composer, a Beat block, or anything else, so Escape returns there.
  useEffect(() => {
    const track = (event: FocusEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && !target.closest('.bank-module')) {
        bankReturnFocus.current = target
        const tileId = target.closest('[data-tile-id]')?.getAttribute('data-tile-id')
        if (tileId) bankOriginModuleId.current = tileId
      }
    }
    document.addEventListener('focusin', track)
    return () => document.removeEventListener('focusin', track)
  }, [])
  // Reference help is recorded once per live Beat attempt, and only when a confirmed entry
  // is actually opened in the Bank or Library while a Beat attempt has a checkpoint open.
  // Reading again after the attempt spent or cleared its help counts for the new attempt.
  function bankEntryRead(entry: BankEntry) {
    if (entry.status !== 'confirmed') return
    const live = journal.data
    if (!lookupCountsAsHelp(entry, live.sheet?.entryIds ?? [])) return
    const attempt = openBeatAttemptForReference(live)
    if (!attempt) return
    const pending = live.pendingHelp
    if (
      pending &&
      pending.reference === true &&
      pending.block === attempt.block &&
      pending.thread === attempt.at.thread &&
      pending.board === attempt.at.board &&
      pending.step === attempt.at.step
    )
      return
    edit(noteHelp(live, attempt.at, 'reference', { block: attempt.block }))
  }
  const [replyLanded, setReplyLanded] = useState(false)
  const [pulse, setPulse] = useState<PulseTarget>()
  const [askOpenId, setAskOpenId] = useState<string | null>(null)
  const [askDrafts, setAskDrafts] = useState<Record<string, string>>({})
  // Module chats: what each question is about, the answer streaming in, and the one chat answering.
  const [chatAbouts, setChatAbouts] = useState<Record<string, string | undefined>>({})
  const [chatStream, setChatStream] = useState<Record<string, string>>({})
  const [chatBusyId, setChatBusyId] = useState<string | null>(null)
  const [chatErrors, setChatErrors] = useState<Record<string, string>>({})
  const [chatTrouble, setChatTrouble] = useState<Record<string, TeacherTrouble | undefined>>({})
  const chatBubbles = useRef<Map<string, HTMLButtonElement | null>>(new Map())
  const openChat = (moduleId: string, prefix?: string) => {
    setAskOpenId(moduleId)
    if (prefix !== undefined) setChatAbouts((a) => ({ ...a, [moduleId]: chatAbout(prefix) }))
  }
  const [busyModuleId, setBusyModuleId] = useState<string | null>(null)
  const [tileUndo, setTileUndo] = useState<Record<string, { label: string; undo: () => void }>>({})
  const [arrivalNote, announceArrival] = useState('')
  // A bank answer arrives where a reply would; this region is already mounted, so it speaks.
  const [bankNote, announceBank] = useState('')
  // Saved changes are named for assistive technology; their Undo lives in History.
  const [changeNote, announceChanges] = useState('')
  const sayChanges = (items: { label: string; undo?: () => void }[]) => announceChanges(changesNote(items))
  // One saved change is one History chip on the turn it belongs to, announced once.
  function pushChip(item: SavedChip | SavedChip[], entry = thread.current): LoggedChip[] {
    const items = Array.isArray(item) ? item : [item]
    const logged = items.map((change) => ({ ...change, id: 'change-' + (++changeSeq.current) }))
    setChips((prev) => {
      if (!logged.length) return prev?.entry === entry ? prev : { entry, items: [] }
      return { entry, items: [...(prev?.entry === entry ? prev.items : []), ...logged] }
    })
    if (logged.length) {
      setChangeLog((prev) => [...prev, ...logged])
      sayChanges(items)
    }
    return logged
  }
  // Undo is one operation whether pressed on the chat chip or in Library → History: both
  // places lose the chip together, and a change can only be undone once.
  function undoLoggedChange(id: string) {
    if (undoneChanges.current.has(id)) return
    const item = changeLog.find((change) => change.id === id)
    if (!item) return
    if (undoChip(item, journal.data, announceChanges)) {
      undoneChanges.current.add(id)
      setChangeLog((prev) => prev.filter((change) => change.id !== id))
      setChips((prev) =>
        prev ? { ...prev, items: prev.items.filter((change) => change.id !== id) } : prev,
      )
      return
    }
    const reason = item.refusal?.(journal.data) ?? (item.item ? changedSince(item.item, journal.data) : undefined)
    if (!reason) return
    setChips((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((chip) => (chip.id === id ? { ...chip, error: reason } : chip)),
          }
        : prev,
    )
  }
  // A key dispute is a saved change like parking: a chip in History, announced once, with an
  // Undo that changes only that one dispute entry.
  function saveKeyDispute(entry: number, result: KeyDisputeResult) {
    const saved = result.saved
    if (!saved?.undo) return
    const undo = saved.undo
    edit(result.data)
    const item = {
      label: saved.label,
      ...(saved.refusal ? { refusal: saved.refusal } : {}),
      ...(saved.item ? { item: saved.item } : {}),
      undo: () => {
        // A claim settled since was withdrawn or corrected; its old Undo must say so, never
        // un-correct a key.
        const refusal = saved.refusal?.(journal.data)
        if (refusal) {
          announceChanges(refusal)
          return
        }
        edit(undo(journal.data))
      },
    }
    pushChip(item, entry)
  }
  // Withdrawing from Progress carries the same saved change as withdrawing on the block.
  function withdrawKeyDispute(disputeId: string) {
    const open = journal.data.keyDisputes?.some((d) => d.id === disputeId && !d.resolution)
    if (!open) return
    saveKeyDispute(thread.current, resolveKeyDispute(journal.data, disputeId, 'key-stands', 'learner', localClock()))
  }
  // Choosing packs is a learner act with a saved change and Undo in History, like parking.
  function savePacks(packs: PackId[] | undefined) {
    const result = setPacks(journal.data, packs, localClock())
    const change = result.saved
    if (!change) return
    const undo = change.undo
    edit(result.data)
    const item = {
      label: change.label,
      ...(change.refusal ? { refusal: change.refusal } : {}),
      ...(change.item ? { item: change.item } : {}),
      ...(undo ? { undo: () => edit(undo(journal.data)) } : {}),
    }
    pushChip(item)
  }
  // Accessibility belongs to this subject like packs: one saved change, Undo in History,
  // and it never reaches the teacher payload. `false` tells the panel nothing changed.
  function saveAccess(access: Access | undefined): boolean {
    const result = setAccess(journal.data, access)
    const change = result.saved
    if (!change) return false
    const undo = change.undo
    edit(result.data)
    const item = {
      label: change.label,
      ...(change.refusal ? { refusal: change.refusal } : {}),
      ...(change.item ? { item: change.item } : {}),
      ...(undo ? { undo: () => edit(undo(journal.data)) } : {}),
    }
    pushChip(item)
    return true
  }
  // The contract editor saves the learner's whole contract, so a removed convention
  // stays removed. Like packs, it is one saved change with Undo in History. A save that
  // kept nothing says so, so the panel never claims a change the room did not make.
  function saveContract(contract: Omit<ClassContract, 'updatedAt'>): ContractSaveOutcome {
    const result = updateContract(journal.data, { replace: contract }, localClock(), 'learner')
    if (result.reason) return { refusal: result.reason, changed: false }
    const change = result.saved
    if (!change) return { changed: false }
    const undo = change.undo
    edit(result.data)
    const item = {
      label: change.label,
      ...(change.item ? { item: change.item } : {}),
      ...(change.refusal ? { refusal: change.refusal } : {}),
      ...(undo
        ? {
            undo: () => {
              const refusal = change.refusal?.(journal.data)
              if (refusal) {
                announceChanges(refusal)
                return
              }
              edit(undo(journal.data))
            },
          }
        : {}),
    }
    pushChip(item)
    return { changed: true }
  }
  // A formula or table block kept from the card. The learner's add is the keep, so the
  // entry is confirmed, records no evidence, and the card's pin still happens either way.
  //
  // The stored fields and the dedupe query are the same shape, so the button can ask the
  // live bank the question Add to bank will ask. Titles only count when the block wrote one.
  function bankBlockFields(block: BeatBankBlock) {
    return {
      kind: block.kind,
      title: block.title.trim().slice(0, 120) || 'Untitled',
      body: block.body.trim().slice(0, 4000),
      ...(block.baseBody ? { baseBody: block.baseBody.trim().slice(0, 4000) } : {}),
      titleAuthored: block.titleAuthored,
    }
  }
  function blockIsBanked(block: BeatBankBlock): boolean {
    const { kind, title, body, baseBody, titleAuthored } = bankBlockFields(block)
    const bank = journal.data.bank ?? []
    if (!findBankDuplicate(bank, { kind, title, body, titleAuthored, ...(baseBody ? { baseBody } : {}) })) return false
    // "In your bank" is about this card itself, so the stored entry must hold the same fact
    // this block would store. Older entries kept as just the bare formula still match, and
    // a bare card meets an older captioned entry either way round. A fact kept under another
    // name is the same fact, and Add to bank says so rather than claiming this card is kept.
    const blockKeys = new Set(
      [body, ...(baseBody ? [baseBody] : [])].flatMap((value) => bankBodyKeys(value, kind)),
    )
    return bank.some(
      (entry) => entry.title === title && bankBodyKeys(entry.body, entry.kind).some((key) => blockKeys.has(key)),
    )
  }
  function addBlockToBank(
    block: BeatBankBlock,
    mod: WorkspaceModule,
  ): { data: Subject; outcome: BeatBankOutcome; entryId?: string } {
    const live = journal.data
    const { kind, title, body, baseBody, titleAuthored } = bankBlockFields(block)
    const duplicate = findBankDuplicate(live.bank ?? [], {
      kind,
      title,
      body,
      titleAuthored,
      ...(baseBody ? { baseBody } : {}),
    })
    if (duplicate) {
      if (duplicate.status !== 'confirmed') {
        // The learner's add is the deliberate act that keeps a matching suggestion too.
        const kept = confirmBankEntry(live, duplicate.id, localClock())
        if (kept.reason) {
          say(kept.reason)
          return { data: live, outcome: 'refused' }
        }
        const pinned = pinBankEntry(kept.data, duplicate.id)
        const confirmChange = kept.saved
        const pinChange = pinned.saved
        const data = pinned.data
        let change = confirmChange
        if (confirmChange?.undo && pinChange?.undo && pinned.data !== kept.data) {
          const undoPin = pinChange.undo
          const undoKeep = confirmChange.undo
          change = {
            kind: confirmChange.kind,
            label: confirmChange.label,
            refusal: (current) =>
              pinChange.refusal?.(current) ?? confirmChange.refusal?.(undoPin(current)),
            undo: (current) => undoKeep(undoPin(current)),
          }
        }
        if (change?.undo) {
          recordSaved(thread.current, data, {
            label: change.label,
            undo: change.undo,
            refusal: change.refusal,
            ...(confirmChange?.item ?? pinChange?.item ? { item: confirmChange?.item ?? pinChange?.item } : {}),
          })
        }
        say('Already in your bank. It is now kept.')
        return { data, outcome: 'already', entryId: duplicate.id }
      }
      say('Already in your bank.')
      const pinned = pinBankEntry(live, duplicate.id)
      if (pinned.reason) {
        say(pinned.reason)
        return { data: live, outcome: 'refused' }
      }
      if (pinned.data !== live && pinned.saved?.undo) {
        recordSaved(thread.current, pinned.data, {
          label: pinned.saved.label,
          undo: pinned.saved.undo,
          refusal: pinned.saved.refusal,
          item: pinned.saved.item,
        })
      }
      return { data: pinned.data, outcome: 'already', entryId: duplicate.id }
    }
    const step = mod.topicId ? live.journey?.steps.find((s) => s.id === mod.topicId) : undefined
    const result = addBankEntry(
      live,
      {
        kind: block.kind,
        title,
        body,
        ...(block.symbols?.length ? { symbols: block.symbols } : {}),
        ...(step?.topic ? { topic: step.topic } : {}),
        source: { kind: 'beat', label: mod.title.trim().slice(0, 200), moduleId: mod.id },
        by: 'learner',
        pinned: true,
      },
      localClock(),
      true,
    )
    if (result.reason) {
      say(result.reason)
      return { data: live, outcome: 'refused' }
    }
    const change = result.saved
    if (!change?.undo) {
      say('That entry could not be added to your bank.')
      return { data: live, outcome: 'refused' }
    }
    const entryId = result.data.bank?.at(-1)?.id
    const undo = change.undo
    const entry = mod.entryIndex ?? thread.current
    const item = {
      label: 'Added to bank: ' + title,
      ...(change.refusal ? { refusal: change.refusal } : {}),
      ...(change.item ? { item: change.item } : {}),
      undo: () => {
        const refusal = change.refusal?.(journal.data)
        if (refusal) {
          announceChanges(refusal)
          return
        }
        edit(undo(journal.data))
      },
    }
    pushChip(item, entry)
    return { data: result.data, outcome: 'added', ...(entryId ? { entryId } : {}) }
  }
  const [viewingFile,setViewingFile]=useState<StoredMaterial>()
  // One saved change in the room: apply it, keep an Undo in History, and announce it once.
  // The bank's verify queue and the sheet's picks are both subject data saved this way, so
  // their chips, refusals and announcements cannot drift apart.
  function recordSaved(
    entry: number,
    next: Subject,
    change: {
      label: string
      historyLabel?: string
      undo: (live: Subject) => Subject
      refusal?: (live: Subject) => Refusal | undefined
      item?: ChangeItem
    },
  ): () => string | undefined {
    edit(next)
    const item: SavedChip = {
      label: change.label,
      historyLabel: change.historyLabel,
      ...(change.refusal ? { refusal: change.refusal } : {}),
      ...(change.item ? { item: change.item } : {}),
    }
    let chipId: string | undefined
    // One shared operation: when its Undo succeeds from a Bank row or an inline offer,
    // this reply's chip is the same change, so it clears with the row and History.
    const clearChip = () => {
      if (!chipId) return
      undoneChanges.current.add(chipId)
      setChangeLog((previous) => previous.filter((entry) => entry.id !== chipId))
      setChips((previous) =>
        previous ? { ...previous, items: previous.items.filter((entry) => entry.id !== chipId) } : previous,
      )
    }
    const runUndo = (): string | undefined => {
      // A later save moved it on: the old Undo says so rather than reverting newer work.
      const refusal =
        change.refusal?.(journal.data) ?? (change.item ? changedSince(change.item, journal.data) : undefined)
      if (refusal) {
        announceChanges(refusal)
        return refusal
      }
      edit(change.undo(journal.data))
      clearChip()
      return undefined
    }
    item.undo = () => {
      runUndo()
    }
    chipId = pushChip(item, entry)[0]?.id
    return runUndo
  }
  // The bank's verify queue is subject data like packs: one change, one History chip,
  // one announcement, and the bank's own words when it refuses. The same Undo also backs
  // the inline Undo row in the Bank panel, so the row names exactly this operation's token.
  // Keeping a slip draft is the ordinary watch-for note: one saved change, one Undo in History.
  // When Watch for is full the note is refused, and the room says so rather than doing nothing.
  function keepWatchDraft(draft: WatchForDraft) {
    const result = keepSlipDraft(journal.data, draft, localClock())
    if (result.reason) {
      say(result.reason)
      return
    }
    const change = result.saved
    if (!change?.undo) return
    recordSaved(thread.current, result.data, { label: change.label, undo: change.undo, refusal: change.refusal, item: change.item })
  }
  // One offer per session: the first class offered stays offered, later ones wait.
  const draftOffer: DraftOffer = { slip: sessionOffer, offer: (slip) => markOffer((seen) => seen ?? slip) }
  // The learner's picks are subject data, like packs: one change, one History chip, one
  // announcement. The sheet's own words come back when a later save moved it on, and a
  // save that would write the same picks again says so instead of claiming a save.
  function keepSheet(entryIds: string[]): string | undefined {
    const result = saveSheet(journal.data, entryIds, localClock())
    if (result.reason) return result.reason
    const change = result.saved
    if (!change?.undo) return 'Nothing changed.'
    recordSaved(thread.current, result.data, { label: change.label, undo: change.undo, refusal: change.refusal, item: change.item })
    return undefined
  }
  // The day's review queue, opened from /review or Progress. Everything in it is local: the
  // card never asks the teacher, and a refusal comes back in the queue's own words.
  function openPractice() {
    stop()
    go('Learn')
    showPractice(true)
  }
  // One served attempt goes through the same evidence path as its own card. A refused attempt
  // writes nothing; a written one is not a saved change, so it pushes no chip of its own.
  // A bank drill is the exception: it leaves the same "Drilled" chip the desk drill does.
  function recordPractice(item: ServedReviewItem, attempt: ReviewAttempt): { reason?: string; retention?: boolean } {
    const result = recordReviewResult(journal.data, item, attempt, localClock())
    if (result.reason) return { reason: result.reason }
    edit(result.data)
    if (result.saved) pushChip({ label: result.saved.label })
    return result.retention ? { retention: true } : {}
  }
  // Later writes no evidence and moves no rung. One History chip records it and offers no Undo.
  function deferPractice(item: ServedReviewItem): { reason?: string } {
    const clock = localClock()
    const result = deferReview(journal.data, item.id, addDays(clock.day, 1), clock)
    if (result.reason) return { reason: result.reason }
    edit(result.data)
    if (result.saved) pushChip({ label: result.saved.label })
    return {}
  }
  // The learner's own "I had it" is not evidence either: it holds the item for the rung it
  // already reached, so its level and the teacher's brief stay as they were.
  function holdPractice(item: ServedReviewItem): { reason?: string } {
    const result = holdReview(journal.data, item, localClock())
    if (result.reason) return { reason: result.reason }
    edit(result.data)
    if (result.saved) pushChip({ label: result.saved.label })
    return {}
  }
  function closePracticeLookup() {
    setPracticeLookup(undefined)
    if (answerTarget.current?.isConnected) answerTarget.current.focus()
  }
  const active = activeExplanation(thread)
  const method=currentMethod(thread)
  const walking=!!method?.walkthrough&&!method.methodClosed
  const note=entry.continuation&&!entry.tool?entry.insight:undefined
  const standaloneWalkthrough=!entry.tool&&!note&&!!method?.walkthrough
  const ws = ensureWorkspace(data)
  useEffect(() => {
    if (maximizedId && !ws.modules.some((m) => m.id === maximizedId && m.open && !m.minimized)) setMaximizedId(undefined)
  })
  const hasDesk = ws.modules.length > 0 && pending < 0
  // A card is on the desk only while it is open and not tucked into the tray. Closed
  // modules still belong to the subject, but they leave the desk free for Today's full card.
  const hasOpenCard = ws.modules.some((m) => m.open && !m.minimized)
  const showDesk = hasDesk && !history && !note && !standaloneWalkthrough
  const hasBoard = hasDesk || (pending < 0 && (!!entry.tool || !!note || standaloneWalkthrough))
  const showBench = hasBoard && !history
  const showChat=!narrow||!showBench
  // Today's plan, ranked from the subject in memory and never stored. The ranking reads the
  // path, the evidence, the parked steps, the queue, the overview and the bank; it never
  // reads the composer's draft, which every keystroke writes into the same journal. So rank
  // again only when one of those reads has changed, rather than on every letter typed. The
  // ranking module is lazy and requested on room mount, so the plan arrives just after the
  // room's first paint; a failed load shows a plain Retry on the card instead of loading forever.
  const clockDay = localDay()
  const [todayModule, setTodayModule] = useState<Awaited<ReturnType<typeof loadToday>>>()
  const [todayLoadFailed, setTodayLoadFailed] = useState(false)
  const [todayLoadAttempt, retryTodayLoad] = useState(0)
  const [plan, setPlan] = useState<TodayPlan>()
  const ranked = useRef<{ data: Subject; day: string; plan: TodayPlan } | undefined>(undefined)
  const pendingTodayFocus = useRef(false)
  useEffect(() => {
    let live = true
    setTodayLoadFailed(false)
    // Both the import and the ranking inside the callback are covered, so a throw can never
    // leave an unhandled rejection or a room stuck on loading forever.
    void loadToday()
      .then((module) => {
        if (!live) return
        setTodayModule(() => module)
        const data = journal.data
        if (ranked.current && ranked.current.day === clockDay && module.sameTodayInputs(ranked.current.data, data)) {
          return
        }
        const next = {
          data,
          day: clockDay,
          plan: module.today(data, localClock().now, clockDay, (at) => localDay(new Date(at))),
        }
        ranked.current = next
        setPlan(next.plan)
      })
      .catch(() => {
        if (!live) return
        pendingTodayFocus.current = false
        setTodayLoadFailed(true)
      })
    return () => {
      live = false
    }
  }, [todayLoadAttempt])
  useEffect(() => {
    if (!todayModule) return
    const data = journal.data
    if (ranked.current && ranked.current.day === clockDay && todayModule.sameTodayInputs(ranked.current.data, data)) {
      return
    }
    try {
      const next = {
        data,
        day: clockDay,
        plan: todayModule.today(data, localClock().now, clockDay, (at) => localDay(new Date(at))),
      }
      ranked.current = next
      setPlan(next.plan)
    } catch {
      pendingTodayFocus.current = false
      setTodayLoadFailed(true)
    }
  }, [todayModule, journal.data, clockDay])
  useEffect(() => {
    if (!pendingTodayFocus.current || !plan) return
    pendingTodayFocus.current = false
    if (hasOpenCard || emptyDraft) focusTodayLead()
  }, [plan])
  // The one offer this session may show: a draft already shown (or answered) waits its turn.
  const shownOffer =
    plan?.offer && (!sessionOffer || sessionOffer === plan.offer.draft.slip) ? plan.offer : undefined
  // A message being typed or restored, or an answer typed on the board, is work in progress:
  // the desk is not empty even while no card is open.
  const pendingDraft = !!thread.draft.trim() || !!thread.nextDraft?.trim() || !!entry.work.input.trim()
  const emptyDraft = !thread.draft.trim() && !thread.nextDraft?.trim()
  // An empty desk: no card open on it, no note or walkthrough in view, no proposal waiting,
  // nothing being read from Library and nothing typed. Today appears there as the full card;
  // work always wins.
  const deskEmpty = pending < 0 && !hasOpenCard && !note && !standaloneWalkthrough && !history && !pendingDraft
  // A subject still being calibrated keeps its own choice: the learner asked to plan, so
  // Today only takes the desk when it actually has something to recommend.
  const firstLesson =
    !!data.calibrating ||
    (!next && pending < 0 && !data.journey && (!plan || plan.lead.kind === 'ask'))
  // Esc or starting an action closes Today for this visit; /today reopens it on purpose.
  const [todayClosed, closeToday] = useState(false)
  const [todayPinned, pinToday] = useState(false)
  // Today opens on an empty desk and stays while the learner types in the composer: a
  // half-written message is not work on the desk, and the card must not vanish mid-sentence.
  const [todayShown, showToday] = useState(false)
  // A /today request focuses the lead again each time, through the lazy card or bar.
  const [todayFocusToken, setTodayFocusToken] = useState(0)
  const [todayFocusPending, setTodayFocusPending] = useState(false)
  // True when Today itself held focus as it was dismissed, so focus lands on the composer,
  // never body. A control outside Today keeps its own focus.
  const restoreTodayFocus = useRef(false)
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
  function rememberBoardScroll() {
    if (page !== 'Learn') return
    const board = roomRoot.current?.querySelector<HTMLElement>('.study-board')
    if (board) boardScroll.current = board.scrollTop
  }
  function go(to: Page) {
    if (page === 'Learn' && to !== 'Learn') rememberBoardScroll()
    if (to === 'Learn') {
      following.current = true
      mark(false)
    }
    if (to !== 'Library') setViewingFile(undefined)
    pick(undefined)
    visit(to)
  }
  function openLibrary(section: LibrarySection = 'all') {
    showPractice(false)
    setPracticeLookup(undefined)
    setLibrarySection(section)
    go('Library')
  }
  // One small entry point for Library → Bank: reveal by entry id, so duplicate titles never
  // pick the wrong row and a suggestion stays reachable even while a checkpoint is open.
  function openBankEntry(id: string) {
    const entry = (journal.data.bank ?? []).find((item) => item.id === id)
    if (!entry) {
      fail('That bank entry is no longer available.')
      return
    }
    rememberBankReturnFocus()
    // Opening a kept entry from the Library goes through the Bank module's reveal path,
    // expanding and focusing it and recording reference help once if a checkpoint is open.
    bankState.openBank(entry.id)
    dismissToday()
    showPractice(false)
    fail('')
  }
  function openDocumentOnDesk(file: StoredMaterial) {
    dismissToday()
    const opened = openDocumentSource(journal.data, file, 1, Date.now())
    edit(opened.data)
    setTileArrivals((prev) => [...prev, opened.moduleId])
    showTiles([opened.moduleId])
    go('Learn')
  }
  function openSubjectFiles() {
    if (port.folder) showFolder(true)
    else materials(null)
  }
  function removeSavedFromLibrary(id: string) {
    const live = journal.data
    const item = savedItems(live).find((saved) => saved.id === id)
    if (!item) return
    edit(removeSaved(live, id))
    pushChip({
      label: 'Removed from saved: ' + item.name,
      undo: () => {
        const current = journal.data
        if (savedItems(current).some((saved) => saved.id === id)) return
        edit({ ...current, saved: [...savedItems(current), item] })
      },
    })
  }
  function start() {
    stop()
    let accepted = acceptPlan(data, pending)
    const startedEntry = mainThread(accepted).entries[mainThread(accepted).current]
    if (startedEntry?.tool && accepted.workspace) {
      const modId = `act-${mainThread(accepted).current}-${Date.now()}`
      const baseMod = createActivityModule(
        modId,
        startedEntry.tool,
        Date.now(),
        startedEntry.refs,
        startedEntry.origin,
        startedEntry.topicId,
        mainThread(accepted).current,
        startedEntry.tool.kind === 'beat' ? { role: 'primary' } : undefined,
      )
      const mod = startedEntry.library
        ? { ...baseMod, library: true as const, ...(startedEntry.sourceIds?.length ? { sourceIds: startedEntry.sourceIds } : {}) }
        : baseMod
      accepted = addModule(accepted, mod)
      setTileArrivals((prev) => [...prev, modId])
      showTiles([modId])
    }
    edit(accepted)
    go('Learn')
    showActivity()
  }

  function leave() {
    if (!busy) working(false)
    home()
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
  // When the current request started, so its elapsed time survives the status being drawn again.
  const [busySince, setBusySince] = useState(0)
  const [error, fail] = useState('')
  // A plan problem the host named, shown with the error and an offer of another connected teacher.
  const [trouble, setTrouble] = useState<TeacherTrouble>()
  // What a local command just did. It sits with the teacher's bubble and clears on the next command or message.
  const [notice, setNotice] = useState('')
  // A room status that must stay readable over a saved draft (for example a Beat that left the desk).
  const [deskNotice, setDeskNotice] = useState('')
  const [sessionStart, resetContext] = useState(mainThread(initial.data).entries.length)
  const [unavailable, setUnavailable] = useState(0)
  const [profile, setProfile] = useState<LearnerProfile>()
  const profileNow = useRef<LearnerProfile | undefined>(undefined)
  profileNow.current = profile
  // What the last reply saved, shown once under it with Undo. Cleared by the next reply.
  const [chips, setChips] = useState<{ entry: number; items: LoggedChip[] }>()
  // Every saved change this visit, kept for Library → History with its Undo.
  const [changeLog, setChangeLog] = useState<LoggedChip[]>([])
  const changeSeq = useRef(0)
  const undoneChanges = useRef(new Set<string>())
  // Only ids still present in the log need remembering; completed undos are pruned so the
  // set cannot grow for the whole visit.
  useEffect(() => {
    const live = new Set(changeLog.map((change) => change.id))
    for (const id of undoneChanges.current) if (!live.has(id)) undoneChanges.current.delete(id)
  }, [changeLog])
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
  useEffect(() => {
    if (!restoreTodayFocus.current) return
    restoreTodayFocus.current = false
    const active = document.activeElement
    if (!active || active === document.body || active === document.documentElement) input.current?.focus()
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
    if (!hasBoard) boardScroll.current = 0
  }, [hasBoard])
  useEffect(() => {
    const scroller = panel.current ?? roomRoot.current?.querySelector<HTMLElement>('.study-board')
    if(restoring.current!==undefined){
     if(scroller){
      scroller.scrollTop=restoring.current
      if(scroller===panel.current)scroller.focus({preventScroll:true})
     }
     restoring.current=undefined
    }else scroller?.scrollTo?.(0,0)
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
  // A local answer's card is identified by the entry it read and the words that asked for it,
  // which is also how the same question is recognised as already answered.
  function bankAnswerKey(id: string, question: string) {
    return id + '\n' + question
  }
  // The Beat the composer's question belongs to: the focused activity tile, else the board's own
  // tool. A focused card that is not a live Beat attempt (a reference, a saved copy, a walkthrough)
  // has no attempt to carry a reference, so nothing is recorded rather than falling back to the
  // board behind it.
  function liveBeatAttemptForReference(live: Subject, tile: WorkspaceModule | undefined) {
    if (!tile || tile.kind !== 'activity' || tile.tool.kind !== 'beat') return undefined
    if (!tile.open || tile.minimized || isPracticeCopy(tile)) return undefined
    const at = stepAt(live, tile)
    if (!at) return undefined
    const block = nextCheckpointBlock(tile.tool, tile.work.beat, { practice: false })
    if (block) return { at, tool: tile.tool, work: tile.work, practice: false, block }
    return undefined
  }
  // The open Beat attempt a bank read belongs to. Prefer the Beat the Bank was opened from
  // (its tile still holds the return-focus control), then the focused card when it is a live
  // Beat attempt, and only then fall back to the most recently added open Beat.
  function openBeatAttemptForReference(live: Subject) {
    const lws = ensureWorkspace(live)
    const byId = (id: string | null | undefined) => (id ? lws.modules.find((m) => m.id === id) : undefined)
    const returnTileId = bankReturnFocus.current?.isConnected
      ? bankReturnFocus.current.closest('[data-tile-id]')?.getAttribute('data-tile-id')
      : undefined
    for (const id of [returnTileId, bankOriginModuleId.current, lws.focused]) {
      const attempt = liveBeatAttemptForReference(live, byId(id))
      if (attempt) return attempt
    }
    for (const tile of [...lws.modules].reverse()) {
      const attempt = liveBeatAttemptForReference(live, tile)
      if (attempt) return attempt
    }
    return undefined
  }
  function openBeatAttempt(live: Subject) {
    const lws = ensureWorkspace(live)
    if (lws.focused) {
      const tile = lws.modules.find((m) => m.id === lws.focused && m.open && !m.minimized)
      if (tile?.kind === 'activity' && tile.tool.kind === 'beat') {
        const at = stepAt(live, tile)
        return at ? { at, tool: tile.tool, work: tile.work, practice: isPracticeCopy(tile) } : undefined
      }
      // A lookup read in the Bank module after /f still belongs to the open Beat attempt,
      // even though the Bank module itself holds focus.
      if (tile && isBankModule(tile)) return openBeatAttemptForReference(live)
      return undefined
    }
    const board = mainThread(live).entries[mainThread(live).current]
    if (board?.tool?.kind === 'beat') {
      const at = stepAt(live)
      return at ? { at, tool: board.tool, work: board.work, practice: false } : undefined
    }
    return undefined
  }
  // A lookup the bank already answers never reaches the teacher. The question stays in
  // the thread with a local card. It is not an attempt, but reading it while a checkpoint is
  // open is the same reference help as ⌘K in that checkpoint's answer field (ADR 8), scoped to
  // that one block so a later checkpoint stays independent.
  function answerLocally(question: string, entry: BankEntry) {
    const live = journal.data
    const current = mainThread(live)
    const attempt = openBeatAttempt(live)
    const block = attempt && nextCheckpointBlock(attempt.tool, attempt.work.beat, { practice: attempt.practice })
    const key = bankAnswerKey(entry.id, question)
    const countsAsHelp = lookupCountsAsHelp(entry, live.sheet?.entryIds ?? [])
    const counted = (data: Subject) => {
      if (!attempt || !block || !countsAsHelp) return data
      const already = countedAnswers.current.get(key)
      // A repeat ask never arms a different checkpoint silently: this card already counted for
      // the block it was read in.
      if (already && already !== block) return data
      countedAnswers.current.set(key, block)
      return noteHelp(data, attempt.at, 'reference', { block })
    }
    // The same question asked again focuses the card it already has rather than stacking
    // a second copy in the thread.
    const asked = current.entries.findIndex(
      (e) => e.bankAnswer && e.bankId === entry.id && e.question === question,
    )
    if (asked >= 0) {
      edit(counted(changeMain(live, { draft: '', nextDraft: undefined })))
      focusBankAnswer(entry.id)
      say('Answered from your bank · nothing was sent.')
      return
    }
    const record: Entry = {
      question,
      // The body is what the thread still reads if the entry leaves the bank later.
      text: entry.body,
      work: blankWork,
      origin: 'local',
      refs: [],
      // The live entry is read again on each render; the snapshot keeps this answer readable
      // once that entry is edited away or removed.
      bankId: entry.id,
      bankAnswer: { title: entry.title, body: entry.body, source: entry.source },
      ...(next ? { topicId: next.id } : {}),
    }
    // The card sits after the learner's work without moving them off it: `current` stays.
    edit(
      counted(
        changeMain(live, {
          entries: [...current.entries, record],
          current: current.current,
          draft: '',
          nextDraft: undefined,
        }),
      ),
    )
    following.current = true
    input.current?.focus({ preventScroll: true })
    fail('')
    announceBank('Answered from your bank: ' + entry.title + '. Nothing was sent.')
    say('Answered from your bank · nothing was sent.')
  }
  // Point at the card a repeated lookup already has, rather than adding another.
  function focusBankAnswer(id: string) {
    const cards = log.current?.querySelectorAll<HTMLElement>('[data-bank-id]')
    const card = cards ? [...cards].find((node) => node.dataset.bankId === id) : undefined
    card?.focus({ preventScroll: true })
    card?.scrollIntoView?.({ block: 'nearest' })
  }
  // The card steps aside so the question appears once, above the teacher's own answer.
  // It never steps aside mid-reply: the streaming turn already owns the question.
  function askTeacherInstead(asked: Entry) {
    if (busy || otherTeacher || full) return
    const live = journal.data
    const current = mainThread(live)
    const at = current.entries.indexOf(asked)
    if (at >= 0) {
      const entries = current.entries.filter((_, index) => index !== at)
      edit(
        changeMain(live, {
          entries,
          current: Math.max(0, Math.min(current.current > at ? current.current - 1 : current.current, entries.length - 1)),
        }),
      )
    }
    void submit('send', undefined, asked.question)
  }
  function ask(text: string) {
    setDrawing(false)
    go('Learn')
    const complete = !text.endsWith(' ')
    if (complete && !busy && !locked && !otherTeacher && !full) {
      void submit('send', undefined, text)
      return
    }
    if (draft.trim()) replace(text)
    else compose(text)
    focusDraft.current = true
  }
  function showHelp(index: number) {
    const reply = thread.entries[index]!
    if (!reply.help || revealBlocked()) return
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
  // Quick open, saving and slash commands. Everything here except nextBeat and similarBeat is local:
  // it changes the desk or the saved list and sends nothing to the teacher.
  type BeatModule = Extract<WorkspaceModule, { kind: 'activity' }>
  function focusedCard() {
    const lws = ensureWorkspace(journal.data)
    return lws.modules.find((m) => m.id === lws.focused && m.open && !m.minimized)
  }
  function completedBeat(): BeatModule | undefined {
    const lws = ensureWorkspace(journal.data)
    const beats = lws.modules.filter(
      (m): m is BeatModule =>
        m.kind === 'activity' && m.tool.kind === 'beat' && m.open && !m.minimized && !isPracticeCopy(m),
    )
    const beat = beats.find((m) => m.id === lws.focused) ?? beats.at(-1)
    return beat?.tool.kind === 'beat' && isBeatComplete(beat.tool, beat.work.beat ?? { stage: 0 }) ? beat : undefined
  }
  function nextBeat(summary: string) {
    void submit('send', undefined, `${summary} Give me the next adaptive Beat.`, 'next')
  }
  function similarBeat(summary: string) {
    void submit('send', undefined, `${summary} Give me another fresh Beat on this exact skill.`, 'next')
  }
  function changeTopic() {
    ask('Let’s switch topics to ')
  }
  function unavailableCommand(id: CommandId): string | undefined {
    const card = page === 'Learn' ? focusedCard() : undefined
    const needsCard = page === 'Learn' ? 'Click a card on the desk first.' : 'Go to Learn to use the cards on your desk.'
    switch (id) {
      case 'save':
        if (!card) return needsCard
        if (card.kind === 'document') return 'Uploads are always in quick open (⌘O).'
        return undefined
      case 'rename':
        if (!card) return needsCard
        return savedFor(journal.data, card) ? undefined : 'Save this card first (⌘S).'
      case 'close':
        return card ? undefined : needsCard
      case 'back':
        if (!thread.returnTo) return 'You are already at your work.'
        return busy ? 'Wait for the current reply to finish.' : undefined
      case 'next':
      case 'similar':
        if (busy || otherTeacher || full) return 'Wait for the current reply to finish.'
        return completedBeat() ? undefined : 'Finish the Beat on your desk first.'
      case 'topic':
        return locked ? 'Wait for the current reply to finish.' : undefined
      case 'mix':
      case 'sit':
      case 'blind':
      case 'exam':
        return examBusy ? 'Wait for the current reply to finish.' : undefined
      case 'export':
        return activeSitting(journal.data) ? 'Finish or abandon the sitting before exporting.' : undefined
      case 'interview':
      case 'sheet':
        // A pack command is hidden from a subject whose packs exclude it, and refused if
        // typed. The same `commandsFor` gate feeds the palette and the composer, so the
        // three can never disagree about which tools a subject has.
        return commandsFor(data).some((command) => command.id === id)
          ? undefined
          : 'That command belongs to a pack that is off for this subject. Turn it on in Settings (⌘,).'
      default:
        return undefined
    }
  }
  // Opens a file, saved item or desk card locally and returns the card it landed on.
  function openQuickItem(item: QuickItem, page?: number) {
    const live = journal.data
    let result: { data: Subject; moduleId: string } | undefined
    if (item.kind === 'upload') {
      const source = live.sources.find((s) => s.id === item.sourceId)
      const card = ensureWorkspace(live).modules.find((m) => m.kind === 'document' && m.sourceId === item.sourceId)
      const at = Math.max(1, Math.min(2000, page ?? (card?.kind === 'document' ? card.page : 1)))
      if (source) result = openDocumentSource(live, source, at, Date.now())
    } else if (item.moduleId) {
      result = { data: openModule(live, item.moduleId), moduleId: item.moduleId }
    } else if (item.savedId) {
      result = openSaved(live, item.savedId, Date.now())
    }
    if (!result) return undefined
    edit(result.data)
    return result.moduleId
  }
  function pickQuick(item: QuickItem, page?: number) {
    if (item.kind === 'bank' && item.entryId) {
      if (!activeSitting(journal.data)) openBankEntry(item.entryId)
      return
    }
    const id = openQuickItem(item, page)
    if (!id) {
      fail('That item is no longer available.')
      return
    }
    showTiles([id])
    go('Learn')
    showActivity()
  }
  function mentionItem(item: QuickItem) {
    const text = '@' + item.label + ' '
    const combined = draft + (draft && !/\s$/.test(draft) ? ' ' : '') + text
    if (combined.length > 4000) {
      fail('Shorten your question before mentioning another item.')
      return
    }
    compose(combined)
    go('Learn')
    focusDraft.current = true
    input.current?.focus()
  }
  function say(text: string) {
    fail('')
    setDeskNotice('')
    setNotice(text)
  }
  function revealBlocked() {
    const permission = sittingAllows(journal.data, 'reveal')
    if (permission.allowed) return false
    say(permission.refusal)
    return true
  }
  function finishSave(moduleId: string, name: string) {
    const result = saveModule(journal.data, moduleId, Date.now(), name, localDay())
    if (result.status === 'saved') {
      edit(result.data)
      say('Saved “' + result.item.name + '”. Find it with ⌘O.')
    } else if (result.status === 'exists') say('Already saved as “' + result.item.name + '”.')
    else if (result.status === 'full') fail('You have 150 saved items. Remove one in Library → Saved to save another.')
    else if (result.status === 'upload') say('Uploads are always in quick open (⌘O).')
  }
  function saveCard(card: WorkspaceModule, name = '') {
    if (card.kind === 'document') {
      say('Uploads are always in quick open (⌘O).')
      return
    }
    const existing = savedFor(journal.data, card)
    if (existing) {
      say('Already saved as “' + existing.name + '”. Type /rename to change the name.')
      return
    }
    if (name.trim()) finishSave(card.id, name)
    else nameCard({ moduleId: card.id, suggested: suggestSavedName(journal.data, card, localDay()) })
  }
  function saveFocused(name = '') {
    const blocked = unavailableCommand('save')
    if (blocked) {
      say(blocked)
      return
    }
    saveCard(focusedCard()!, name)
  }
  function saveModuleFromCard(moduleId: string) {
    const mod = ensureWorkspace(journal.data).modules.find(
      (m) => m.id === moduleId && m.open && !m.minimized,
    )
    if (!mod) {
      say('Click a card on the desk first.')
      return
    }
    const blocked = unavailableCommand('save')
    if (blocked) {
      say(blocked)
      return
    }
    saveCard(mod)
  }
  function openExam(mode: 'mix' | 'sit' | 'blind' | 'paper', arg = '') {
    if (examBusy || activeSitting(journal.data)) return
    if (mode === 'mix' && arg && !/^(?:[6-9]|10)$/.test(arg)) {
      fail('Choose 6 to 10 questions, for example /mix 8.')
      return
    }
    setSittingNotice('')
    showExam({ mode, ...(mode === 'mix' && arg ? { size: Number(arg) } : {}),
      ...(mode === 'sit' && arg ? { name: arg.slice(0, 80) } : {}) })
  }
  function runCommand(command: Command, arg: string, fromPalette = false) {
    const blocked = unavailableCommand(command.id)
    setDeskNotice('')
    setNotice('')
    if (blocked) {
      fail(blocked)
      return
    }
    fail('')
    if (
      import.meta.env.DEV &&
      visualCheckModule &&
      command.id === visualCheckModule.VISUAL_CHECK_COMMAND_ID
    ) {
      void visualCheckModule.runVisualCheckCommand({
        subject: journal.data,
        port,
        edit,
        say,
        fail,
      })
      return
    }
    const card = focusedCard()
    switch (command.id) {
      case 'open': {
        if (!arg) {
          showPalette('open')
          return
        }
        const live = journal.data
        const items = quickItems(live)
        const kept = new Set(live.bank?.filter(entry => entry.status === 'confirmed').map(entry => entry.id))
        const found = searchWithPage(openBeatAttemptForReference(live)
          ? items.filter(item => item.kind !== 'bank' || (item.entryId && kept.has(item.entryId)))
          : items, arg)
        const top = found.results[0]
        if (!top) fail('Nothing matches “' + arg + '”. Press ⌘O to browse.')
        else pickQuick(top, top.kind === 'upload' ? found.page : undefined)
        return
      }
      case 'find': {
        // From ⌘K opened inside an answer field, keep the beside-the-answer lookup so reading
        // stays attached to that checkpoint. Everywhere else, /f opens the desk's Bank module
        // already searching and focuses its search field.
        const field =
          document.activeElement instanceof HTMLElement
            ? document.activeElement.closest<HTMLElement>('[data-answer-field]')
            : null
        if (fromPalette && answerTarget.current?.isConnected && answerTarget.current.closest('[data-answer-field]')) {
          setPaletteQuery(arg)
          showPalette('bank')
          return
        }
        if (field) answerTarget.current = field
        else answerTarget.current = null
        // Searching opens the Bank module; reading a confirmed entry there is what records
        // reference help for an open checkpoint, never the search itself.
        if (arg.trim()) say('Searching your bank · nothing was sent.')
        rememberBankReturnFocus()
        bankState.openBankSearch(arg)
        dismissToday()
        showPractice(false)
        return
      }
      case 'commands':
        showPalette('all')
        return
      case 'review':
        openPractice()
        return
      case 'today':
        openToday()
        return
      case 'save':
        saveFocused(arg)
        return
      case 'rename': {
        const saved = savedFor(journal.data, card!)!
        if (!arg) nameCard({ moduleId: card!.id, savedId: saved.id, suggested: saved.name })
        else {
          edit(renameSaved(journal.data, saved.id, arg))
          say('Renamed to “' + arg.trim() + '”.')
        }
        return
      }
      case 'notebook':
        openLibrary('all')
        return
      case 'clips':
        openLibrary('notes')
        return
      case 'settings':
        showSubjectSettings(true)
        return
      case 'mix':
      case 'sit':
      case 'blind':
        openExam(command.id, arg)
        return
      case 'exam':
        openExam('paper')
        return
      case 'export':
        showExport(true)
        return
      case 'interview':
        setInterview(arg.trim() ? { brief: arg.trim() } : {})
        return
      case 'sheet':
        showSheet({ ...(arg.trim() ? { topic: arg.trim() } : {}) })
        return
      case 'errors':
        go('Progress')
        setProgressFocus({ kind: 'ledger', nonce: Date.now() })
        return
      case 'watch':
        go('Progress')
        setProgressFocus({ kind: 'watch', nonce: Date.now() })
        return
      case 'close':
        if (maximizedId === card!.id) setMaximizedId(undefined)
        edit(closeModule(journal.data, card!.id))
        return
      case 'back':
        restoring.current = thread.returnTo?.scroll ?? 0
        edit(returnToWork(journal.data))
        showHistory(false)
        go('Learn')
        return
      case 'next':
      case 'similar': {
        const beat = completedBeat()!
        if (beat.tool.kind !== 'beat') return
        const summary = beatSummary(beat.tool, beat.work.beat ?? { stage: 0 })
        if (command.id === 'next') nextBeat(summary)
        else similarBeat(summary)
        return
      }
      case 'topic':
        changeTopic()
        return
    }
  }
  const latest = useRef({ runCommand })
  latest.current = { runCommand }
  // The dock clears the box before running a command; run it against the next render so a teacher
  // command never keeps the stale "/next" as a draft.
  const runAfterClear = (command: Command, arg: string) =>
    window.setTimeout(() => latest.current.runCommand(command, arg))
  const currentRequest = useRef(false)
  const lastLocal = useRef('')
  const [checking, checkStep] = useState<Checkpoint>()
  const sending = busy && !checking
  // A second draft can also survive a stop, failure or app restart.
  const draft = thread.nextDraft ?? (sending ? '' : thread.draft)
  function compose(value: string) {
    if (notice) setNotice('')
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
  const locked = busy && !sending && !checking
  const examBusy = busy || !!chatBusyId || !!otherTeacher
  const saveInterview: InterviewEdit = (change) => {
    const next = change(journal.data)
    if (!next) return false
    edit({ interview: next.interview })
    return true
  }
  const sendInterview: InterviewSend | undefined = port.previewChat && port.chat ? async (lane, focus, signal, onText) => {
    const initial = journal.data
    if (examBusy || interviewRequest.current) throw 'Wait for the current teacher reply to finish.'
    if (lane !== 'proposal' && !interviewEnabled(initial)) throw 'Turn on the Interview pack in Settings.'
    if (!sittingAllows(initial, 'chat').allowed) throw 'Help is off during the sitting.'
    interviewRequest.current = true
    setChatBusyId('interview')
    let sending = false
    const cancel = () => {
      if (sending) void port.cancelChat?.().catch(() => {})
    }
    signal.addEventListener('abort', cancel)
    try {
      const revision = await flush()
      if (revision === null || signal.aborted) throw 'Couldn’t send the saved work. Try again.'
      const live = journal.data
      if (live.active !== initial.active || activeSitting(live) || (lane !== 'proposal' && !interviewEnabled(live))) {
        throw 'This practice has changed. Open it again to send.'
      }
      const share: Share = {
        id: live.id, thread: live.active, revision, entryCount: 0, install,
        // An interview is main practice, so it gets the lesson model. One-word lanes stay light.
        model: laneModel(teacher, model, { chat: lane !== 'mock' }), refs: [],
        focus: JSON.stringify(focus), catalog: false, previous: false, proposal: false, interview: lane,
      }
      const approved = await port.previewChat!(share)
      if (signal.aborted) throw 'Stopped.'
      sending = true
      const raw = await port.chat!(share, approved, onText)
      if (signal.aborted || activeSitting(journal.data) ||
        (lane !== 'proposal' && !interviewEnabled(journal.data)) || journal.data.active !== initial.active) throw 'Stopped.'
      return raw
    } finally {
      signal.removeEventListener('abort', cancel)
      interviewRequest.current = false
      setChatBusyId(null)
    }
  } : undefined

  // A sitting's own status line, separate from the desk's command notice.
  const [sittingNotice, setSittingNotice] = useState('')
  // Today opens as the full card when no card is open on the desk, or as the slim bar above
  // open cards. It stays while the learner types in the composer, and closes for the visit on
  // Close, Esc, an action or a message. A running turn, the Practice card's own slot, a
  // brand-new subject's calibration each keep both forms away.
  useEffect(() => {
    if (todayClosed) return
    if (hasOpenCard || pending >= 0) {
      if (todayShown) showToday(false)
    } else if (deskEmpty && !firstLesson && !locked) showToday(true)
  })
  const reviewing = import.meta.env.DEV && !!data.visualCheck
  const todayBlocked =
    reviewing || locked || busy || !!otherTeacher || practiceOpen || pending >= 0 || firstLesson
  const todayBarOpen =
    page === 'Learn' && showDesk && hasOpenCard && !todayBlocked && !todayClosed
  const todayFullOpen = !todayBlocked && !todayClosed && !hasOpenCard && (todayPinned || todayShown)
  const todayOpen = todayBarOpen || todayFullOpen
  // Opening the card with the pending draft is this session's one offer; Progress then waits
  // for another class (or the next session), so Today and Progress never stack two.
  useEffect(() => {
    if (!todayOpen || !shownOffer) return
    draftOffer.offer(shownOffer.draft.slip)
  }, [todayOpen, shownOffer?.draft.slip])
  // Esc and starting any action close Today for this visit. It is not a saved change: no
  // History chip, no evidence, and it comes back on the next visit.
  function dismissToday(fromToday = false) {
    const active = document.activeElement
    restoreTodayFocus.current =
      fromToday ||
      (active instanceof Element && !!active.closest('.today-card, .today-bar, .today-shell'))
    closeToday(true)
    pinToday(false)
    setTodayFocusPending(false)
    pendingTodayFocus.current = false
  }
  function focusTodayLead() {
    setTodayFocusToken((token) => token + 1)
    setTodayFocusPending(true)
  }
  function todayFocusServed() {
    setTodayFocusPending(false)
  }
  function retryToday() {
    retryTodayLoad((attempt) => attempt + 1)
  }
  // /today names today's lead. On an empty desk it opens the full card; over open cards it
  // shows the bar above the desk and focuses its lead, never routing away to Progress. A
  // draft is not work, so the card may still open over an unsent message.
  function openToday() {
    if (firstLesson) {
      go('Learn')
      say('Finish the starting question first.')
      return
    }
    showPractice(false)
    setPracticeLookup(undefined)
    go('Learn')
    showHistory(false)
    closeToday(false)
    pinToday(true)
    if (!plan || todayLoadFailed) {
      pendingTodayFocus.current = true
      if (todayLoadFailed) retryToday()
      return
    }
    if (hasOpenCard || emptyDraft) focusTodayLead()
  }
  // A step is one gesture wherever it is clicked: old work on the topic opens as a practice
  // copy, and a step with nothing yet asks the teacher for a first activity.
  function startStep(step: { id: string; task: string }) {
    const old = subjectHistory(journal.data).find((t) => t.id === step.id)?.items.findLast((i) => i.entry.tool)
    if (old) open(old)
    else ask('Can we work on ' + step.task + ' next? Adjust our path and give me a first activity.')
  }
  // The same unpark Progress's Come back to does: the step returns to the desk as current.
  function resumeParked(parkId: string) {
    stop()
    edit(unpark(journal.data, parkId))
    go('Learn')
    showActivity()
  }
  function startTodayLead() {
    const lead = plan?.lead
    if (!lead) return
    dismissToday()
    if (lead.kind === 'reviews') openPractice()
    else if (lead.kind === 'step') startStep({ id: lead.stepId, task: lead.task })
    else if (lead.kind === 'continue') {
      const live = journal.data
      if (lead.moduleId && ensureWorkspace(live).modules.some((mod) => mod.id === lead.moduleId)) {
        edit(openModule(live, lead.moduleId))
        go('Learn')
        showActivity()
      } else if (lead.stepId) startStep({ id: lead.stepId, task: lead.task ?? lead.title })
      else askFromToday()
    } else if (lead.kind === 'resume') resumeParked(lead.parkId)
    else askFromToday()
  }
  function startTodayReviews() {
    dismissToday()
    openPractice()
  }
  function resumeToday(item: TodayReturn) {
    dismissToday()
    const live = journal.data
    if (item.moduleId && ensureWorkspace(live).modules.some((mod) => mod.id === item.moduleId)) {
      edit(openModule(live, item.moduleId))
      go('Learn')
      showActivity()
      return
    }
    // A stale Beat is never a park: if its module is gone, never unpark a synthetic `beat:`
    // id and never stop a turn. Say plainly that the Beat is no longer on the desk.
    if (item.moduleId || item.id.startsWith('beat:')) {
      go('Learn')
      fail('')
      setNotice('')
      setDeskNotice('That Beat is no longer on your desk.')
      return
    }
    resumeParked(item.id)
  }
  // Ask is the composer's own gesture: focus it and send nothing.
  function askFromToday() {
    dismissToday()
    go('Learn')
    focusDraft.current = true
  }
  function keepTodayOffer() {
    if (plan?.offer) keepWatchDraft(plan.offer.draft)
  }
  function notNowTodayOffer() {
    if (plan?.offer) edit(notNowSlipDraft(journal.data, plan.offer.draft))
  }
  function neverTodayOffer() {
    if (plan?.offer) edit(neverSuggestSlip(journal.data, plan.offer.draft))
  }
  // The full card stands in the empty desk's centre or inside a closed-card desk's empty
  // state. The lead takes focus on open only from the page itself, never from a control the
  // learner already chose; an explicit /today with an empty composer takes focus back each time.
  const todayActions = {
    plan,
    failed: todayLoadFailed,
    retry: retryToday,
    offer: shownOffer ? { text: shownOffer.draft.text, count: shownOffer.draft.count } : undefined,
    focusRequest: todayFocusPending ? todayFocusToken : 0,
    onFocusServed: todayFocusServed,
    onLead: startTodayLead,
    onReviews: startTodayReviews,
    onResume: resumeToday,
    onKeepOffer: keepTodayOffer,
    onNotNow: notNowTodayOffer,
    onNever: neverTodayOffer,
    onAsk: askFromToday,
    onDismiss: () => dismissToday(true),
  }
  const todayView = (
    <SurfaceBoundary close={() => dismissToday(true)}>
      <Suspense fallback={<p className="practice-loading" role="status">Opening Today…</p>}>
        <TodayCard frame focusLead={emptyDraft} {...todayActions} />
      </Suspense>
    </SurfaceBoundary>
  )
  // The slim bar above open cards shares the plan, offer actions and Other options body.
  const todayBarView = (
    <SurfaceBoundary close={() => dismissToday(true)}>
      <Suspense fallback={<div className="today-bar-slot" aria-hidden="true" />}>
        <TodayCard variant="bar" {...todayActions} />
      </Suspense>
    </SurfaceBoundary>
  )
  const canStart = library && !next && pending < 0 && !hasBoard && !draft.trim() && !thread.draft
  async function release(id: number) {
    const saved = await flush()
    if (generation.current !== id || currentRequest.current) return
    if (saved) working(false)
    else notify('Retry save')
  }
  async function submit(
    mode: 'send' | 'start' | 'steer' | 'check',
    checkpoint?: Checkpoint,
    directQuestion?: string,
    request?: 'next' | 'recall',
    targetModuleId?: string,
  ) {
    setDeskNotice('')
    setNotice('')
    // A message that starts with / runs a command and never reaches the teacher, even mid-reply.
    let typed = draft
    if (!checkpoint && !directQuestion && (mode === 'send' || mode === 'steer')) {
      const slash = parseSlash(draft)
      // The note under the message box already says why a blocked or unknown command did nothing.
      if (slash.kind === 'command') {
        if (unavailableCommand(slash.command.id)) return
        // /today opens Today itself; every other command starts an action and steps aside.
        if (slash.command.id !== 'today') dismissToday()
        compose('')
        // Run against the next render, so a teacher command sees the cleared box rather than "/next".
        const { command } = slash
        window.setTimeout(() => latest.current.runCommand(command, slash.arg))
        return
      }
      if (slash.kind === 'partial' || slash.kind === 'unknown') return
      if (slash.kind === 'escaped') typed = slash.text
    }
    const steering = mode === 'steer'
    if (
      otherTeacher ||
      (steering ? !sending || !currentRequest.current : busy) ||
      thread.entries.length >= 500
    )
      return
    if (!checkpoint && !directQuestion && (mode === 'start' ? !canStart : !typed.trim())) return
    const question =
      directQuestion ??
      (steering
        ? steerQuestion(thread.draft, typed)
        : mode === 'start'
          ? firstLessonRequest
          : typed)
    if (question.length > 4000) {
      fail('Shorten your direction to fit the 4,000 character message limit.')
      return
    }
    // A turn or local answer is work starting, so Today steps aside and the reply has the desk
    // to land on. No-op sends above never close it.
    dismissToday()
    // A mentioned card is opened before anything else: the question is about it, so it
    // belongs to the teacher rather than a bank lookup.
    if (!checkpoint && !directQuestion && mode === 'send' && !targetModuleId) {
      const mentioned = findMentions(question, quickItems(journal.data, 'mention'))
      const opened = mentioned.map((item) => openQuickItem(item)).filter((id): id is string => !!id)
      if (opened.length) targetModuleId = opened[0]
    }
    // A clearly lookup-shaped question with a confirmed entry behind it is answered
    // here, without preparing or sending anything.
    if (!checkpoint && !directQuestion && mode === 'send' && !targetModuleId) {
      const answer = localAnswer(question, journal.data.bank ?? [], journal.data)
      if (answer.reason) {
        say(answer.reason)
        return
      }
      if (answer.match) {
        answerLocally(question, answer.match.entry)
        return
      }
    }
    const teacherPermission = sittingAllows(journal.data, checkpoint ? 'teacher-check' : 'composer')
    if (!teacherPermission.allowed) {
      say(teacherPermission.refusal)
      return
    }
    if (!checkpoint && (question !== thread.draft || thread.nextDraft !== undefined)) {
      const keepDraft =
        directQuestion && (thread.nextDraft?.trim() || thread.draft.trim()) ? (thread.nextDraft ?? thread.draft) : undefined
      update({ draft: question, nextDraft: keepDraft })
    }
    const rawSnapshot = journal.data
    const snapshot: Subject = rawSnapshot.workspace
      ? rawSnapshot
      : { ...rawSnapshot, workspace: ensureWorkspace(rawSnapshot) }
    closeOffer(true)
    setTileUndo({})
    const id = ++generation.current
    currentRequest.current = true
    following.current = true
    working(true)
    checkStep(checkpoint)
    setBusyModuleId(targetModuleId ?? null)
    if (!checkpoint && !targetModuleId) input.current?.focus({ preventScroll: true })
    setBusy(true)
    setBusySince(Date.now())
    setReplyLanded(false)
    setStage(steering ? 'Redirecting' : 'Preparing message')
    fail('')
    announceArrival('')
    announceChanges('')
    let started = false
    try {
      if (steering) await port.cancel()
      if (id !== generation.current) return
      const revision = await flush()
      if (id !== generation.current) return
      if (!revision) throw Error()
      const reviewingStep=checkpoint?.location==='exercise'&&retries(mainThread(snapshot))
      const rawFocus = checkpoint
        ? (() => {
            const parsed = JSON.parse(checkpoint.focus)
            return JSON.stringify({
              ...parsed,
              ...(reviewingStep ? { revisit: reviewingStep } : {}),
              ...(targetModuleId ? { moduleId: targetModuleId } : {}),
            })
          })()
        : undefined
      const sharedFocus = checkpoint ? (rawFocus && rawFocus.length <= 12000 ? rawFocus : checkpoint.focus) : undefined
      const share: Share = {
        id: data.id,
        revision,
        install,
        model,
        refs,
        // Notes travel on lesson turns, where the prompt explains them; a checkpoint review is a
        // short, separate lane that never sees them (ADR 14).
        ...(checkpoint
          ? lessonContext(snapshot, sessionStart, refs, request, targetModuleId)
          : lessonShare(snapshot, sessionStart, refs, request, targetModuleId)),
        ...(checkpoint ? { check: checkpoint.check, focus: sharedFocus!, catalog: false, proposal: false } : {}),
        brief: learnerBrief(snapshot, profile, Date.now(), localDay(), fastCheck(sharedFocus) ? 'check' : 'lesson'),
      }
      share.model = laneModel(teacher, model, { check: fastCheck(sharedFocus), folder: share.folder })
      if (revision !== share.revision) throw Error()
      const approved = await port.preview(share)
      if (id !== generation.current) return
      const missing = share.folder ? (port.folder?.unavailable?.(data.id) ?? 0) : 0
      setUnavailable(missing)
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
          fail('Your uploads are still available. Open the files button at the bottom of the chat to check for changes.')
        }
      }
      if (id !== generation.current) return
      const unchanged = mainThread(snapshot).entries[thread.current]?.work===mainThread(journal.data).entries[thread.current]?.work&&mainThread(journal.data).current===thread.current
      const liveWithWs = journal.data.workspace ? journal.data : { ...journal.data, workspace: ensureWorkspace(journal.data) }
      const turn = finishTurn(snapshot, liveWithWs, reply, share, localClock())
      if (turn.reason) {
        say(turn.reason)
        return undefined
      }
      edit(turn.data)
      // The reply is on the desk: the teacher may perform now, even while a profile note is still saving.
      setReplyLanded(true)
      const landed = mainThread(turn.data).entries.length - 1
      const offered = (turn.data.bank ?? [])
        .slice(snapshot.bank?.length ?? 0)
        .filter((item) => item.by === 'teacher' && item.status !== 'confirmed')
      if (offered.length) {
        setSuggestionOffer({ reply: mainThread(turn.data).entries[landed]!, rows: offered })
      } else {
        setSuggestionOffer(undefined)
      }
      const items: SavedChip[] = turn.saved
        .filter((change) => change.kind !== 'module')
        .map((change) => ({
          label: change.label,
          undo: change.undo && (() => edit(change.undo!(journal.data))),
          refusal: change.refusal,
          item: change.item,
        }))
      pushChip(items, landed)
      const modChange = turn.saved.find((c) => c.kind === 'module')
      if (turn.workspaceResult?.updatedModuleId && modChange?.undo) {
        const modId = turn.workspaceResult.updatedModuleId
        const undoFn = modChange.undo
        setTileUndo((prev) => ({
          ...prev,
          [modId]: {
            label: modChange.label,
            undo: () => {
              const refusal =
                modChange.refusal?.(journal.data) ??
                (modChange.item ? changedSince(modChange.item, journal.data) : undefined)
              if (refusal) {
                announceChanges(refusal)
                return
              }
              edit(undoFn(journal.data))
              setTileUndo((curr) => {
                const copy = { ...curr }
                delete copy[modId]
                return copy
              })
            },
          },
        }))
      }
      const tilesShown = [
        ...(turn.workspaceResult?.spawned ?? []),
        turn.workspaceResult?.updatedModuleId,
        turn.workspaceResult?.anchored?.moduleId,
      ].filter((m): m is string => !!m)
      showTiles(tilesShown)
      // When a reply lands inside a module's chat (e.g. Hint or an in-module question without a
      // separate inline pointer note), open that module's chat so the learner sees it immediately.
      // Never steal focus during a Guided exercise step check (MathBench shows its feedback inline).
      if (turn.workspaceResult?.anchored && checkpoint?.location !== 'exercise') {
        const aMod = ensureWorkspace(turn.data).modules.find((m) => m.id === turn.workspaceResult!.anchored!.moduleId)
        const hasInlineNote = aMod?.notes.some((n) => n.id === turn.workspaceResult!.anchored!.noteId)
        if (aMod && !hasInlineNote && aMod.chat?.length) {
          setAskOpenId(aMod.id)
        }
      }
      const spawned = reply.plan ? [] : (turn.workspaceResult?.spawned ?? [])
      if (spawned.length) {
        setTileArrivals((waiting) => [...waiting.filter((k) => !spawned.includes(k)), ...spawned])
        const firstNew = ensureWorkspace(turn.data).modules.find((m) => m.id === spawned[0])
        if (firstNew) {
          const drawings = new Set(['canvas', 'plot', 'ode', 'diagram'])
          const prefix =
            firstNew.kind === 'reference'
              ? 'New reference: '
              : firstNew.kind === 'document'
                ? 'Opened file: '
                : firstNew.kind === 'walkthrough'
                  ? 'New walkthrough: '
                  : drawings.has(firstNew.tool.kind)
                    ? 'New drawing: '
                    : 'New practice: '
          announceArrival(prefix + firstNew.title)
        }
      }
      if (turn.workspaceResult?.anchored) {
        setPulse({
          moduleId: turn.workspaceResult.anchored.moduleId,
          target: turn.workspaceResult.anchored.target,
          key: turn.workspaceResult.anchored.noteId,
        })
      } else if (turn.workspaceResult?.updatedModuleId) {
        setPulse({
          moduleId: turn.workspaceResult.updatedModuleId,
          key: 'upd-' + Date.now(),
        })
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
        const profileItems: SavedChip[] = []
        if (!before || !applied) profileItems.push({ label: 'Couldn’t save to your profile' })
        else if (JSON.stringify(applied.profile) !== JSON.stringify(before)) {
          const previous = before
          try {
            await save(applied.profile)
            setProfile(applied.profile)
            const afterProfile = applied.profile
            profileItems.push({
              label: 'Saved to your profile',
              refusal: () =>
                JSON.stringify(profileNow.current) !== JSON.stringify(afterProfile)
                  ? 'This changed again since. Undo the newer change first.'
                  : undefined,
              undo: () => {
                if (JSON.stringify(profileNow.current) !== JSON.stringify(afterProfile)) {
                  announceChanges('This changed again since. Undo the newer change first.')
                  return
                }
                setProfile(previous)
                void save(previous).catch(() => fail('Couldn’t undo the profile change. Open your profile to edit it.'))
              },
            })
          } catch {
            profileItems.push({ label: 'Couldn’t save to your profile' })
          }
        }
        if (id === generation.current && profileItems.length) pushChip(profileItems, landed)
      }
      const shown = turn.reply
      // A new or changed tile is what the learner asked to see, so the desk comes back into view.
      if(!shown.plan&&(shown.tool&&!checkpoint||tilesShown.length)){
        showHistory(false)
        if(tilesShown.length)reveal()
      }
      if((!checkpoint||checkpoint.location==='walkthrough')&&showBench&&unchanged&&location.current.visible&&location.current.page==="Learn"){
        requestAnimationFrame(()=>log.current?.scrollIntoView?.({block:'nearest'}))
      }
      if (!location.current.visible) notify('Reply ready')
      else if (location.current.page !== 'Learn') mark(true)
      return shown
    } catch (problem) {
      if (id === generation.current && !location.current.visible) notify('No reply · Draft saved')
      const plan = started ? teacherTrouble(problem, teacher, { check: !!checkpoint, folder: library }) : undefined
      setTrouble(plan?.trouble)
      if (id === generation.current)
        fail(
          plan ? plan.message : started
            ? 'No usable reply. Your draft is here. Check the connection with the model button, then try again.'
            : library
              ? 'Open the files button at the bottom of the chat to check for changes, then retry your question.'
              : 'Couldn’t prepare this question. Check your save and try again.',
        )
    } finally {
      if (id === generation.current) {
        currentRequest.current = false
        setBusy(false)
        setBusyModuleId(null)
        checkStep(undefined)
        void release(id)
      }
    }
  }
  function stop() {
    if (!currentRequest.current) return
    const id = ++generation.current
    currentRequest.current = false
    Promise.resolve(port.cancel()).catch(() => fail('Couldn’t confirm the stop. Wait a moment before resending.'))
    setBusy(false)
    checkStep(undefined)
    void release(id)
    if (checking) {
      fail('Stopped checking. Your work is still here.')
      return
    }
    fail('Stopped. You can edit and resend your question.')
    if (narrow && !showChat) {
      setDrawing(false)
      focusDraft.current = true
    } else input.current?.focus()
  }
  useEffect(() => {
    if (!busy || !visible) return
    const interrupt = (e: KeyboardEvent) => {
      const inAskBar = e.target instanceof Element && !!e.target.closest('.module-chat')
      // The lookup card closes itself on Escape; that key is never also a stop.
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !inAskBar &&
        !e.isComposing &&
        !document.querySelector('dialog[open]') &&
        !document.querySelector('.bank-lookup')
      ) {
        e.preventDefault()
        stop()
      }
    }
    window.addEventListener('keydown', interrupt)
    return () => window.removeEventListener('keydown', interrupt)
  }, [busy, stage, visible, narrow, showChat])
  // The desk is up: quietly fetch the chunks a keystroke opens with, while nothing is waiting.
  useEffect(() => {
    if (visible) warmOpenedSurfaces()
  }, [visible])
  // ⌘K commands, ⌘O open, ⌘S save, ⌘, settings. Local only: none of these sends anything to the teacher.
  useEffect(() => {
    if (!visible) return
    const sitting = activeSitting(journal.data)
    const keys = (e: KeyboardEvent) => {
      const mac = isMac()
      const chord = (e.metaKey || (!mac && e.ctrlKey)) && !e.altKey && !e.shiftKey && !e.isComposing
      const key = e.key.toLowerCase()
      // Slash commands belong to the composer, which is unmounted in a sitting. A bare slash
      // from the sitting surface says why instead of opening anything.
      if (sitting && !chord && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target
        if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"], dialog[open]')) return
        e.preventDefault()
        setSittingNotice('Help is off during the sitting.')
        return
      }
      if (!chord) return
      if (key !== 'k' && key !== 'o' && key !== 's' && key !== ',') return
      e.preventDefault()
      if (document.querySelector('dialog[open]')) return
      if (sitting) {
        if (key === ',') showSubjectSettings(true)
        else setSittingNotice('Help is off during the sitting.')
        return
      }
      if (key === ',') showSubjectSettings(true)
      else if (key === 's') saveFocused()
      else if (key === 'k') {
        // In an answer field the same chord looks something up: the palette is already
        // scoped to the bank, and the entry will be read beside the answer, never typed in.
        const field =
          document.activeElement instanceof HTMLElement
            ? document.activeElement.closest<HTMLElement>('[data-answer-field]')
            : null
        answerTarget.current = field
        showPalette(field ? 'bank' : 'all')
      } else {
        answerTarget.current = null
        showPalette('open')
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  if (!visible) return null
  // A sitting takes over the whole room below the subject bar: this is the one early branch,
  // so no desk, composer, chat, sheet, practice card, bank, palette, Today or overlay mounts.
  const sitting = activeSitting(data)
  if (sitting) {
    const finishSitting = (kind: 'submit' | 'abandon') => {
      const result =
        kind === 'submit'
          ? submitSitting(journal.data, localClock(), (at) => localDay(new Date(at)))
          : abandonSitting(journal.data, localClock())
      if (result.reason) {
        setSittingNotice(result.reason)
        return
      }
      setSittingNotice('')
      edit(result.data)
      if (kind === 'submit') showExam({ mode: 'blind' })
    }
    const answerSittingItem = (itemId: string, input: string) => {
      const result = answerSitting(journal.data, itemId, input, localClock().now)
      if (result.reason) {
        setSittingNotice(result.reason)
        return
      }
      edit(result.data)
    }
    const flagSittingItem = (itemId: string, flagged = true) => {
      const result = flagSitting(journal.data, itemId, flagged, localClock().now)
      if (result.reason) {
        setSittingNotice(result.reason)
        return
      }
      edit(result.data)
    }
    const toggleSitting = () => {
      const result = toggleSittingClock(journal.data)
      if (result.reason) {
        setSittingNotice(result.reason)
        return
      }
      edit(result.data)
    }
    return (
      <AccessScaleProvider scale={typeScale}>
        <main ref={roomRoot} className="study-room" data-folder={folderColor(data.id)} {...accessData(data.access)}>
          <div className="study-top">
            <button
              className="subjects-back"
              onClick={async () => {
                if (await flush()) {
                  leave()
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
            <button className="book-open" onClick={() => showSubjectSettings(true)}>
              Settings
            </button>
          </div>
          <p className="sitting-notice" role="status" aria-live="polite">
            {sittingNotice}
          </p>
          <SittingBoundary onAbandon={() => finishSitting('abandon')}>
            <Suspense fallback={<SittingFallback onAbandon={() => finishSitting('abandon')} />}>
              <SittingSurface
                data={data}
                sitting={sitting}
                answer={answerSittingItem}
                flag={flagSittingItem}
                toggleClock={toggleSitting}
                onSubmit={() => finishSitting('submit')}
                onAbandon={() => finishSitting('abandon')}
              />
            </Suspense>
          </SittingBoundary>
          {subjectSettings && (
            <SurfaceBoundary close={() => showSubjectSettings(false)}>
              <Suspense fallback={null}>
                <SubjectSettings
                  data={data}
                  close={() => showSubjectSettings(false)}
                  save={savePacks}
                  saveContract={saveContract}
                  saveAccess={saveAccess}
                />
              </Suspense>
            </SurfaceBoundary>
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
                      leave()
                    }
                  }}
                >
                  Retry save
                </button>
                <button
                  onClick={() => {
                    confirmLeave(false)
                    leave()
                  }}
                >
                  Leave without saving
                </button>
              </div>
            </Modal>
          )}
        </main>
      </AccessScaleProvider>
    )
  }
  const provider = providerName(model)
  // A quick question in one module's chat: the fast lane, beside any lesson turn, never touching the desk.
  async function sendChat(moduleId: string, text: string) {
    if (chatBusyId || !port.chat || !port.previewChat) return
    const permission = sittingAllows(journal.data, 'chat')
    if (!permission.allowed) {
      setChatErrors((e) => ({ ...e, [moduleId]: permission.refusal }))
      say(permission.refusal)
      return
    }
    const about = chatAbouts[moduleId]
    const before = ensureWorkspace(journal.data).modules.find((m) => m.id === moduleId)
    if (!before) return
    const added = addChatMessage(journal.data, moduleId, { from: 'learner', text, ...(about ? { about } : {}), at: Date.now() })
    if (added.reason) {
      setChatErrors((e) => ({ ...e, [moduleId]: added.reason! }))
      say(added.reason)
      return
    }
    edit(added.data)
    setAskDrafts((d) => ({ ...d, [moduleId]: '' }))
    setChatAbouts((a) => ({ ...a, [moduleId]: undefined }))
    setChatErrors((e) => ({ ...e, [moduleId]: '' }))
    setChatTrouble((t) => ({ ...t, [moduleId]: undefined }))
    setChatStream((c) => ({ ...c, [moduleId]: '' }))
    setChatBusyId(moduleId)
    try {
      const revision = await flush()
      if (!revision) throw 'Your question could not be saved. Try again.'
      const live = journal.data
      const mod = ensureWorkspace(live).modules.find((m) => m.id === moduleId) ?? before
      // An unshareable module is named only: its content never leaves the app.
      const base = canShareModule(live, mod, refs)
        ? describeModuleFocus(mod, live)
        : { moduleId: mod.id, moduleKind: mod.kind, title: mod.title }
      // Module chat is a quick lane whose prompt doesn't cover notes, so it sends none (ADR 14).
      const { since: _since, ...context } = lessonContext(live, sessionStart, refs, undefined, moduleId)
      const share: Share = {
        id: data.id,
        revision,
        install,
        model,
        refs,
        ...context,
        previous: false,
        catalog: false,
        proposal: false,
        check: text,
        focus: chatFocus(base, before, about),
        brief: learnerBrief(live, profile, Date.now(), localDay(), 'check'),
      }
      share.model = laneModel(teacher, model, { chat: true })
      const board =
        mod.kind === 'activity'
          ? { tool: mod.tool, work: mod.work }
          : mod.kind === 'walkthrough' && mod.companion
            ? { tool: mod.companion, work: mod.companionWork ?? blankWork }
            : (() => {
                const act = ensureWorkspace(live).modules.find((m) => m.open && m.kind === 'activity')
                return act?.kind === 'activity' ? { tool: act.tool, work: act.work } : undefined
              })()
      const approved = await port.previewChat(share)
      const raw = await port.chat(share, approved, (soFar) =>
        setChatStream((c) => ({ ...c, [moduleId]: holdBackText(soFar, board, true).text })),
      )
      const held = holdBackText(raw.trim(), board)
      const stored = addChatMessage(journal.data, moduleId, {
        from: 'teacher',
        text: held.text.slice(0, 8000),
        ...(held.spoiler ? { spoiler: held.spoiler.slice(0, 8000) } : {}),
        at: Date.now(),
      })
      if (stored.reason) {
        setChatErrors((e) => ({ ...e, [moduleId]: stored.reason! }))
        say(stored.reason)
        return
      }
      edit(stored.data)
    } catch (problem) {
      if (problem !== 'Stopped.' && problem !== 'Cancelled') {
        const plan = teacherTrouble(problem, teacher, { chat: true })
        setChatTrouble((t) => ({ ...t, [moduleId]: plan?.trouble }))
        setChatErrors((e) => ({ ...e, [moduleId]: plan?.message ?? (typeof problem === 'string' ? problem : 'The answer didn’t arrive. Try again.') }))
      }
    } finally {
      setChatBusyId(null)
      setChatStream((c) => ({ ...c, [moduleId]: '' }))
    }
  }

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
    void submit('check',{location:'walkthrough',focus,check:walkthroughAsk})
  }
  const hintLevelAt = (at: ReturnType<typeof stepAt>) => {
    const help = data.pendingHelp
    return at && help && help.thread === at.thread && help.board === at.board && help.step === at.step ? help.hint : 0
  }
  // Remember the Beat a bank read belongs to: the focused card when it is a live Beat.
  function noteBankOrigin(live: Subject) {
    const workspace = ensureWorkspace(live)
    const origin = workspace.modules.find((module) => module.id === workspace.focused)
    if (
      origin?.kind === 'activity' &&
      origin.tool.kind === 'beat' &&
      origin.open &&
      !origin.minimized &&
      !isPracticeCopy(origin)
    )
      bankOriginModuleId.current = origin.id
  }

  // One reply's inline offer; its state is owned by the visible room and passed as props.
  const offerSlot = (entry: Entry) =>
    suggestionOffer?.reply === entry ? (
      <Suspense fallback={null}>
        <SuggestionOfferSlot
          offer={suggestionOffer}
          entry={entry}
          say={say}
          bank={bankState.entries}
          dismissed={bankState.offerDismissed(suggestionOffer.rows)}
          undoInfo={bankState.info}
          keep={bankState.confirm}
          undo={bankState.undo}
          dismiss={(entryId) => bankState.dismissOffer(suggestionOffer.rows, entryId)}
          reveal={bankState.openBank}
          revealMore={() => bankState.openBank()}
        />
      </Suspense>
    ) : null

  // Reading an entry beside an open answer marks this attempt with a reference. It never
  // writes into the answer, and it never messages the teacher. The block key keeps it on the
  // checkpoint whose field read it, never on every later checkpoint in the same Beat.
  function pickBankEntry(chosen: BankEntry, query = '') {
    const target = answerTarget.current
    const live = journal.data
    const permission = sittingAllows(live, 'lookup', { entryId: chosen.id })
    if (!permission.allowed) {
      say(permission.refusal)
      return
    }
    const sheetEntryIds = live.sheet?.entryIds ?? []
    // No answer field open: reveal the entry in the Bank module itself.
    if (!target?.isConnected) {
      openBankEntry(chosen.id)
      return
    }
    const block = target?.closest('[data-answer-block]')?.getAttribute('data-answer-block') ?? undefined
    const readOnly = target instanceof HTMLTextAreaElement && target.readOnly
    const rect = target?.isConnected ? target.getBoundingClientRect() : undefined
    const place = rect
      ? {
          top: Math.max(8, Math.min(rect.top, window.innerHeight - 340)),
          left: Math.max(8, Math.min(rect.right + 12, window.innerWidth - 360)),
        }
      : undefined
    // The Practice card's field is not a Beat tile, so its lookup is read and recorded by the
    // card itself: the same chord, the same card, and the same reference help on the attempt.
    if (target?.isConnected && target.closest('[data-practice-field]')) {
      setPracticeLookup({
        entry: chosen,
        countsAsHelp: lookupCountsAsHelp(chosen, sheetEntryIds),
        ...(place ? { at: place } : {}),
      })
      return
    }
    let countsAsHelp = false
    if (target?.isConnected && !readOnly && block && lookupCountsAsHelp(chosen, sheetEntryIds)) {
      const tileId = target.closest('[data-tile-id]')?.getAttribute('data-tile-id')
      const mod = ensureWorkspace(live).modules.find((m) => m.id === tileId)
      const at = mod ? stepAt(live, mod) : undefined
      if (mod?.kind === 'activity' && at && !isPracticeCopy(mod)) {
        edit(noteHelp(live, at, 'reference', { block }))
        countsAsHelp = true
      }
    }
    setLookup({
      entry: chosen,
      countsAsHelp,
      ...(block ? { block } : {}),
      ...(place ? { at: place } : {}),
    })
  }
  function closeLookup() {
    setLookup(undefined)
    if (answerTarget.current?.isConnected) answerTarget.current.focus()
  }
  // Why a `/f` bank match cannot become a local answer yet, in the same wording as unavailable commands.
  function bankEntryBlocked() {
    if (busy || locked) return 'Wait for the current reply to finish.'
    if (full) return 'This subject has reached its limit of 500 entries. Your work is saved.'
    return undefined
  }
  // Choosing a `/f` bank match in the chat bar opens the one Bank module at that entry,
  // expanded and focused, rather than making the learner go looking for it.
  function openBankEntryFromComposer(entry: BankEntry, _query: string) {
    const blocked = bankEntryBlocked()
    if (blocked) {
      say(blocked)
      return
    }
    compose('')
    if (todayOpen) dismissToday()
    bankState.openBank(entry.id)
  }
  const offer = !reviewing && !offerClosed && !busy && !thread.returnTo && !todayFullOpen ? openingOffer(data, localDay()) : undefined
  function tryOne() {
    closeOffer(true)
    const text = 'Give me one fresh question on what I needed help with last time.'
    const context = lessonContext(journal.data, sessionStart, refs)
    if (!entry.tool || !context.focus) {
      void submit('send', undefined, text, 'recall')
      return
    }
    const visible = JSON.parse(context.focus)
    delete visible.explanation
    void submit('check', { location: 'walkthrough', focus: JSON.stringify({ ...visible, request: 'recall' }), check: text })
  }
  function nextExercise() {
    void submit('send', undefined, 'Give me the next exercise.', 'next')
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
    if (revealBlocked()) return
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
    if (revealBlocked()) return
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
  function validWalkthroughAt(at?: number) {
    if (at === undefined || !syncCanvas) return undefined
    const { min, max } = syncCanvas.control
    return at >= min && at <= max ? at : undefined
  }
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
                  {!hasBoard && !todayOpen && (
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
                    // A local card the bank wrote: the live entry while that is still confirmed,
                    // otherwise the snapshot it kept so the answer never depends on the bank.
                    const snapshot = e.bankAnswer
                    const live = snapshot && e.bankId ? confirmedBank.get(e.bankId) : undefined
                    const bankAnswer = snapshot
                      ? { entry: live ?? { id: e.bankId ?? '', ...snapshot }, stale: !live }
                      : undefined
                    // The card claims it counts only while that exact reference is still pending:
                    // settling the attempt or starting a variant clears it with the help.
                    const countedBlock =
                      e.bankId && e.question ? countedAnswers.current.get(bankAnswerKey(e.bankId, e.question)) : undefined
                    const countsNow =
                      !!countedBlock && data.pendingHelp?.reference === true && data.pendingHelp.block === countedBlock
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
                                    ? 'Prentis'
                                    : modelNames[e.model ?? teacherModels[0]]}
                              </small>
                            )}
                            {bankAnswer ? (
                              <Suspense fallback={null}>
                                <BankAnswer
                                  entry={bankAnswer.entry}
                                  stale={bankAnswer.stale}
                                  counted={countsNow}
                                  disabled={busy || !!otherTeacher || full}
                                  askTeacher={() => askTeacherInstead(e)}
                                  openInBank={
                                    bankAnswer.stale
                                      ? undefined
                                      : () => bankState.openBank(bankAnswer.entry.id)
                                  }
                                />
                              </Suspense>
                            ) : (
                              <p>
                                {library && thread.entries.length === 1 && e.origin === 'local' && !e.tool ? (
                                  'Your teacher can use the ' +
                                  (rawFiles.length === 1 ? 'file' : 'files') +
                                  ' you added. What would you like to be ready for?'
                                ) : (
                                  <MathText>{e.text}</MathText>
                                )}
                              </p>
                            )}
                            {e.spoiler && (
                              <button className="suggestion" disabled={locked} onClick={() => showSpoiler(i)}>
                                Show anyway
                              </button>
                            )}
                            {e.parkId && data.parked?.some((p) => p.id === e.parkId) && (
                              <button
                                className="suggestion"
                                disabled={locked}
                                onClick={() => {
                                  // Staying on the parked step brings its board back into view.
                                  edit(unpark(journal.data, e.parkId!))
                                  changePane(true)
                                }}
                              >
                                Stay on this
                              </button>
                            )}
                            {chips?.entry === i &&
                              chips.items.map((chip) => (
                                <span className="saved-chip" key={chip.id} role="status">
                                  <span>{chip.label}</span>
                                  {chip.error && (
                                    <span className="saved-chip-reason" role="alert">
                                      {chip.error}
                                    </span>
                                  )}
                                  {chip.undo && (
                                    <>
                                      {' · '}
                                      <button disabled={locked} onClick={() => undoLoggedChange(chip.id)}>
                                        Undo
                                      </button>
                                    </>
                                  )}
                                </span>
                              ))}
                            {offerSlot(e)}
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
                      <TeacherStatus stage={stage} since={busySince} />
                    </article>
                  )}
                  {unavailable > 0 && (
                    <p role="alert">
                      {unavailable === 1 ? 'One file is' : unavailable + ' files are'} missing or changed.
                      Open the files button at the bottom of the chat to check for updates.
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
                  {error && trouble && teacher && <TeacherSwitch teacher={teacher} trouble={trouble} switched={(text) => { fail(''); setDeskNotice(text) }} />}
                  {thread.entries.length >= 500 && (
                    <p role="alert">This subject has reached its limit of 500 entries. Your work is saved.</p>
                  )}
                </div>
  )
  const room = (
    <AccessScaleProvider scale={typeScale}>
    <main ref={roomRoot} className="study-room" data-folder={folderColor(data.id)} {...accessData(data.access)}>
      <div className="study-top" role="region" aria-label="Subject top bar">
        <button
          className="subjects-back"
          disabled={locked}
          onClick={async () => {
            if (await flush()) {
              leave()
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
        <SubjectTabs page={page} go={go} disabled={locked} />
        {interviewEnabled(data) && <button type="button" className="book-open" onClick={() => setInterview({})}>Interview</button>}

        <span className="top-spacer" aria-hidden="true" />
        {page === 'Learn' && hasBoard && (
          <div className="board-tools">
            {showBench && ws.modules.some((m) => m.open && !m.minimized && m.kind === 'activity' && m.tool.kind !== 'beat') && (
              <PracticeMode onSitting={!examBusy && examDate(data) && subjectItems(data).length
                ? () => openExam('sit') : undefined} />
            )}
            <button
              type="button"
              className="panel-toggle"
              ref={(el) => {
                view.openDrawing.current = el
                view.backToChat.current = el
              }}
              aria-label="Chat log"
              aria-pressed={!showBench}
              title={showBench ? 'Show chat log' : 'Show workbench'}
              onClick={() => changePane(!showBench)}
            >
              <PanelRight aria-hidden="true" />
              <span>Chat log</span>
            </button>
          </div>
        )}
        {status === 'Not saved' && (
          <span className="save-failure" role="alert">
            <small className="save-status" data-save="Not saved" title={saveError || undefined}>
              Not saved{saveError ? ' · ' + saveError : ''}
            </small>
            <button className="retry-save" onClick={() => void release(generation.current)}>
              Retry save
            </button>
          </span>
        )}
        {busy && currentRequest.current && (page !== 'Learn' || (narrow && !showChat)) && (
          <button
            className="interrupt"
            aria-label="Stop reply"
            onClick={stop}
          >
            <Square />
            <span>{stage}… · </span>Stop
          </button>
        )}
        {unread && <button onClick={() => go('Learn')}>Reply ready</button>}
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
      <p className="arrival-announce" aria-live="polite">{bankNote}</p>
      <p className="arrival-announce" aria-live="polite">{changeNote}</p>
      <div className="workspace guide-workspace">
        {page === 'Progress' ? (
          <SurfaceBoundary close={() => go('Learn')}>
            <Suspense fallback={<p className="viewer-loading" role="status">Opening progress…</p>}>
              <SubjectProgress
                port={port}
                data={data}
                topic={topic}
                pick={pick}
                go={go}
                ask={ask}
                open={open}
                materials={materials}
                start={start}
                viewingFile={viewingFile}
                onViewFile={setViewingFile}
                bank={bankState}
                edit={edit}
                openParked={(parkId) => {
                  stop()
                  edit(unpark(journal.data, parkId))
                  go('Learn')
                  showActivity()
                }}
                withdrawDispute={withdrawKeyDispute}
                showProfile={port.loadProfile ? () => showProfileView(true) : undefined}
                focus={progressFocus}
                keepDraft={keepWatchDraft}
                draftOffer={draftOffer}
                openReview={openPractice}
                openExam={examBusy ? undefined : openExam}
                today={plan}
                startToday={startTodayLead}
                todayLoadFailed={todayLoadFailed}
                retryToday={retryToday}
                onOpenDocument={openDocumentOnDesk}
                calibrate={() => {
                  stop()
                  setDrawing(false)
                  edit(planOlderSubject(data))
                  go('Learn')
                  focusDraft.current = true
                }}
              />
            </Suspense>
          </SurfaceBoundary>
        ) : page === 'Library' ? (
          <SurfaceBoundary close={() => go('Learn')}>
            <Suspense fallback={<p className="viewer-loading" role="status">Opening library…</p>}>
              <SubjectLibrary
                port={port}
                data={data}
                busy={busy}
                section={librarySection}
                onSection={setLibrarySection}
                changes={changeLog.map(change => ({ ...change, label: change.historyLabel ?? change.label }))}
                onUndoChange={undoLoggedChange}
                bank={bankState}
                onReadBankEntry={bankEntryRead}
                onRevealBankEntry={(entry) => openBankEntry(entry.id)}
                onOpenSaved={(id) => {
                  const opened = openSaved(journal.data, id, Date.now())
                  if (!opened) return
                  dismissToday()
                  edit(opened.data)
                  showTiles([opened.moduleId])
                  go('Learn')
                  showHistory(false)
                }}
                onRenameSaved={(id, name) => edit(renameSaved(journal.data, id, name))}
                onRemoveSaved={removeSavedFromLibrary}
                onOpenModule={(id) => {
                  dismissToday()
                  edit(openModule(journal.data, id))
                  go('Learn')
                  showHistory(false)
                }}
                onDeleteModule={(id) => {
                  if (maximizedId === id) setMaximizedId(undefined)
                  edit(deleteModule(journal.data, id))
                }}
                onSaveModule={(id) => {
                  const mod = ensureWorkspace(journal.data).modules.find((m) => m.id === id)
                  if (mod) nameCard({ moduleId: id, suggested: suggestSavedName(journal.data, mod, localDay()) })
                }}
                onOpenPage={(ti, i) => {
                  const changed = continueBoard(journal.data, ti, i, boardScroll.current)
                  if (changed === journal.data) {
                    fail('This reference could not be reopened. Your board is unchanged.')
                    return
                  }
                  dismissToday()
                  edit(changed)
                  go('Learn')
                  showActivity()
                }}
                onReviewPage={(ti, i) => {
                  const thread = journal.data.threads[ti]
                  if (!thread) return
                  const found = subjectHistory(journal.data)
                    .flatMap((t) => t.items)
                    .find(
                      (candidate) =>
                        candidate.threadId === thread.id &&
                        candidate.index === i &&
                        !!candidate.entry.tool,
                    )
                  if (found) open(found)
                }}
                onWriteAnnotation={(ti, i, annotation) =>
                  edit({
                    threads: journal.data.threads.map((t, j) =>
                      j !== ti
                        ? t
                        : { ...t, entries: t.entries.map((e, k) => (k === i ? { ...e, annotation } : e)) },
                    ),
                  })
                }
                onOpenDocument={openDocumentOnDesk}
                onAsk={ask}
                onEdit={(next) => edit(next)}
                materials={materials}
                viewingFile={viewingFile}
                onViewFile={setViewingFile}
              />
            </Suspense>
          </SurfaceBoundary>
        ) : practiceOpen ? (
          // The card is a focused panel in the desk's own region rather than a workspace tile:
          // a real desk slot would mean a new module kind, and review is one task from start
          // to done, not a card the learner keeps and arranges. The card itself is the one
          // labelled Review landmark; the shell is only its slot.
          <div className="practice-shell">
            <SurfaceBoundary
              close={() => {
                showPractice(false)
                setPracticeLookup(undefined)
              }}
            >
              <Suspense fallback={<p className="practice-loading" role="status">Opening review…</p>}>
                <PracticeCard
                  data={data}
                  now={localClock().now}
                  day={localDay()}
                  dayOf={(at) => localDay(new Date(at))}
                  record={recordPractice}
                  defer={deferPractice}
                  hold={holdPractice}
                  close={() => {
                    showPractice(false)
                    setPracticeLookup(undefined)
                  }}
                  lookup={practiceLookup}
                  closeLookup={closePracticeLookup}
                  openInterviewRetry={(retry) => {
                    showPractice(false)
                    setPracticeLookup(undefined)
                    setInterview({ retry })
                  }}
                  openInBank={(entryId) => {
                    showPractice(false)
                    setPracticeLookup(undefined)
                    bankState.openBank(entryId)
                  }}
                />
              </Suspense>
            </SurfaceBoundary>
          </div>
        ) : showDesk ? (
          <section ref={view.panes} className={'guide-panes panes whiteboard desk-shell' + (todayBarOpen ? ' has-today-bar' : '')}>
            {thread.returnTo && (
              <div className="return-strip">
                <small>Viewing from Library · Your current draft is saved.</small>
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
            )}
            {todayBarOpen &&
              (plan || todayLoadFailed ? (
                todayBarView
              ) : (
                <div className="today-bar-slot" aria-hidden="true" />
              ))}
            {(() => {
              const lastEntry = thread.entries.at(-1)
              const lastOffer = lastEntry ? offerSlot(lastEntry) : null
              // Desks saved before replies stopped setting status may still hold a module's message there
              // (status is stored cut to 1000 characters).
              const statusShownInModule =
                !!ws.status &&
                ws.modules.some(
                  (m) =>
                    m.intro?.text.slice(0, 1000) === ws.status ||
                    m.notes.some((n) => n.text.slice(0, 1000) === ws.status),
                )
              // After a turn the bubble stays empty unless the reply has nowhere else to be (no card took it).
              // Saved changes with Undo, Stay on this, recalls and Try another way live in History.
              const showGlobalStatusText = !reviewing && !!ws.status && !statusShownInModule
              const hasBubbleContent =
                unavailable > 0 ||
                !!error ||
                !!offer ||
                !!lastOffer ||
                showGlobalStatusText ||
                !!lastEntry?.visualUnavailable
              const teacherBubble = hasBubbleContent ? (
                <div className="roaming-status-body">
                  {unavailable > 0 && (
                    <p className="roaming-alert" role="alert">
                      {unavailable} {unavailable === 1 ? 'file is' : 'files are'} unavailable. Open the files button at the bottom of the chat to check sync.
                    </p>
                  )}
                  {error ? (
                    <>
                      <p className="roaming-alert" role="alert">{error}</p>
                      {trouble && teacher && <TeacherSwitch teacher={teacher} trouble={trouble} switched={(text) => { fail(''); setDeskNotice(text) }} />}
                    </>
                  ) : offer ? (
                    <div className="roaming-status-copy">
                      <p>{offer.text}</p>
                      <div className="roaming-status-actions">
                        <button type="button" className="suggestion" disabled={locked} onClick={tryOne}>
                          Try one
                        </button>
                        <button type="button" className="suggestion" onClick={() => closeOffer(true)}>
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {showGlobalStatusText && ws.status && (
                        <p className="roaming-status-copy">
                          <MathText>{ws.status}</MathText>
                        </p>
                      )}
                      {lastEntry?.visualUnavailable && (
                        <small role="status">Couldn’t show that example. Your work is unchanged.</small>
                      )}
                    </>
                  )}
                  {lastOffer}
                </div>
              ) : undefined
              const offerKey =
                suggestionOffer && suggestionOffer.reply === lastEntry
                  ? suggestionOffer.rows.map((row) => row.id).join(',')
                  : ''

              return (
            <TiledWorkspace
              modules={ws.modules}
              focusedId={ws.focused}
              maximizedId={maximizedId}
              split={ws.split}
              onSplitChange={(split) => edit(setDeskSplit(journal.data, split))}
              arrivals={tileArrivals}
              onArrivalConsumed={(id) => setTileArrivals((waiting) => waiting.filter((k) => k !== id))}
              pulse={pulse}
              teacherBusy={busy && !replyLanded}
              busyModuleId={busyModuleId}
              teacherStage={stage}
              teacherSince={busySince}
              teacherBubble={teacherBubble}
              teacherAutoOpenKey={[showGlobalStatusText ? (ws.status ?? '') : '', error, offer?.text ?? '', unavailable, offerKey].join('|')}
              emptyState={
                todayFullOpen ? (
                  todayView
                ) : (
                  <div className="desk-empty">
                    <h1 tabIndex={-1}><MathText>{data.name}</MathText></h1>
                    <p>Your desk is clear. Ask your teacher for formulas, a PDF from your files, a visual, or practice—or reopen any module from Library.</p>
                    <div className="desk-empty-actions">
                      <button type="button" className="outline" onClick={() => openLibrary('history')}>
                        <BookOpen /> Open from Library
                      </button>
                    </div>
                  </div>
                )
              }
              renderTile={(mod, { freeMode, tileRef }) => {
                const modBusy = busy && busyModuleId === mod.id
                const sectionTargetedNoteIds =
                  mod.kind === 'reference'
                    ? new Set(
                        mod.notes
                          .filter(
                            (n) =>
                              !n.dismissed &&
                              mod.sections.some((s, i) => n.target === i + 1 || (s.id !== undefined && n.target === s.id)),
                          )
                          .map((n) => n.id),
                      )
                    : undefined

                const shareable = canShareModule(data, mod, refs)
                const askBlocked = busy || !!otherTeacher || full
                // An unshareable module is named only: its content never leaves the app.
                const moduleFocus = (extra?: object) =>
                  JSON.stringify({
                    ...(shareable
                      ? describeModuleFocus(mod, journal.data)
                      : { moduleId: mod.id, moduleKind: mod.kind, title: mod.title }),
                    ...extra,
                  })
                const askInsideModule = (q: string) => {
                  if (askBlocked) return
                  setAskDrafts((d) => ({ ...d, [mod.id]: '' }))
                  void submit('check', { location: 'walkthrough', focus: moduleFocus(), check: q }, undefined, undefined, mod.id)
                }

                let body: React.ReactNode = null
                if (mod.kind === 'reference') {
                  body = mod.bankModule ? (
                    <SurfaceBoundary
                      close={() => {
                        bankState.clearReveal()
                        if (maximizedId === mod.id) setMaximizedId(undefined)
                        edit(closeModule(journal.data, mod.id))
                        restoreBankReturnFocus()
                      }}
                    >
                      <Suspense fallback={<p className="viewer-loading" role="status">Opening your bank…</p>}>
                        <DeskBankModule
                          entries={data.bank ?? []}
                          subject={data}
                          request={bankState.request}
                          drill={{ record: bankState.drill, finish: bankState.finishDrill }}
                          onSheet={() => showSheet({})}
                          highlight={bankState.highlight}
                          lookupOnly={!!openBeatAttemptForReference(journal.data)}
                          onEntryRead={bankEntryRead}
                          onHistory={() => openLibrary('history')}
                          onRemove={bankState.remove}
                          onConfirm={bankState.confirm}
                          onPin={bankState.pin}
                          onUndo={bankState.undo}
                          tokenFor={bankState.undoToken}
                          undone={bankState.undone}
                          onRevealHandled={bankState.onRevealHandled}
                          onClose={() => {
                            bankState.clearReveal()
                            if (maximizedId === mod.id) setMaximizedId(undefined)
                            edit(closeModule(journal.data, mod.id))
                            restoreBankReturnFocus()
                          }}
                        />
                      </Suspense>
                    </SurfaceBoundary>
                  ) : (
                    <Suspense fallback={null}>
                      <ReferenceView
                        sections={mod.sections}
                        notes={mod.notes}
                        highlightedTarget={pulse?.moduleId === mod.id ? pulse.target : undefined}
                        onAskSection={(num, heading) => openChat(mod.id, heading ? `About "${heading}": ` : `About section ${num}: `)}
                        onDismissNote={(noteId) => edit(dismissModuleNote(journal.data, mod.id, noteId))}
                        onRevealSpoiler={(noteId) => {
                          const result = revealModuleNoteSpoiler(journal.data, mod.id, noteId)
                          if (result.reason) {
                            say(result.reason)
                            return
                          }
                          edit(result.data)
                        }}
                      />
                    </Suspense>
                  )
                } else if (mod.kind === 'document') {
                  const source = data.sources.find((s) => s.id === mod.sourceId)
                  body = source ? (
                    <SurfaceBoundary
                      close={() => {
                        if (maximizedId === mod.id) setMaximizedId(undefined)
                        edit(closeModule(journal.data, mod.id))
                      }}
                    >
                      <Suspense fallback={<p className="viewer-loading" role="status">Opening file…</p>}>
                        <FileViewer
                          embedded
                          subjectId={data.id}
                          port={port}
                          file={source}
                          controlledPage={mod.page}
                          controlledZoom={mod.zoom}
                          onViewChange={(patch) => edit(updateModuleDocument(journal.data, mod.id, patch))}
                          reader={{ data, edit: (next) => edit(next), onAsk: ask }}
                        />
                      </Suspense>
                    </SurfaceBoundary>
                  ) : (
                    <p role="alert">This file is no longer registered. Open the files button at the bottom of the chat to check your files.</p>
                  )
                } else if (mod.kind === 'walkthrough') {
                  const synthEntry: Entry = {
                    question: '',
                    text: '',
                    work: blankWork,
                    refs: mod.refs,
                    origin: mod.origin,
                    walkthrough: mod.walkthrough,
                    methodPart: mod.part,
                  }
                  const activeStep = mod.walkthrough.steps[Math.min(mod.part, mod.walkthrough.steps.length - 1)]
                  const openAct = ws.modules.find((m) => m.open && m.kind === 'activity')
                  const openBoardEntry =
                    openAct?.kind === 'activity'
                      ? { tool: openAct.tool, work: openAct.work }
                      : entry.tool
                        ? { tool: entry.tool, work: entry.work }
                        : undefined
                  const modHeld = activeStep?.held
                    ? (() => {
                        const found = openBoardEntry
                          ? spoiledStep(activeStep.how + '\n' + activeStep.why, openBoardEntry as Entry)
                          : undefined
                        return { part: mod.part, step: found === undefined ? undefined : found + 1 }
                      })()
                    : undefined
                  const walkTopic = (() => {
                    const tid = mod.topicId ?? entry.topicId
                    if (!tid || !data.journey) return undefined
                    const idx = data.journey.steps.findIndex((s) => s.id === tid)
                    if (idx < 0) return undefined
                    const step = data.journey.steps[idx]!
                    return data.journey.steps.length > 1
                      ? 'Path ' + (idx + 1) + ' of ' + data.journey.steps.length + ' · ' + step.topic
                      : step.topic
                  })()
                  body = (
                    <div className={mod.companion ? 'walkthrough-with-companion' : undefined}>
                      <MethodGuide
                        method={synthEntry}
                        retry={false}
                        busy={busy || !!otherTeacher || full}
                        shareable={shareable}
                        provider={provider}
                        hasExercise={false}
                        held={modHeld}
                        showHeld={(part) => {
                          const live = journal.data
                          const liveWs = ensureWorkspace(live)
                          const liveMod = liveWs.modules.find((m) => m.id === mod.id)
                          if (!liveMod || liveMod.kind !== 'walkthrough') return
                          const step = liveMod.walkthrough.steps[part]
                          if (!step) return
                          const nextSteps = liveMod.walkthrough.steps.map((s, k) =>
                            k === part ? { how: s.how, why: s.why, ...(s.at !== undefined ? { at: s.at } : {}), ...(s.target !== undefined ? { target: s.target } : {}), ...(s.mark !== undefined ? { mark: s.mark } : {}) } : s,
                          )
                          let updated: Subject = {
                            ...live,
                            workspace: {
                              ...liveWs,
                              modules: liveWs.modules.map((m) =>
                                m.id === mod.id && m.kind === 'walkthrough'
                                  ? { ...m, walkthrough: { ...m.walkthrough, steps: nextSteps } }
                                  : m,
                              ),
                            },
                          }
                          const act = liveWs.modules.find((m) => m.open && m.kind === 'activity')
                          const boardIdx = act?.entryIndex ?? mainThread(live).current
                          const board = mainThread(live).entries[boardIdx]
                          const idx = spoiledStep(step.how + '\n' + step.why, board) ?? board?.work.index
                          updated = revealAt(updated, boardIdx, idx)
                          edit(updated)
                        }}
                        ask={(q) => {
                          if (q === anotherWay) {
                            ask(q)
                          } else {
                            openChat(mod.id, q)
                          }
                        }}
                        request={() => {}}
                        close={() => {
                          if (maximizedId === mod.id) setMaximizedId(undefined)
                          edit(closeModule(journal.data, mod.id))
                        }}
                        update={(part, closed) => {
                          if (closed) {
                            edit(closeModule(journal.data, mod.id))
                          } else {
                            let next = updateModulePart(journal.data, mod.id, part)
                            const step = mod.walkthrough.steps[Math.min(part, mod.walkthrough.steps.length - 1)]
                            if (step?.at !== undefined && mod.entryIndex !== undefined) {
                              const companion = ensureWorkspace(next).modules.find(
                                (m) => m.open && m.kind === 'activity' && m.entryIndex === mod.entryIndex && m.tool.kind === 'canvas',
                              )
                              if (companion?.kind === 'activity' && companion.tool.kind === 'canvas') {
                                const { min, max } = companion.tool.control
                                if (step.at >= min && step.at <= max) {
                                  next = updateModuleWork(next, companion.id, { ...companion.work, value: step.at })
                                }
                              }
                            }
                            edit(next)
                          }
                        }}
                      />
                      {mod.companion && (
                        <div className="walkthrough-companion">
                          <fieldset disabled={locked}>
                            <PrivateCopy value={!shareable}>
                              <MathBench
                                subject={data}
                                spatial
                                separateWalkthrough
                                hideTitle
                                identity={data.id + ':' + mod.id + ':companion'}
                                walking
                                hideStops={mod.companion.kind === 'canvas' && mod.walkthrough.steps.some((s) => s.at !== undefined)}
                                topic={walkTopic}
                                tool={mod.companion}
                                work={mod.companionWork ?? blankWork}
                                point={activeStep?.target}
                                mark={activeStep?.mark}
                                change={(patch) => {
                                  const nextWork = { ...(mod.companionWork ?? blankWork), ...patch }
                                  edit(updateModuleCompanionWork(journal.data, mod.id, nextWork))
                                }}
                                ask={(q) => openChat(mod.id, q)}
                              />
                            </PrivateCopy>
                          </fieldset>
                        </div>
                      )}
                    </div>
                  )
                } else if (mod.kind === 'activity' && mod.tool.kind === 'beat') {
                  const beatStageCount = mod.tool.stages.length
                  const latestPoint = [...mod.notes]
                    .reverse()
                    .find((n) => !n.dismissed && n.target !== undefined)
                  const beatTopic = (() => {
                    const tid = mod.topicId ?? entry.topicId
                    if (!tid || !data.journey) return undefined
                    const idx = data.journey.steps.findIndex((s) => s.id === tid)
                    if (idx < 0) return undefined
                    const step = data.journey.steps[idx]!
                    return data.journey.steps.length > 1
                      ? 'Path ' + (idx + 1) + ' of ' + data.journey.steps.length + ' · ' + step.topic
                      : step.topic
                  })()
                  const modPending =
                    data.pendingHelp &&
                    data.pendingHelp.thread === thread.id &&
                    data.pendingHelp.board === (mod.entryIndex ?? thread.current)
                      ? {
                          hint: data.pendingHelp.hint,
                          walkthrough: data.pendingHelp.walkthrough,
                          visual: data.pendingHelp.visual,
                          reference: data.pendingHelp.reference,
                          ...(data.pendingHelp.block ? { block: data.pendingHelp.block } : {}),
                        }
                      : undefined
                  // Side examples and reopened saved copies are practice: no evidence, no path moves.
                  const isDetourLike = isPracticeCopy(mod)
                  const Bench =
                    import.meta.env.DEV && visualCheckModule?.isVisualCheckModuleId(mod.id)
                      ? visualCheckModule.VisualCheckBench
                      : undefined
                  body = Bench ? (
                    // Dev-only visual check: its own runner instead of Beat stages. Nothing
                    // on it asks the teacher; notes save into this dev subject.
                    <Bench
                      review={data.visualCheck}
                      onRate={(check, patch) =>
                        edit(visualCheckModule!.updateVisualCheckNote(journal.data, check, patch, Date.now()))
                      }
                      onDone={() => edit(visualCheckModule!.completeVisualCheck(journal.data, Date.now()))}
                      onFlush={() => void flush()}
                      onOpen={(commandId) => {
                        const target = commands.find((candidate) => candidate.id === commandId)
                        if (!target) {
                          fail('That command is not available.')
                          return
                        }
                        runCommand(target, '', true)
                      }}
                    />
                  ) : (
                    <fieldset disabled={locked}>
                      <PrivateCopy value={!shareable}>
                        <BeatView
                          key={mod.id}
                          identity={data.id + ':' + mod.id}
                          subject={data}
                          tool={mod.tool}
                          work={mod.work}
                          topic={beatTopic}
                          point={latestPoint?.target as string | number | undefined}
                          mark={latestPoint?.mark}
                          reviewDue={!isDetourLike && plan?.due ? { count: plan.due.dueToday, minutes: plan.due.estimateMinutes } : undefined}
                          onReview={isDetourLike ? undefined : openPractice}
                          busy={busy || !!otherTeacher || full}
                          temporary={isDetourLike}
                          canEscalate={shareable}
                          teacherHelp={isDetourLike ? undefined : modPending}
                          lookup={lookup?.block ? { id: bankLookupId, block: lookup.block } : undefined}
                          change={(patch) => {
                            closeOffer(true)
                            const live = journal.data
                            const nextWork = { ...mod.work, ...patch }
                            let changed = updateModuleWork(live, mod.id, nextWork)
                            if (mod.entryIndex !== undefined && !isDetourLike) {
                              const curr = mainThread(changed)
                              const targetEntry = curr.entries[mod.entryIndex]
                              const entryTool =
                                targetEntry?.help?.action.kind === 'demonstrate'
                                  ? targetEntry.help.action.tool
                                  : targetEntry?.tool
                              if (targetEntry && workMatchesTool(entryTool, nextWork)) {
                                changed = changeMain(changed, {
                                  entries: curr.entries.map((e, i) =>
                                    i === mod.entryIndex ? { ...e, work: nextWork } : e,
                                  ),
                                })
                              }
                            }
                            edit(changed)
                          }}
                          ask={(q) => openChat(mod.id, q)}
                          bankHas={blockIsBanked}
                          onAddToBank={(block) => {
                            const result = addBlockToBank(block, mod)
                            // Add to bank shows the entry inside the one Bank module, opening
                            // or restoring it if needed. Even a refused or duplicate add opens
                            // the bank so the learner sees what is kept there. The source
                            // module's refs, library, sourceIds and topic travel with it.
                            rememberBankReturnFocus()
                            bankOriginModuleId.current = mod.id
                            const opened = openBankModule(result.data, Date.now(), true, mod)
                            if (opened.reason || !opened.moduleId) {
                              say(opened.reason ?? 'Your bank could not open.')
                              return result.outcome
                            }
                            edit(opened.data)
                            setTileArrivals((prev) => [...prev, opened.moduleId])
                            showTiles([opened.moduleId])
                            bankState.clearReveal()
                            if (result.entryId) bankState.revealEntry(result.entryId)
                            return result.outcome
                          }}
                          onEvidence={(ev) => {
                            if (isDetourLike) return
                            const live = journal.data
                            const curr = mainThread(live)
                            const boardIdx = mod.entryIndex ?? curr.current
                            const at = { thread: curr.id, board: boardIdx, step: ev.step }
                            edit(
                              recordBeatEvidence(
                                live,
                                at,
                                {
                                  taskKey: ev.taskKey,
                                  result: ev.result,
                                  keyed: ev.keyed,
                                  help: ev.help,
                                  beatComplete: ev.beatComplete,
                                  block: ev.block,
                                  topicId: mod.topicId,
                                  ...(ev.slip ? { slip: ev.slip } : {}),
                                },
                                localClock(),
                              ),
                            )
                          }}
                          onCompleteBeat={() => {
                            if (isDetourLike) return
                            const live = journal.data
                            const topicId = mod.topicId ?? mainThread(live).entries[mod.entryIndex ?? mainThread(live).current]?.topicId
                            if (topicId && topicId === live.journey?.next) {
                              edit(advancePath(live, localClock().now))
                            }
                          }}
                          onFreshVariant={() => {
                            if (isDetourLike) return
                            const live = journal.data
                            const curr = mainThread(live)
                            const boardIdx = mod.entryIndex ?? curr.current
                            const cleared = clearBoardPendingHelp(live, curr.id, boardIdx)
                            if (cleared !== live) edit(cleared)
                          }}
                          onEscalate={(promptText, beatBlockKey, keyed) => {
                            if (!shareable) return
                            const focus = JSON.stringify({
                              ...describeModuleFocus(mod, journal.data),
                              submission: isDetourLike ? 'example' : 'exercise',
                              beatBlockKey,
                              beatKeyed: keyed,
                            })
                            void submit(
                              'check',
                              { location: isDetourLike ? 'example' : 'exercise', focus, check: promptText },
                              undefined,
                              undefined,
                              mod.id,
                            )
                          }}
                          onNextBeat={nextBeat}
                          onPracticeSimilar={similarBeat}
                          onChangeTopic={changeTopic}
                          onCheckKey={ask}
                          disputeFor={
                            isDetourLike
                              ? undefined
                              : (taskKey) => {
                                  const task = evidenceTaskId(taskKey)
                                  return [...(data.keyDisputes ?? [])].reverse().find((d) => d.task === task)
                                }
                          }
                          onDisputeKey={
                            isDetourLike
                              ? undefined
                              : ({ taskKey, note }) => {
                                  const result = openKeyDispute(
                                    journal.data,
                                    evidenceTaskId(taskKey),
                                    note,
                                    localClock(),
                                  )
                                  saveKeyDispute(mod.entryIndex ?? thread.current, result)
                                  return result.reason
                                }
                          }
                          onResolveKey={
                            isDetourLike
                              ? undefined
                              : ({ taskKey }) => {
                                  const task = evidenceTaskId(taskKey)
                                  const open = journal.data.keyDisputes?.find(
                                    (d) => d.task === task && !d.resolution,
                                  )
                                  if (!open) return 'That dispute is already settled.'
                                  const result = resolveKeyDispute(
                                    journal.data,
                                    open.id,
                                    'key-stands',
                                    'learner',
                                    localClock(),
                                  )
                                  saveKeyDispute(mod.entryIndex ?? thread.current, result)
                                  return result.reason
                                }
                          }
                        />
                      </PrivateCopy>
                    </fieldset>
                  )
                } else if (mod.kind === 'activity') {
                  const modHintLevel = hintLevelAt(stepAt(data, mod))
                  const isExercise =
                    mod.tool.kind === 'steps' ||
                    mod.tool.kind === 'quiz' ||
                    mod.tool.kind === 'cards' ||
                    (mod.tool.kind === 'canvas' && !!mod.tool.question)
                  const latestPoint = [...mod.notes]
                    .reverse()
                    .find((n) => !n.dismissed && n.target !== undefined)
                  const syncedWalk =
                    mod.tool.kind === 'canvas' && mod.entryIndex !== undefined
                      ? ws.modules.find(
                          (m): m is Extract<WorkspaceModule, { kind: 'walkthrough' }> =>
                            m.open && m.kind === 'walkthrough' && m.entryIndex === mod.entryIndex,
                        )
                      : undefined
                  const syncedStep = syncedWalk
                    ? syncedWalk.walkthrough.steps[Math.min(syncedWalk.part, syncedWalk.walkthrough.steps.length - 1)]
                    : undefined
                  const hideModStops = !!syncedWalk?.walkthrough.steps.some((s) => s.at !== undefined)
                  const syncedModWork =
                    mod.tool.kind === 'canvas' &&
                    mod.work.value === undefined &&
                    syncedStep?.at !== undefined &&
                    syncedStep.at >= mod.tool.control.min &&
                    syncedStep.at <= mod.tool.control.max
                      ? { ...mod.work, value: syncedStep.at }
                      : mod.work
                  const savedCheck = (() => {
                    const ans = mod.work.input.trim()
                    if (!ans) return undefined
                    const match = [...mod.notes]
                      .reverse()
                      .find((n) => !n.dismissed && n.move && n.question?.includes(ans))
                    if (match) return { message: match.text, advance: match.move === 'continue' }
                    if (mod.entryIndex === undefined) return undefined
                    const legacy = thread.entries.findLast(
                      (e) =>
                        e.checkIn &&
                        e.boardAt === mod.entryIndex &&
                        e.position?.index === mod.work.index &&
                        !e.sentWork &&
                        e.question.endsWith('\nMy answer: ' + ans),
                    )
                    return legacy ? { message: legacy.text, advance: legacy.followUp === 'continue' } : undefined
                  })()
                  body = (
                    <fieldset disabled={locked}>
                      <PrivateCopy value={!shareable}>
                        <MathBench
                          subject={data}
                          spatial
                          separateWalkthrough
                          hideTitle
                          key={mod.id}
                          identity={data.id + ':' + mod.id}
                          walking={!!syncedWalk}
                          hideStops={hideModStops}
                          savedCheck={savedCheck}
                          topic={(() => {
                            const tid = mod.topicId ?? entry.topicId
                            if (!tid || !data.journey) return undefined
                            const idx = data.journey.steps.findIndex((s) => s.id === tid)
                            if (idx < 0) return undefined
                            const step = data.journey.steps[idx]!
                            return data.journey.steps.length > 1
                              ? 'Path ' + (idx + 1) + ' of ' + data.journey.steps.length + ' · ' + step.topic
                              : step.topic
                          })()}
                          method={
                            isExercise ? (
                              <div className="study-line">
                                <button
                                  type="button"
                                  className="suggestion"
                                  disabled={busy || !!otherTeacher || full}
                                  onClick={() =>
                                    void submit(
                                      'check',
                                      { location: 'walkthrough', focus: moduleFocus({ request: 'walkthrough' }), check: walkthroughAsk },
                                      undefined,
                                      undefined,
                                      mod.id,
                                    )
                                  }
                                >
                                  Walk me through it
                                </button>
                              </div>
                            ) : undefined
                          }
                          tool={mod.tool}
                          work={syncedModWork}
                          change={(patch) => {
                            closeOffer(true)
                            const live = journal.data
                            const nextWork = { ...mod.work, ...patch }
                            let changed = updateModuleWork(live, mod.id, nextWork)
                            if (mod.entryIndex !== undefined && mod.role !== 'detour' && mod.role !== 'saved-detour') {
                              const curr = mainThread(changed)
                              const targetEntry = curr.entries[mod.entryIndex]
                              const entryTool =
                                targetEntry?.help?.action.kind === 'demonstrate'
                                  ? targetEntry.help.action.tool
                                  : targetEntry?.tool
                              if (targetEntry && workMatchesTool(entryTool, nextWork)) {
                                changed = changeMain(changed, {
                                  entries: curr.entries.map((e, i) =>
                                    i === mod.entryIndex ? { ...e, work: nextWork } : e,
                                  ),
                                })
                                const revealed =
                                  patch.shown === true &&
                                  !mod.work.shown &&
                                  (patch.index === undefined || patch.index === mod.work.index)
                                if (revealed) changed = revealAt(changed, mod.entryIndex, mod.work.index)
                              }
                            }
                            edit(changed)
                          }}
                          hint={
                            isExercise
                              ? {
                                  level: modHintLevel,
                                  request: () => {
                                    if (modHintLevel >= 3) return
                                    const level = modHintLevel + 1
                                    void submit(
                                      'check',
                                      {
                                        location: 'walkthrough',
                                        focus: moduleFocus({ request: 'hint', hintLevel: level }),
                                        check: hintAsk(level),
                                      },
                                      undefined,
                                      undefined,
                                      mod.id,
                                    )
                                  },
                                }
                              : undefined
                          }
                          nextExercise={nextExercise}
                          ask={(q) => openChat(mod.id, q)}
                          diagramVisit={diagramVisit}
                          point={(latestPoint?.target as string | number | undefined) ?? syncedStep?.target}
                          mark={latestPoint?.mark ?? syncedStep?.mark}
                        />
                      </PrivateCopy>
                    </fieldset>
                  )
                }

                return (
                  <ModuleTile
                    mod={mod}
                    focused={ws.focused === mod.id}
                    maximized={maximizedId === mod.id}
                    freeMode={freeMode}
                    busy={modBusy}
                    locked={locked}
                    undoChip={tileUndo[mod.id]}
                    body={body}
                    sectionTargetedNoteIds={sectionTargetedNoteIds}
                    chatBubble={
                      <ChatBubble
                        buttonRef={(el) => {
                          if (el) chatBubbles.current.set(mod.id, el)
                          else chatBubbles.current.delete(mod.id)
                        }}
                        count={mod.chat?.length ?? 0}
                        open={askOpenId === mod.id}
                        busy={chatBusyId === mod.id}
                        title={mod.title}
                        onToggle={() => setAskOpenId((curr) => (curr === mod.id ? null : mod.id))}
                      />
                    }
                    chatPanel={
                      askOpenId === mod.id && (
                        <>
                        <ModuleChat
                          title={mod.title}
                          messages={mod.chat ?? []}
                          streaming={chatStream[mod.id]}
                          busy={chatBusyId === mod.id}
                          error={chatErrors[mod.id]}
                          about={chatAbouts[mod.id]}
                          draft={askDrafts[mod.id] ?? ''}
                          disabled={
                            locked
                              ? 'Unavailable right now'
                              : chatBusyId && chatBusyId !== mod.id
                                ? 'Another chat is answering…'
                                : !port.chat && askBlocked
                                  ? 'Wait for the current reply…'
                                  : undefined
                          }
                          canChange={!askBlocked}
                          onDraft={(val) => setAskDrafts((d) => ({ ...d, [mod.id]: val }))}
                          onClearAbout={() => setChatAbouts((a) => ({ ...a, [mod.id]: undefined }))}
                          onSend={(text) => (port.chat ? void sendChat(mod.id, text) : askInsideModule(text))}
                          onChange={(text) => {
                            const about = chatAbouts[mod.id]
                            setChatAbouts((a) => ({ ...a, [mod.id]: undefined }))
                            askInsideModule(about ? `About ${about}: ${text}` : text)
                          }}
                          onStop={() => void port.cancelChat?.()}
                          onReveal={(index) => {
                            const live = journal.data
                            const msg = mod.chat?.[index]
                            const revealed = revealChatSpoiler(live, mod.id, index)
                            if (revealed.reason) {
                              say(revealed.reason)
                              return
                            }
                            let next = revealed.data
                            if (msg?.spoiler) {
                              const act =
                                mod.kind === 'activity'
                                  ? mod
                                  : ensureWorkspace(live).modules.find((m) => m.open && m.kind === 'activity')
                              if (act?.kind === 'activity') {
                                const boardIdx = act.entryIndex ?? mainThread(live).current
                                const board = mainThread(live).entries[boardIdx]
                                const idx = spoiledStep(msg.spoiler, board) ?? act.work.index
                                next = revealAt(next, boardIdx, idx)
                              }
                            }
                            edit(next)
                          }}
                          onClose={() => {
                            setAskOpenId(null)
                            chatBubbles.current.get(mod.id)?.focus({ preventScroll: true })
                          }}
                        />
                        {chatTrouble[mod.id] && teacher && (
                          <TeacherSwitch
                            teacher={teacher}
                            trouble={chatTrouble[mod.id]!}
                            switched={(text) => {
                              setChatErrors((e) => ({ ...e, [mod.id]: '' }))
                              setChatTrouble((t) => ({ ...t, [mod.id]: undefined }))
                              setDeskNotice(text)
                            }}
                          />
                        )}
                        </>
                      )
                    }
                    onFocus={() => {
                      if (ws.focused !== mod.id) edit(focusModule(journal.data, mod.id))
                    }}
                    onSave={mod.kind !== 'document' ? () => saveModuleFromCard(mod.id) : undefined}
                    onClose={() => {
                      if (mod.kind === 'reference' && mod.bankModule) {
                        bankState.clearReveal()
                        restoreBankReturnFocus()
                      }
                      if (maximizedId === mod.id) setMaximizedId(undefined)
                      edit(closeModule(journal.data, mod.id))
                    }}
                    onToggleMaximize={() => setMaximizedId((curr) => (curr === mod.id ? undefined : mod.id))}
                    onDismissIntro={() => edit(dismissModuleIntro(journal.data, mod.id))}
                    onRevealIntroSpoiler={() => {
                      const live = journal.data
                      const revealed = revealModuleIntroSpoiler(live, mod.id)
                      if (revealed.reason) {
                        say(revealed.reason)
                        return
                      }
                      let next = revealed.data
                      if (mod.intro?.spoiler && mod.kind === 'activity') {
                        const boardIdx = mod.entryIndex ?? mainThread(live).current
                        const board = mainThread(live).entries[boardIdx]
                        const idx = spoiledStep(mod.intro.spoiler, board) ?? mod.work.index
                        next = revealAt(next, boardIdx, idx)
                      }
                      edit(next)
                    }}
                    onDismissNote={(noteId) => edit(dismissModuleNote(journal.data, mod.id, noteId))}
                    onRevealSpoiler={(noteId) => {
                      const live = journal.data
                      const noteItem = mod.notes.find((n) => n.id === noteId)
                      const revealed = revealModuleNoteSpoiler(live, mod.id, noteId)
                      if (revealed.reason) {
                        say(revealed.reason)
                        return
                      }
                      let next = revealed.data
                      if (noteItem?.spoiler && mod.kind === 'activity') {
                        const boardIdx = mod.entryIndex ?? mainThread(live).current
                        const board = mainThread(live).entries[boardIdx]
                        const idx = spoiledStep(noteItem.spoiler, board) ?? mod.work.index
                        next = revealAt(next, boardIdx, idx)
                      }
                      edit(next)
                    }}
                    onUnpark={(parkId) => edit(unpark(journal.data, parkId))}
                    onSaveDetour={
                      mod.role === 'detour'
                        ? () => {
                            edit(keepDetourOnDesk(journal.data, mod.id))
                            nameCard({ moduleId: mod.id, suggested: suggestSavedName(journal.data, mod, localDay()) })
                          }
                        : undefined
                    }
                    tileRef={tileRef}
                  />
                )
              }}
            />
              )
            })()}
            <div className="study-chat">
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
                canStart={canStart}
                otherTeacher={otherTeacher}
                hasAnswer={hasAnswer && ws.modules.some((m) => m.open && !m.minimized && m.kind === 'activity' && m.tool.kind !== 'beat')}
                included={included}
                entryInput={entry.work.input}
                includeWork={includeWork}
                openMaterials={openSubjectFiles}
                folderWarning={port.folder?.warning?.(data.id)}
                openModel={setup}
                submit={(mode) => void submit(mode)}
                stop={stop}
                items={quickItems(data, 'mention')}
                commands={commandsFor(data)}
                runCommand={runAfterClear}
                bank={data.bank}
                subject={data}
                openBankEntry={openBankEntryFromComposer}
                bankUnavailable={bankEntryBlocked()}
                notice={notice}
                deskNotice={deskNotice}
                unavailableCommand={unavailableCommand}
              />
            </div>
          </section>
        ) : (
          <section ref={view.panes} className={'guide-panes panes '+(showBench&&!todayFullOpen?'whiteboard':hasBoard&&!todayFullOpen?'chat-only':'chat-only planning')}>
              <div className="study-chat">
                {hasBoard&&!showBench&&!todayFullOpen&&<div className="pane-head">
                   <h1 tabIndex={-1}><MathText>{next?.topic??data.name}</MathText></h1>
                </div>}
                {todayFullOpen&&todayView}
                {(!showBench||todayFullOpen)&&lessonLog}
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
                    canStart={canStart}
                  otherTeacher={otherTeacher}
                  hasAnswer={hasAnswer && ws.modules.some((m) => m.open && !m.minimized && m.kind === 'activity' && m.tool.kind !== 'beat')}
                  included={included}
                  entryInput={entry.work.input}
                  includeWork={includeWork}
                  openMaterials={openSubjectFiles}
                  folderWarning={port.folder?.warning?.(data.id)}
                  openModel={setup}
                  submit={(mode) => void submit(mode)}
                  stop={stop}
                  items={quickItems(data, 'mention')}
                  commands={commandsFor(data)}
                  runCommand={runAfterClear}
                  bank={data.bank}
                  subject={data}
                  openBankEntry={openBankEntryFromComposer}
                  bankUnavailable={bankEntryBlocked()}
                notice={notice}
                deskNotice={deskNotice}
                  unavailableCommand={unavailableCommand}
                />
              </div>
            {(note||standaloneWalkthrough)&&showBench&&<div className="study-board" ref={panel} tabIndex={-1}>
                {thread.returnTo&&<div className="return-strip">
                  <small>Viewing from Library · Your current draft is saved.</small>
                  <button className="return-work" disabled={locked} onClick={()=>{
                    if(busy)stop()
                    restoring.current=thread.returnTo?.scroll??0
                    edit(returnToWork(journal.data))
                    showHistory(false);go('Learn')
                  }}><ArrowLeft/>Return to my work</button>
                </div>}
                <section className="note-board">
                  {note?<>
                    <small>Library</small>
                    <h1 tabIndex={-1}><MathText>{note.title}</MathText></h1>
                    {focusIndex!==thread.current&&<MathText>{note.body}</MathText>}
                    {lessonLog}
                    {method?.walkthrough&&<SurfaceBoundary close={()=>showMethod(method.methodPart??0,true)}><Suspense fallback={null}><MethodGuide method={method} retry={false} busy={busy||!!otherTeacher||full}
                      shareable={canShareEntry(data,entry,refs)} provider={provider} hasExercise={false} ask={ask}
                      request={requestWalkthrough} update={showMethod} held={heldPart} showHeld={showHeldPart}/></Suspense></SurfaceBoundary>}
                  </>:<>
                    {lessonLog}
                    <SurfaceBoundary close={()=>showMethod(method?.methodPart??0,true)}>
                      <Suspense fallback={null}>
                        <MethodGuide method={method} retry={false} busy={busy||!!otherTeacher||full}
                          shareable={canShareEntry(data,entry,refs)} provider={provider} hasExercise={false} ask={ask}
                          request={requestWalkthrough} update={showMethod} held={heldPart} showHeld={showHeldPart}/>
                      </Suspense>
                    </SurfaceBoundary>
                  </>}
                </section>
              </div>}
          </section>
        )}
      </div>
      {/* A modal's fallback stays empty: the click that opened it already holds the layout,
          so a status line would flash and shift the page instead of simply arriving next frame. */}
      {profileView && (
        <SurfaceBoundary close={() => showProfileView(false)}>
          <Suspense fallback={null}>
            <ProfileView port={port} close={() => showProfileView(false)} changed={setProfile} />
          </Suspense>
        </SurfaceBoundary>
      )}
      {interview && interviewEnabled(data) && (
        <SurfaceBoundary close={() => setInterview(undefined)}>
          <Suspense fallback={<p role="status">Opening interview practice…</p>}>
            <InterviewPack data={data} edit={saveInterview} send={sendInterview}
              retry={interview.retry} brief={interview.brief} close={() => setInterview(undefined)} />
          </Suspense>
        </SurfaceBoundary>
      )}
      {subjectSettings && (
        <SurfaceBoundary close={() => showSubjectSettings(false)}>
          <Suspense fallback={<p role="status">Opening settings…</p>}>
            <SubjectSettings data={data} close={() => showSubjectSettings(false)} save={savePacks}
              saveContract={saveContract} saveAccess={saveAccess} askInterview={sendInterview
                ? (signal) => sendInterview('proposal', { scope: 'interview-proposal' }, signal)
                : undefined} />
          </Suspense>
        </SurfaceBoundary>
      )}
      {exporting && (
        <SurfaceBoundary close={() => showExport(false)}>
          <Modal title="Export as Markdown" close={() => showExport(false)}>
            <Suspense fallback={<p role="status">Preparing the export…</p>}>
              <SubjectExport data={data} port={port} close={() => showExport(false)} />
            </Suspense>
          </Modal>
        </SurfaceBoundary>
      )}
      {exam && (
        <SurfaceBoundary close={closeExam}>
          <Modal title={exam.mode === 'mix' ? 'Mixed practice' : exam.mode === 'blind' ? 'Blind review'
            : exam.mode === 'paper' ? 'Practice exams'
            : exam.name ? 'Set up a sitting · ' + exam.name : 'Set up a sitting'} close={closeExam}>
            <Suspense fallback={<p role="status">Opening practice…</p>}>
              {exam.mode === 'paper' ? (
                <PracticeExam
                  data={data}
                  edit={edit}
                  close={closeExam}
                  port={port}
                  install={install}
                  model={model}
                  teacher={teacher}
                  flush={flush}
                  busy={examBusy}
                  sit={(sourceId) =>
                    showExam({
                      mode: 'sit',
                      name: (data.sources.find((source) => source.id === sourceId)?.name ?? 'Practice exam').slice(0, 80),
                      itemIds: examItems(data, sourceId).map((item) => item.id),
                    })
                  }
                />
              ) : exam.mode === 'mix' ? (
                <MixedPractice data={data} edit={edit} close={closeExam} size={exam.size} />
              ) : exam.mode === 'blind' ? (
                data.sitting?.status === 'submitted' ? (
                  <SittingReview data={data} edit={edit} close={closeExam} />
                ) : (
                  <>
                    <p>Submit a sitting to retry flagged questions before seeing the key.</p>
                    <button type="button" onClick={() => openExam('sit')}>Set up a sitting</button>
                  </>
                )
              ) : (
                <SittingSetup busy={examBusy} data={data} edit={edit} close={closeExam} itemIds={exam.itemIds} />
              )}
            </Suspense>
          </Modal>
        </SurfaceBoundary>
      )}
      {sheetOpen && (
        <SurfaceBoundary close={() => showSheet(undefined)}>
          <Suspense fallback={null}>
            <SheetPanel data={data} topic={sheetOpen.topic} close={() => showSheet(undefined)} save={keepSheet} />
          </Suspense>
        </SurfaceBoundary>
      )}
      {palette && (
        <SurfaceBoundary
          close={() => {
            setPaletteQuery('')
            showPalette(undefined)
          }}
        >
          <Suspense fallback={null}>
            <CommandPalette
              data={data}
              scope={palette}
              initialQuery={paletteQuery}
              unavailable={unavailableCommand}
              close={() => {
                setPaletteQuery('')
                showPalette(undefined)
              }}
              run={(command) => runCommand(command, '', true)}
              lookupOnly={!!openBeatAttemptForReference(data)}
              pick={pickQuick}
              lookup={pickBankEntry}
              everything={() => showPalette('all')}
              mention={mentionItem}
            />
          </Suspense>
        </SurfaceBoundary>
      )}
      {lookup && (
        <SurfaceBoundary close={closeLookup}>
          <Suspense fallback={null}>
            <BankLookup
              id={bankLookupId}
              entry={lookup.entry}
              countsAsHelp={lookup.countsAsHelp}
              at={lookup.at}
              close={closeLookup}
              openInBank={() => {
                const entryId = lookup.entry.id
                closeLookup()
                bankState.openBank(entryId)
              }}
            />
          </Suspense>
        </SurfaceBoundary>
      )}
      {naming && (
        <SurfaceBoundary close={() => nameCard(undefined)}>
          <Suspense fallback={null}>
            <SaveDialog
              title={naming.savedId ? 'Rename saved item' : 'Save to Library'}
              suggested={naming.suggested}
              close={() => nameCard(undefined)}
              save={(name) => {
                if (naming.savedId) {
                  edit(renameSaved(journal.data, naming.savedId, name))
                  say('Renamed to “' + name.trim() + '”.')
                } else finishSave(naming.moduleId, name)
              }}
            />
          </Suspense>
        </SurfaceBoundary>
      )}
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
            <Suspense fallback={null}>
              <ExplanationView
                review
                subject={data}
                identity={reviewHelp.identity}
                help={reviewHelp.help}
                work={reviewHelp.work}
                change={(patch) => inspectHelp({ ...reviewHelp, work: { ...reviewHelp.work, ...patch } })}
                vary={(n) => inspectHelp({ ...reviewHelp, help: { ...reviewHelp.help, variation: n } })}
              />
            </Suspense>
          </PrivateCopy>
        </Modal>
      )}
      {item && (
        <PrivateCopy value={!canShareEntry(data, item.entry, refs)}>
          <ReviewItem
            subjectId={data.id}
            subject={data}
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
        <SurfaceBoundary close={() => showFolder(false)}>
          <Suspense fallback={null}>
            <SubjectFolder
              data={data}
              folder={port.folder}
              root={root}
              setRoot={link}
              flush={flush}
              addFiles={register}
              port={port}
              materials={{
                sources: data.sources,
                refs,
                select,
                save: (sources) => {
                  setUnavailable(0)
                  stop()
                  resetContext(thread.entries.length)
                  edit({ sources })
                },
                viewFile: (file) => {
                  rememberBoardScroll()
                  showFolder(false)
                  materials(undefined)
                  setViewingFile(file)
                  visit('Library')
                },
              }}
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
          </Suspense>
        </SurfaceBoundary>
      )}
      {source !== undefined && (
        <SurfaceBoundary
          close={() => {
            materials(undefined)
            if (page === 'Learn') focusDraft.current = true
          }}
        >
          <Suspense fallback={null}>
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
                rememberBoardScroll()
                materials(undefined)
                setViewingFile(file)
                visit('Library')
              }}
              close={() => {
                materials(undefined)
                if (page === 'Learn') focusDraft.current = true
              }}
            />
          </Suspense>
        </SurfaceBoundary>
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
                  leave()
                }
              }}
            >
              Retry save
            </button>
            <button
              onClick={() => {
                confirmLeave(false)
                // The subject on disk is what the line may name: the rest was left here.
                leave()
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
    </main>
    </AccessScaleProvider>
  )
  return (
    <PracticeSession
      scope={scope}
      provider={provider}
      busy={busy}
      stop={stop}
      send={(request) => {
        const activeMod = ws.modules.find((m) => m.id === ws.focused && m.open)
        return submit('check', request, undefined, undefined, activeMod?.id)
      }}
      recordLocal={(request, guided) => {
        if (request.location !== 'exercise' || !request.local) return
        const live = journal.data
        const current = mainThread(live)
        const target = ensureWorkspace(live).modules.find((m) => m.id === ws.focused && m.open)
        const at = target?.kind === 'activity' ? stepAt(live, target) : stepAt(live)
        if (!at || current.entries.length >= 500) return
        const board = current.entries[at.board]!
        const work = target?.kind === 'activity' ? target.work : board.work
        const { index, value, node, params, sample, tail } = work
        const matched = request.local.matches
        // One record per distinct submitted answer, so repeated Enter isn't a new attempt.
        const attempt = [at.thread, at.board, at.step, work.input.trim(), matched].join('|')
        if (lastLocal.current === attempt) return
        const already = matched && current.entries.findLast(
          (e) =>
            e.checkIn &&
            e.boardAt === at.board &&
            e.position?.index === index &&
            !e.sentWork &&
            e.question === request.check &&
            e.followUp === 'continue',
        )
        if (already) return
        lastLocal.current = attempt
        const recorded = recordStep(live, at, matched ? 'match' : 'mismatch', true, localClock(), request.local.slip)
        if (!guided || !matched) {
          edit(recorded)
          return
        }
        const record: Entry = {
          checkIn: true,
          followUp: 'continue',
          boardAt: at.board,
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
