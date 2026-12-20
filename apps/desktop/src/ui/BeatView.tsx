import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react'
import type {
  Beat,
  BeatBlock,
  BeatStage,
  BeatWork,
  CheckpointBlock,
  EvidenceRecord,
  KeyDispute,
  Pigment,
  ReferenceSection,
  SlipClass,
  Work,
} from '../contracts'
import {
  beatBlockHelp,
  beatBlockKey,
  beatHelpUsed,
  beatMilestoneKey,
  beatSummary,
  beatTaskKey,
  beatWorkPatchAdvances,
  beatWalkthroughPatch,
  freshBeatVariant,
  interactiveBeatEntries,
  isBeatComplete,
  beatStageDone,
  nextBeatHint,
  nextMilestoneHint,
  outsideSitting,
  reachBeatStage,
  touchBeatWork,
  revealBeatAnswer,
  revealBeatMilestone,
  isInteractiveBeatBlock,
  type BeatHelpResult,
  type SittingContext,
} from '../app'
import {
  calculate,
  checkBeatCheckpoint,
  checkBeatMilestone,
  slipLabel,
  analyzePhaseLine,
  type LocalCheckResult,
} from '../teaching-tools'
import { CanvasBlockView } from './CanvasView'
import { MathEntry, formatMath } from './MathEntry'
import { MathText } from './MathText'
import { AnnotatedEquation } from './AnnotatedEquation'
import { ExplainBlock, scrollPageToTop } from './ExplainBlock'
import { FadedExample } from './FadedExample'
import { seededShuffle } from './shuffle'
import { isMac } from './platform'
import { localClock } from './clock'
import './beat.css'

export type BeatEvidenceEvent = {
  step: number
  /** The Beat block this attempt belongs to, so scoped help stays on that attempt. */
  block: string
  taskKey: string
  result: EvidenceRecord['result']
  keyed: boolean
  help: EvidenceRecord['help']
  beatComplete: boolean
  /** A confidently diagnosed slip, so the ledger can name it. */
  slip?: SlipClass
}

export type BeatDisputeEvent = { taskKey: string; note?: string }
export type BeatDisputeResolution = { taskKey: string; outcome: 'key-stands' }

/** A formula or table block the learner wants kept in the bank. */
export type BeatBankBlock = {
  kind: 'formula' | 'table'
  title: string
  /** The block's full stored body: LaTeX/caption/part lines for a formula, table markdown for a table. */
  body: string
  /** The formula's bare LaTeX, so an older bank entry kept as just the formula still matches. */
  baseBody?: string
  /** False for the default "<tool> · Formula" title, which no block uniquely owns. */
  titleAuthored: boolean
  symbols?: { symbol: string; meaning: string; color?: Pigment }[]
  /** The reference card this block becomes on the desk. Add to bank also pins. */
  pin: { title: string; sections: ReferenceSection[] }
}
export type BeatBankOutcome = 'added' | 'already' | 'refused'

type Props = {
  identity: string
  tool: Beat
  work: Work
  topic?: string
  point?: string | number
  mark?: number
  busy?: boolean
  temporary?: boolean
  canEscalate?: boolean
  teacherHelp?: {
    hint?: number
    walkthrough?: boolean
    visual?: boolean
    reference?: boolean
    /** The Beat block a bank lookup was read in. Reference help covers only that block. */
    block?: string
  }
  /** The open lookup card, so the answer field it was opened from names it. */
  lookup?: { id: string; block: string }
  change: (patch: Partial<Work>) => void
  ask: (prefill: string) => void
  /** Puts a check request in the message box. Never sends it. */
  onCheckKey?: (prefix: string) => void
  /** Keeps a formula or table block in the bank and pins it to the desk. */
  onAddToBank?: (block: BeatBankBlock) => BeatBankOutcome
  /** Whether the live bank already keeps this block. Undo and reload both answer here. */
  bankHas?: (block: BeatBankBlock) => boolean
  onEvidence: (event: BeatEvidenceEvent) => void
  onCompleteBeat?: () => void
  onFreshVariant?: () => void
  onEscalate: (prompt: string, blockId: string, keyed: boolean) => void
  onNextBeat?: (summary: string) => void
  /** Wording for the forward button when it goes somewhere other than a new teacher Beat. */
  nextBeatLabel?: string
  onPracticeSimilar?: (summary: string) => void
  onChangeTopic?: () => void
  /** Reviews due today, shown as one inline line when the Beat finishes; nothing when none. */
  reviewDue?: { count: number; minutes: number }
  onReview?: () => void
  /** The latest dispute on a keyed block's hashed task id, if any. */
  disputeFor?: (taskKey: string) => KeyDispute | undefined
  /** Opens a dispute. A returned reason is shown in place and keeps the note. */
  onDisputeKey?: (event: BeatDisputeEvent) => string | undefined
  /** Withdraws an open dispute. A returned reason is shown in place. */
  onResolveKey?: (event: BeatDisputeResolution) => string | undefined
  /** Optional per-stage content rendered under the current stage (dev review tools). */
  stageFooter?: (stage: BeatStage, stageIndex: number) => ReactNode
  /** The sitting context: during an active sitting help actions refuse with a reason. */
  subject?: SittingContext
}

const fmt = (n?: number) => (n === undefined ? '—' : String(+n.toPrecision(5)))
const clampMiss = (n: number) => Math.min(50, Math.max(0, n))
const clampMsg = (msg: string) => msg.slice(0, 400)

// A bank gloss is one field, so it is only that field's words. Past the limit it ends
// between words: a meaning cut mid-word reads as a different, wrong term.
function trimWords(text: string, limit: number): string {
  const value = text.trim()
  if (value.length <= limit) return value
  const cut = value.slice(0, limit)
  const space = cut.lastIndexOf(' ')
  return (space > limit / 2 ? cut.slice(0, space) : cut).trim()
}

/** One interactive block of the Beat, as `interactiveBeatEntries` lists it. */
type InteractiveEntry = ReturnType<typeof interactiveBeatEntries>[number]


/**
 * The explanation leads its stage: the first `explain` block shows right after any opening
 * notes, ahead of the visuals and questions it talks about. Only the display order changes;
 * each block keeps its position-based key, so saved work and spotlight targets still match.
 */
export function readingOrder(blocks: readonly BeatBlock[]): number[] {
  const order = blocks.map((_, i) => i)
  const explain = blocks.findIndex((b) => b.kind === 'explain')
  if (explain < 0) return order
  let lead = 0
  while (lead < explain && blocks[lead]!.kind === 'note') lead++
  order.splice(explain, 1)
  order.splice(lead, 0, explain)
  return order
}

function CheckpointInput({
  label,
  value,
  readOnly,
  controls,
  describedBy,
  fieldRef,
  set,
  onKeyDown,
}: {
  label: string
  value: string
  readOnly: boolean
  /** The lookup card this field names while it is open. */
  controls?: string
  describedBy?: string
  fieldRef?: (el: HTMLTextAreaElement | null) => void
  set: (val: string) => void
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void
}) {
  const localRef = useRef<HTMLTextAreaElement>(null)
  const latestCb = useRef(fieldRef)
  latestCb.current = fieldRef
  const stableRef = useRef<{ current: HTMLTextAreaElement | null } | null>(null)
  if (!stableRef.current) {
    stableRef.current = {
      get current() {
        return localRef.current
      },
      set current(el: HTMLTextAreaElement | null) {
        localRef.current = el
        latestCb.current?.(el)
      },
    }
  }
  return (
    <MathEntry
      field={stableRef.current}
      rows={1}
      aria-label={label}
      aria-controls={controls}
      aria-describedby={describedBy}
      data-answer-field=""
      placeholder="Type your final answer (e.g. (1 + 2t)e^(-2t)) · Enter to check"
      maxLength={1000}
      value={value}
      readOnly={readOnly}
      set={set}
      onKeyDown={onKeyDown}
    />
  )
}

// Uses portable beatBlockKey / isInteractiveBeatBlock from ../app.
function stageUsesSlider(stage: Beat['stages'][number]) {
  return stage.blocks.some(
    (b) =>
      b.kind === 'curve' ||
      b.kind === 'field' ||
      b.kind === 'pulse' ||
      b.kind === 'bars' ||
      b.kind === 'value' ||
      b.kind === 'sketch' ||
      b.kind === 'stats' ||
      (b.kind === 'formula' && !!b.readout) ||
      (b.kind === 'table' && b.rows.some((r) => !!r.activeWhen)),
  )
}

export function BeatView({
  identity,
  tool,
  work,
  topic,
  point,
  mark,
  busy,
  temporary,
  canEscalate = true,
  teacherHelp,
  lookup,
  change,
  ask,
  onCheckKey,
  onAddToBank,
  bankHas,
  onEvidence,
  onCompleteBeat,
  onFreshVariant,
  onEscalate,
  onNextBeat,
  nextBeatLabel = 'Next beat',
  onPracticeSimilar,
  onChangeTopic,
  reviewDue,
  onReview,
  disputeFor,
  onDisputeKey,
  onResolveKey,
  stageFooter,
  subject,
}: Props) {
  const sitting = subject ?? outsideSitting
  const [helpNotice, setHelpNotice] = useState('')
  const refuse = (reason: string | undefined) => {
    if (reason) setHelpNotice(reason)
    return !!reason
  }
  const applyHelp = (result: BeatHelpResult, apply: (patch: Partial<BeatWork>) => void) => {
    if (refuse(result.reason) || !result.patch) return
    setHelpNotice('')
    apply(result.patch)
  }
  const bw: BeatWork = work.beat ?? { stage: 0 }
  const stageIdx = Math.min(bw.stage, tool.stages.length - 1)
  const stage = tool.stages[stageIdx]!
  const sliderValue = tool.control ? (work.value ?? tool.control.start) : 0
  const root = useRef<HTMLElement>(null)
  const stageBody = useRef<HTMLDivElement>(null)
  const prevStage = useRef(stageIdx)
  const stageNavTo = useRef<number | null>(null)
  // A stage change is a new page: land at its top under the module header, not where the last
  // page was left scrolled. Only navigation started inside this Beat moves the view, and focus
  // only follows when it was already in this tile (never stolen from the composer).
  useEffect(() => {
    if (prevStage.current === stageIdx) return
    prevStage.current = stageIdx
    const target = stageNavTo.current
    stageNavTo.current = null
    // The review footer can advance with a verdict in the same saved edit.
    if (target !== stageIdx && !stageFooter) return
    const body = stageBody.current
    if (!body) return
    scrollPageToTop(body)
    const active = document.activeElement
    if (!active || active === document.body || root.current?.contains(active)) {
      body.focus({ preventScroll: true })
    }
  }, [stageIdx])

  const mac = isMac()
  // ⌘S and ⌘⇧A belong to the formula or table block that has focus. Anywhere else ⌘S
  // still saves the card, so a block stops the event before StudyRoom sees it. A block
  // already in the bank stops nothing: ⌘S falls through to the card's own save.
  const bankKeys = (e: KeyboardEvent<HTMLElement>, add: () => void, done: boolean) => {
    if (!onAddToBank || done) return
    if (!(e.metaKey || (!mac && e.ctrlKey)) || e.altKey || e.nativeEvent.isComposing || e.repeat) return
    const key = e.key.toLowerCase()
    if (key === 's' ? e.shiftKey : !(key === 'a' && e.shiftKey)) return
    if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return
    e.preventDefault()
    e.stopPropagation()
    add()
  }
  const keyNames = mac ? 'Meta+S Meta+Shift+A' : 'Control+S Control+Shift+A'
  const shortKeys = mac ? '⌘S or ⌘⇧A' : 'Ctrl+S or Ctrl+Shift+A'

  // The block a guided explanation is currently talking about (1-based, in the current stage).
  const [spot, setSpot] = useState<{ stage: number; target: number }>()
  const spotted = (idx: number) => spot?.stage === stageIdx && spot.target === idx + 1
  const [milestoneFeedback, setMilestoneFeedback] = useState<Record<string, LocalCheckResult | undefined>>({})
  // A settled attempt whose only help was a bank lookup: the pending flag is cleared when the
  // Beat completes, so the pill remembers what the attempt itself carried.
  const [referenceOnly, setReferenceOnly] = useState<Record<string, boolean>>({})
  const [openMilestonesLocal, setOpenMilestonesLocal] = useState<Record<string, boolean>>({})
  const checkpointFields = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const solutionRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  // The key dispute starts in the checkpoint itself: a draft note, whether the form is open,
  // and any refusal to show in place. The saved dispute lives in the subject, owned by the parent.
  const [disputeFormOpen, setDisputeFormOpen] = useState<Record<string, boolean>>({})
  const [disputeDrafts, setDisputeDrafts] = useState<Record<string, string>>({})
  const [disputeReasons, setDisputeReasons] = useState<Record<string, string | undefined>>({})
  const disputeTriggers = useRef<Map<string, HTMLButtonElement>>(new Map())
  const disputeNotes = useRef<Map<string, HTMLTextAreaElement>>(new Map())
  const disputeStatuses = useRef<Map<string, HTMLElement>>(new Map())
  const focusDispute = <T extends HTMLElement>(targets: { current: Map<string, T> }, key: string) =>
    queueMicrotask(() => targets.current.get(key)?.focus())

  // One claim UI shared by every keyed local check. The learner opens it after a wrong check
  // or withdraws it; only a changed key from the teacher can settle it as corrected.
  const renderDispute = (key: string, idx: number, prompt: string, canClaim: boolean) => {
    if (temporary || !onDisputeKey || !disputeFor) return null
    const taskKey = beatTaskKey(tool, stageIdx, idx, prompt)
    const dispute = disputeFor(taskKey)
    const disputed = !!dispute && !dispute.resolution
    const settled = dispute?.resolution
    const formOpen = !!disputeFormOpen[key] && !dispute
    const sendDispute = () => {
      const reason = onDisputeKey?.({ taskKey, note: (disputeDrafts[key] ?? '').trim() || undefined })
      if (reason) {
        setDisputeReasons((prev) => ({ ...prev, [key]: reason }))
        return
      }
      setDisputeFormOpen((prev) => ({ ...prev, [key]: false }))
      setDisputeDrafts((prev) => ({ ...prev, [key]: '' }))
      setDisputeReasons((prev) => ({ ...prev, [key]: undefined }))
      focusDispute(disputeStatuses, key)
    }
    const cancelDispute = () => {
      setDisputeFormOpen((prev) => ({ ...prev, [key]: false }))
      setDisputeDrafts((prev) => ({ ...prev, [key]: '' }))
      setDisputeReasons((prev) => ({ ...prev, [key]: undefined }))
      focusDispute(disputeTriggers, key)
    }
    // The learner has no new key: they can only say the key was right.
    const keepKey = () => {
      const reason = onResolveKey?.({ taskKey, outcome: 'key-stands' })
      if (reason) {
        setDisputeReasons((prev) => ({ ...prev, [key]: reason }))
        return
      }
      setDisputeReasons((prev) => ({ ...prev, [key]: undefined }))
      focusDispute(disputeStatuses, key)
    }
    return (
      <>
        {disputed && (
          <div className="beat-dispute">
            <p
              className="beat-dispute-status"
              role="status"
              aria-live="polite"
              tabIndex={-1}
              ref={(el) => {
                if (el) disputeStatuses.current.set(key, el)
                else disputeStatuses.current.delete(key)
              }}
            >
              Disputed: this question won't count toward your progress until the key is settled.
            </p>
            <div className="beat-dispute-actions">
              <button type="button" className="suggestion" onClick={keepKey}>
                The key was right
              </button>
              <button
                type="button"
                className="suggestion"
                onClick={() =>
                  (onCheckKey ?? ask)(
                    `Please check the key for this question: "${prompt.slice(0, 80)}". `,
                  )
                }
              >
                Ask the teacher to check
              </button>
            </div>
          </div>
        )}

        {settled && (
          <p
            className="beat-dispute-status"
            role="status"
            aria-live="polite"
            tabIndex={-1}
            ref={(el) => {
              if (el) disputeStatuses.current.set(key, el)
              else disputeStatuses.current.delete(key)
            }}
          >
            {settled.outcome === 'key-stands'
              ? 'The key stands. This question counts toward your progress again.'
              : 'Key corrected. A new answer here can count.'}
          </p>
        )}

        {disputeReasons[key] && (
          <p className="beat-dispute-reason" role="status" aria-live="polite">
            {disputeReasons[key]}
          </p>
        )}

        {formOpen && (
          <div className="beat-dispute-form">
            <label className="beat-dispute-label">
              <span>What looks wrong? (optional)</span>
              <textarea
                className="beat-dispute-note"
                rows={2}
                maxLength={300}
                value={disputeDrafts[key] ?? ''}
                ref={(el) => {
                  if (el) disputeNotes.current.set(key, el)
                  else disputeNotes.current.delete(key)
                }}
                onChange={(e) => setDisputeDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            </label>
            <div className="beat-dispute-actions">
              <button type="button" className="primary" onClick={sendDispute}>
                <Send aria-hidden="true" /> Send
              </button>
              <button type="button" className="outline" onClick={cancelDispute}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {canClaim && !dispute && !formOpen && (
          <button
            type="button"
            className="text-link beat-dispute-link"
            ref={(el) => {
              if (el) disputeTriggers.current.set(key, el)
              else disputeTriggers.current.delete(key)
            }}
            onClick={() => {
              setDisputeFormOpen((prev) => ({ ...prev, [key]: true }))
              focusDispute(disputeNotes, key)
            }}
          >
            I think the key is wrong
          </button>
        )}
      </>
    )
  }

  const updateBeat = (patch: Partial<BeatWork>, extra?: Partial<Work>) => {
    const merged: BeatWork = { ...bw, ...patch, stage: bw.stage }
    const nextBeat: BeatWork =
      patch.stage === undefined ? merged : reachBeatStage(merged, patch.stage)
    const stamped = beatWorkPatchAdvances(patch) ? touchBeatWork(nextBeat, localClock().now) : nextBeat
    change({ ...extra, index: nextBeat.stage, beat: stamped })
  }

  const goToStage = (next: number) => {
    if (next === stageIdx || next < 0 || next >= tool.stages.length) return
    stageNavTo.current = next
    updateBeat({ stage: next })
  }

  const completedMap = bw.completed ?? {}
  const inputsMap = bw.inputs ?? {}
  const hintsMap = bw.hints ?? {}
  const missesMap = bw.misses ?? {}
  const walkthroughOpenMap = bw.walkthroughOpen ?? {}
  const walkthroughSeenMap = bw.walkthroughSeen ?? {}
  const milestoneRevealedMap = bw.milestoneRevealed ?? {}
  const classificationsMap = bw.classifications ?? {}
  const predictionsMap = bw.predictions ?? {}
  const spottedMap = bw.spotted ?? {}
  const variantMap = bw.variantIndex ?? {}

  // A reference lookup helps only the answer field that read it. Hint, walkthrough and
  // visual teacher help still cover the whole Beat.
  const helpFor = (key: string) =>
    teacherHelp && teacherHelp.block !== undefined && teacherHelp.block !== key
      ? { hint: teacherHelp.hint, walkthrough: teacherHelp.walkthrough, visual: teacherHelp.visual }
      : teacherHelp

  const stageDone = (sIdx: number) => beatStageDone(tool, bw, sIdx)

  const allInteractive = interactiveBeatEntries(tool)
  const beatComplete = isBeatComplete(tool, bw)
  const anyAssisted = allInteractive.some(({ key }) => completedMap[key] === 'assisted' || completedMap[key] === 'revealed')
  const anyRevealed = allInteractive.some(({ key }) => completedMap[key] === 'revealed')
  const checkpointsInStage = stage.blocks.filter((b) => b.kind === 'checkpoint').length

  const emitEvidence = (event: BeatEvidenceEvent) => {
    // Temporary sidecar detours never record subject evidence or advance the learning path.
    if (temporary) return
    onEvidence(event)
  }

  const firstCheckpointWithVariants = allInteractive.find(
    (entry): entry is InteractiveEntry & { block: CheckpointBlock } =>
      entry.block.kind === 'checkpoint' &&
      !!entry.block.variants?.length &&
      (variantMap[entry.key] ?? 0) < entry.block.variants.length &&
      (completedMap[entry.key] === 'assisted' || completedMap[entry.key] === 'revealed'),
  )

  const startFreshVariant = (block: CheckpointBlock, key: string, stage: number) => {
    // app/beat decides when a fresh attempt is allowed and what it clears; the card only shows it.
    let applied = false
    applyHelp(freshBeatVariant(block, bw, key, stage, sitting), (patch) => {
      applied = true
      setOpenMilestonesLocal((prev) => ({ ...prev, [key]: false }))
      setReferenceOnly((prev) => {
        if (!(key in prev)) return prev
        const next = { ...prev }
        delete next[key]
        return next
      })
      updateBeat(patch)
    })
    if (!applied) return
    onFreshVariant?.()
    queueMicrotask(() => checkpointFields.current.get(key)?.focus())
  }

  const renderCheckpoint = (block: CheckpointBlock, key: string, idx: number) => {
    const vIdx = variantMap[key] ?? 0
    const variant = vIdx > 0 ? block.variants?.[vIdx - 1] : undefined
    const prompt = variant?.prompt ?? block.prompt
    const why = variant?.why ?? block.why
    const hints = variant?.hints ?? block.hints ?? []
    const milestones = variant?.milestones ?? block.milestones ?? []
    const input = inputsMap[key] ?? ''
    const hintCount = hintsMap[key] ?? 0
    const missInfo = missesMap[key]
    const status = completedMap[key]
    const showMilestones = !!openMilestonesLocal[key]
    const walkPart = walkthroughOpenMap[key]
    const hasKey = !!(variant?.answerExpr || block.answerExpr || block.check)
    const hasMoreVariants = !!block.variants?.length && vIdx < block.variants.length
    const answerLabel =
      checkpointsInStage > 1 ? `Final answer · ${prompt.slice(0, 60)}` : 'Final answer'
    // The pill says reference when a bank lookup was the only help on this attempt.
    const helpNow = beatBlockHelp(bw, key, { teacherHelp: helpFor(key) })
    const onlyReference = (help: EvidenceRecord['help']) =>
      !!help.reference && help.hint === 0 && !help.walkthrough && !help.visual && !help.revealed
    const showsReference = !!status && (referenceOnly[key] ?? onlyReference(helpNow))
    const answerCard = lookup?.block === key ? lookup.id : undefined
    // A keyed miss is the only moment a claim can start, never before an attempt or after a match.
    const mismatchShown = !status && hasKey && !!missInfo && missInfo.lastKind === 'mismatch'

    const submitCheckpoint = () => {
      const trimmed = input.trim()
      // Never re-grade or overwrite evidence once this checkpoint attempt is already settled.
      if (!trimmed || status) return
      setDisputeReasons((prev) => (prev[key] === undefined ? prev : { ...prev, [key]: undefined }))
      const taskKey = beatTaskKey(tool, stageIdx, idx, prompt)
      const milestoneHintUsed = milestones.some((_, mi) => (hintsMap[beatMilestoneKey(key, vIdx, mi)] ?? 0) > 0)
      const help = beatBlockHelp(bw, key, { milestoneHintUsed, teacherHelp: helpFor(key) })
      const res = checkBeatCheckpoint(block, trimmed, vIdx)
      if (!res) {
        const nextMiss = {
          count: clampMiss((missInfo?.count ?? 0) + 1),
          unrecognized: clampMiss((missInfo?.unrecognized ?? 0) + 1),
          lastKind: 'abstain',
          lastMessage: clampMsg(
            hasKey
              ? 'Could not parse that expression locally. Check notation or ask your teacher to review it.'
              : 'Open response ready for your teacher to review.',
          ),
        }
        updateBeat({ misses: { ...missesMap, [key]: nextMiss } })
        return
      }
      if (res.matches) {
        const usedHelp = beatHelpUsed(help)
        const nextStatus = usedHelp ? 'assisted' : 'clean'
        setReferenceOnly((prev) => ({ ...prev, [key]: usedHelp && onlyReference(help) }))
        const nextCompleted = { ...completedMap, [key]: nextStatus as 'clean' | 'assisted' }
        const nextBeatState: BeatWork = {
          ...bw,
          completed: nextCompleted,
          misses: {
            ...missesMap,
            [key]: { count: clampMiss(missInfo?.count ?? 0), unrecognized: 0, lastKind: 'exact', lastMessage: clampMsg(res.message) },
          },
        }
        updateBeat({ completed: nextCompleted, misses: nextBeatState.misses })
        emitEvidence({
          step: stageIdx,
          block: key,
          taskKey,
          result: 'match',
          keyed: true,
          help,
          beatComplete: isBeatComplete(tool, nextBeatState),
        })
        queueMicrotask(() => solutionRefs.current.get(key)?.focus())
        return
      }
      const unrecognized =
        res.kind === 'mismatch' ? clampMiss((missInfo?.unrecognized ?? 0) + 1) : clampMiss(missInfo?.unrecognized ?? 0)
      updateBeat({
        misses: {
          ...missesMap,
          [key]: {
            count: clampMiss((missInfo?.count ?? 0) + 1),
            unrecognized,
            lastKind: res.kind,
            lastMessage: clampMsg(res.message),
            ...(res.slip ? { slip: res.slip } : {}),
          },
        },
      })
      emitEvidence({
        step: stageIdx,
        block: key,
        taskKey,
        result: 'mismatch',
        keyed: true,
        help,
        beatComplete: false,
        ...(res.slip ? { slip: res.slip } : {}),
      })
    }

    const revealHint = () =>
      applyHelp(nextBeatHint(bw, key, hintCount, hints.length, !!status, sitting), updateBeat)

    const toggleWalkthrough = () => {
      if (!block.walkthrough) return
      applyHelp(beatWalkthroughPatch(bw, key, walkPart === undefined ? 0 : undefined, sitting), updateBeat)
    }

    const revealAnswer = () => {
      if (status) return
      const result = revealBeatAnswer(bw, key, sitting)
      if (refuse(result.reason) || !result.patch) return
      setHelpNotice('')
      const taskKey = beatTaskKey(tool, stageIdx, idx, prompt)
      const milestoneHintUsed = milestones.some((_, mi) => (hintsMap[beatMilestoneKey(key, vIdx, mi)] ?? 0) > 0)
      const help = { ...beatBlockHelp(bw, key, { milestoneHintUsed, teacherHelp: helpFor(key) }), revealed: true }
      updateBeat(result.patch)
      emitEvidence({
        step: stageIdx,
        block: key,
        taskKey,
        result: 'revealed',
        keyed: false,
        help,
        beatComplete: false,
      })
      queueMicrotask(() => solutionRefs.current.get(key)?.focus())
    }

    const pointed = point === idx + 1 || point === block.id || point === 'step' || spotted(idx)
    const shouldEscalate =
      !status &&
      ((missInfo?.unrecognized ?? 0) >= 2 || (!hasKey && !!missInfo?.count) || missInfo?.lastKind === 'abstain')

    return (
      <div
        key={key}
        className={'beat-block beat-checkpoint' + (pointed ? ' teacher-point' : '') + (status ? ' is-done' : '')}
        tabIndex={pointed ? -1 : undefined}
        data-beat-block={block.id ?? String(idx + 1)}
        data-answer-block={key}
      >
        <div className="beat-block-head">
          <span className="beat-block-tag">
            {vIdx > 0 ? `Fresh try #${vIdx}` : 'Solve on paper · Final answer'}
          </span>
          <div className="beat-block-tools">
            {status && (
              <span className={'beat-status-pill ' + status}>
                <CheckCircle2 aria-hidden="true" />
                {status === 'clean'
                  ? 'Unaided'
                  : status === 'assisted'
                    ? showsReference
                      ? 'With reference'
                      : 'With help'
                    : 'Revealed'}
              </span>
            )}
            <button
              type="button"
              className="beat-mini-btn"
              aria-label={`Ask about ${prompt.slice(0, 60)}`}
              onClick={() => ask(`About "${prompt.slice(0, 80)}": `)}
            >
              <MessageSquare aria-hidden="true" /> Ask
            </button>
          </div>
        </div>

        <div className="beat-prompt">
          <MathText>{prompt}</MathText>
        </div>

        <div className="beat-answer-row">
          <CheckpointInput
            label={answerLabel}
            value={input}
            readOnly={!!status}
            controls={answerCard}
            describedBy={answerCard}
            fieldRef={(el) => {
              if (el) checkpointFields.current.set(key, el)
              else checkpointFields.current.delete(key)
            }}
            set={(val) => updateBeat({ inputs: { ...inputsMap, [key]: val } })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submitCheckpoint()
              }
            }}
          />
          {!status && (
            <button
              type="button"
              className="primary"
              disabled={!input.trim()}
              onClick={submitCheckpoint}
            >
              <Check aria-hidden="true" /> Check
            </button>
          )}
        </div>

        {missInfo?.lastMessage && (
          <div
            className={'beat-feedback ' + (missInfo.lastKind === 'exact' ? 'is-ok' : 'is-cue')}
            role="status"
          >
            {missInfo.lastKind === 'exact' ? (
              <CheckCircle2 aria-hidden="true" />
            ) : (
              <AlertTriangle aria-hidden="true" />
            )}
            <span>
              {missInfo.slip && <span className="beat-slip">{slipLabel(missInfo.slip)} · </span>}
              <MathText>{missInfo.lastMessage}</MathText>
            </span>
          </div>
        )}

        {renderDispute(key, idx, prompt, mismatchShown)}

        {shouldEscalate && canEscalate && (
          <div className="beat-escalate">
            <span>Want your teacher to inspect your answer directly?</span>
            <button
              type="button"
              className="suggestion"
              disabled={busy}
              onClick={() =>
                onEscalate(
                  `Check my answer on "${prompt}": My answer is ${input.trim() || '(blank)'}.`,
                  key,
                  hasKey,
                )
              }
            >
              <Send aria-hidden="true" /> Ask teacher to check
            </button>
          </div>
        )}
        {shouldEscalate && !canEscalate && (
          <small className="beat-private-note" role="status">
            Uses material outside the current sharing selection.
          </small>
        )}

        <div className="beat-action-bar">
          {!status && hints.length > 0 && hintCount < hints.length && (
            <button type="button" className="suggestion" onClick={revealHint}>
              <Lightbulb aria-hidden="true" /> {hintCount === 0 ? 'Hint' : `Another hint (${hintCount}/${hints.length})`}
            </button>
          )}
          {milestones.length > 0 && (
            <button
              type="button"
              className="suggestion"
              aria-expanded={showMilestones}
              onClick={() => setOpenMilestonesLocal((prev) => ({ ...prev, [key]: !showMilestones }))}
            >
              {showMilestones ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
              Check intermediate steps ({milestones.length})
            </button>
          )}
          {block.walkthrough && (
            <button type="button" className="suggestion" aria-expanded={walkPart !== undefined} onClick={toggleWalkthrough}>
              <BookOpen aria-hidden="true" /> {walkPart === undefined ? 'Walk through similar' : 'Hide walkthrough'}
            </button>
          )}
          {!status && (
            <button type="button" className="text-link" onClick={revealAnswer}>
              Show answer
            </button>
          )}
          {(status === 'assisted' || status === 'revealed') && hasMoreVariants && (
            <button
              type="button"
              className="primary"
              onClick={() => startFreshVariant(block, key, stageIdx)}
            >
              <RefreshCw aria-hidden="true" /> Try a fresh one unaided
            </button>
          )}
        </div>

        {hintCount > 0 && (
          <ol className="beat-hints" aria-label="Hints" aria-live="polite">
            {hints.slice(0, hintCount).map((h, hi) => (
              <li key={hi}>
                <small>Hint {hi + 1}</small>
                <span>
                  <MathText>{h}</MathText>
                </span>
              </li>
            ))}
          </ol>
        )}

        {block.walkthrough && walkPart !== undefined && (
          <div className="beat-inline-walkthrough" role="region" aria-label={block.walkthrough.title}>
            <FadedExample steps={block.walkthrough.steps}>
              <div className="beat-walk-head">
                <strong>
                  <MathText>{block.walkthrough.title}</MathText>
                </strong>
                <small>
                  Part {walkPart + 1} of {block.walkthrough.steps.length}
                </small>
              </div>
              <div className="beat-walk-step">
                <p className="beat-walk-how">
                  <MathText>{block.walkthrough.steps[walkPart]!.how}</MathText>
                </p>
                <p className="beat-walk-why">
                  <MathText>{block.walkthrough.steps[walkPart]!.why}</MathText>
                </p>
              </div>
              <div className="beat-walk-nav">
                {walkPart > 0 && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() => applyHelp(beatWalkthroughPatch(bw, key, walkPart - 1, sitting), updateBeat)}
                  >
                    Previous
                  </button>
                )}
                {walkPart + 1 < block.walkthrough.steps.length && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => applyHelp(beatWalkthroughPatch(bw, key, walkPart + 1, sitting), updateBeat)}
                  >
                    Next part <ArrowRight aria-hidden="true" />
                  </button>
                )}
              </div>
            </FadedExample>
          </div>
        )}

        {showMilestones && milestones.length > 0 && (
          <ol className="beat-milestones" aria-label="Intermediate checkpoints">
            {milestones.map((m, mi) => {
              // Namespaced by variant so switching to a fresh variant never leaks prior milestone work or explanations.
              const mk = beatMilestoneKey(key, vIdx, mi)
              const mIn = inputsMap[mk] ?? ''
              const mFb = milestoneFeedback[mk]
              const mH = hintsMap[mk] ?? 0
              const mStatus = completedMap[mk]
              const mShow = mStatus === 'revealed' || mStatus === 'clean' || mStatus === 'assisted'
              const hasMKey = !!(m.answerExpr || m.check)
              const checkM = () => {
                const res = checkBeatMilestone(m, mIn)
                if (!res) {
                  if (hasMKey) {
                    // Never reveal the explanation for free when a keyed milestone cannot be parsed.
                    setMilestoneFeedback((prev) => ({
                      ...prev,
                      [mk]: {
                        matches: false,
                        message: 'Could not parse that expression locally. Check notation or tap Show to see this step.',
                      },
                    }))
                    return
                  }
                  setMilestoneFeedback((prev) => ({
                    ...prev,
                    [mk]: {
                      matches: false,
                      message: 'Compare your work with the step explanation below.',
                    },
                  }))
                  const reveal = revealBeatMilestone(bw, key, mk, sitting)
                  if (refuse(reveal.reason)) return
                  if (reveal.patch) updateBeat(reveal.patch)
                  return
                }
                setMilestoneFeedback((prev) => ({ ...prev, [mk]: res }))
                if (res.matches) {
                  updateBeat({ completed: { ...completedMap, [mk]: mH > 0 ? 'assisted' : 'clean' } })
                }
              }
              return (
                <li key={mk} className={'beat-milestone' + (mFb?.matches || mStatus === 'clean' ? ' is-ok' : '')}>
                  <div className="beat-milestone-head">
                    <strong>
                      Step {mi + 1} · <MathText>{m.label}</MathText>
                    </strong>
                    <button
                      type="button"
                      className="beat-mini-btn"
                      aria-label={`Ask about ${m.label}`}
                      onClick={() => ask(`About milestone "${m.label}": `)}
                    >
                      <MessageSquare aria-hidden="true" /> Ask
                    </button>
                  </div>
                  <p>
                    <MathText>{m.ask}</MathText>
                  </p>
                  <div className="beat-milestone-row">
                    <input
                      type="text"
                      aria-label={m.label}
                      placeholder="Copy your intermediate result from paper…"
                      maxLength={1000}
                      value={mIn}
                      onChange={(e) => updateBeat({ inputs: { ...inputsMap, [mk]: e.target.value.slice(0, 2000) } })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          checkM()
                        }
                      }}
                    />
                    <button type="button" className="outline" disabled={!mIn.trim()} onClick={checkM}>
                      Check
                    </button>
                    {m.hints && mH < m.hints.length && !mShow && !status && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => {
                          applyHelp(
                            nextMilestoneHint(bw, mk, mH, m.hints?.length ?? 0, mShow || !!status, sitting),
                            updateBeat,
                          )
                        }}
                      >
                        Hint
                      </button>
                    )}
                    {!mShow && !status && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => applyHelp(revealBeatMilestone(bw, key, mk, sitting), updateBeat)}
                      >
                        Show
                      </button>
                    )}
                  </div>
                  {mIn.trim() && (
                    <div className="beat-milestone-preview">
                      <MathText>{formatMath(mIn)}</MathText>
                    </div>
                  )}
                  {mFb && (
                    <p className={'beat-milestone-fb ' + (mFb.matches ? 'is-ok' : 'is-cue')} role="status">
                      <MathText>{mFb.message}</MathText>
                    </p>
                  )}
                  {m.hints && mH > 0 && (
                    <p className="beat-milestone-hint">
                      <MathText>{m.hints[mH - 1]!}</MathText>
                    </p>
                  )}
                  {mShow && (
                    <p className="beat-milestone-why">
                      <MathText>{m.why}</MathText>
                    </p>
                  )}
                </li>
              )
            })}
          </ol>
        )}

        {(status === 'clean' || status === 'assisted' || status === 'revealed') && (
          <div
            ref={(el) => {
              if (el) solutionRefs.current.set(key, el)
              else solutionRefs.current.delete(key)
            }}
            tabIndex={-1}
            className="beat-solution"
          >
            <strong>{status === 'revealed' ? 'Worked solution' : 'Why it works'}</strong>
            <p>
              <MathText>{why}</MathText>
            </p>
          </div>
        )}
      </div>
    )
  }

  const renderPhaseLine = (block: Extract<BeatBlock, { kind: 'phase-line' }>, key: string, pointed: boolean) => {
    const analysis = analyzePhaseLine({ f: block.f, variable: block.variable, points: block.points })
    const v = analysis.ok ? analysis.variable : (block.variable ?? 'y')
    const num = (n: number) => String(+n.toPrecision(4))
    const rows: { kind: string; text: string }[] = []
    if (analysis.ok) {
      const { points, intervals } = analysis
      // Top of the line (largest value) first, the way a phase line is read.
      for (let i = intervals.length - 1; i >= 0; i--) {
        const below = points[i - 1]
        const above = points[i]
        const range =
          below && above
            ? `$${num(below.at)} < ${v} < ${num(above.at)}$`
            : above
              ? `$${v} < ${num(above.at)}$`
              : below
                ? `$${v} > ${num(below.at)}$`
                : `every $${v}$`
        const up = intervals[i]!.sign > 0
        rows.push({ kind: up ? 'up' : 'down', text: `${range}: $${v}' ${up ? '>' : '<'} 0$, so $${v}$ ${up ? 'rises' : 'falls'}` })
        if (below) rows.push({ kind: below.kind, text: `$${v} = ${num(below.at)}$ · ${below.kind}` })
      }
    }
    const marks: Record<string, string> = { up: '↑', down: '↓', stable: '●', unstable: '○', 'semi-stable': '◐' }
    return (
      <div key={key} className={'beat-block beat-phase-line' + (pointed ? ' teacher-point' : '')} tabIndex={pointed ? -1 : undefined}>
        <div className="beat-block-head">
          <span className="beat-block-tag">
            <MathText>{block.title ?? 'Phase line'}</MathText>
          </span>
          <span className="beat-phase-eq">
            <MathText>{block.equation.includes('$') ? block.equation : `$${block.equation}$`}</MathText>
          </span>
        </div>
        {block.caption && (
          <p className="beat-phase-caption">
            <MathText>{block.caption}</MathText>
          </p>
        )}
        {analysis.ok ? (
          <ol className="beat-phase" aria-label={`Phase line, largest ${v} first`}>
            {rows.map((row, i) => (
              <li
                key={i}
                data-kind={row.kind}
                className={row.kind === 'up' || row.kind === 'down' ? 'beat-phase-run' : 'beat-phase-point'}
              >
                <span className="beat-phase-mark" aria-hidden="true">
                  {marks[row.kind]}
                </span>
                <span>
                  <MathText>{row.text}</MathText>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="beat-phase-unavailable">
            This phase line doesn’t match its equation, so it isn’t drawn. Ask to have it redrawn.
          </p>
        )}
      </div>
    )
  }

  const renderBlock = (block: BeatBlock, idx: number) => {
    const key = beatBlockKey(stageIdx, idx)
    const pointed = point === idx + 1 || ('id' in block && block.id && point === block.id) || spotted(idx)

    if (
      block.kind === 'sketch' ||
      block.kind === 'curve' ||
      block.kind === 'field' ||
      block.kind === 'pulse' ||
      block.kind === 'bars' ||
      block.kind === 'value' ||
      block.kind === 'stats' ||
      block.kind === 'note'
    ) {
      return (
        <div
          key={key}
          className={'beat-block beat-visual kind-' + block.kind + (pointed ? ' teacher-point' : '')}
          tabIndex={pointed ? -1 : undefined}
        >
          {pointed && <Sparkles className="pointer-star" aria-hidden="true" />}
          <CanvasBlockView
            block={block}
            identity={`${identity}:${stage.id}:${idx}`}
            value={sliderValue}
            control={tool.control}
            highlighted={pointed ? mark : undefined}
            change={tool.control ? (v) => change({ value: v }) : undefined}
            ask={ask}
          />
        </div>
      )
    }

    if (block.kind === 'formula') {
      const readoutVal = block.readout ? calculate(block.readout.formula, sliderValue) : undefined
      const formulaTitle = block.title ?? tool.title + ' · Formula'
      // The bank entry keeps everything the old pinned reference card showed: the formula,
      // its caption and its part lines.
      const formulaBody = [
        `$$${block.latex}$$`,
        ...(block.caption ? [block.caption] : []),
        ...(block.parts?.map((p) => `- **$${p.symbol}$ (${p.label})**: ${p.role}${p.note ? ' — ' + p.note : ''}`) ?? []),
      ].join('\n\n')
      const candidate: BeatBankBlock = {
        kind: 'formula',
        title: formulaTitle.trim().slice(0, 120),
        body: formulaBody,
        baseBody: `$$${block.latex}$$`,
        titleAuthored: !!block.title?.trim(),
        ...(block.parts?.length
          ? {
              symbols: block.parts.map((p) => ({
                symbol: p.symbol.trim().slice(0, 60),
                meaning: trimWords(p.label, 160),
                ...(p.color ? { color: p.color } : {}),
              })),
            }
          : {}),
        pin: {
          title: formulaTitle,
          sections: [
            {
              id: 's1',
              heading: block.title ?? 'Key Formula',
              body: formulaBody,
            },
          ],
        },
      }
      const isBanked = !!bankHas?.(candidate)
      const addFormula = () => onAddToBank?.(candidate)
      return (
        <div
          key={key}
          role="group"
          aria-label={formulaTitle}
          aria-keyshortcuts={onAddToBank ? keyNames : undefined}
          className={'beat-block beat-formula' + (pointed ? ' teacher-point' : '')}
          tabIndex={0}
          onKeyDown={(e) => bankKeys(e, addFormula, isBanked)}
        >
          <div className="beat-block-head">
            <span className="beat-block-tag">
              <MathText>{block.title ?? 'Key Formula'}</MathText>
            </span>
            <div className="beat-block-tools">
              {onAddToBank && (
                <button
                  type="button"
                  className={'beat-mini-btn' + (isBanked ? ' is-banked' : '')}
                  title={isBanked ? 'Already in your bank' : `Add to bank and pin it to the desk (${shortKeys})`}
                  aria-label={(isBanked ? 'In your bank: ' : 'Add to bank: ') + formulaTitle}
                  aria-disabled={isBanked ? 'true' : undefined}
                  onClick={() => {
                    if (!isBanked) addFormula()
                  }}
                >
                  {isBanked ? <Check aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
                  {isBanked ? 'In your bank' : 'Add to bank'}
                </button>
              )}
            </div>
          </div>
          <div className="beat-formula-hero">
            <AnnotatedEquation
              latex={block.latex}
              parts={block.parts ?? []}
              label={block.title ?? 'Key formula'}
              onAsk={(p) => ask(`About term ${p.symbol} (${p.label}): `)}
            />
          </div>
          {block.caption && (
            <p className="beat-formula-caption">
              <MathText>{block.caption}</MathText>
            </p>
          )}
          {block.readout && (
            <div className="beat-formula-readout">
              <span>
                <MathText>{block.readout.label}</MathText>
              </span>
              <strong>{fmt(readoutVal)}</strong>
            </div>
          )}
        </div>
      )
    }

    if (block.kind === 'table') {
      const tableTitle = block.title ?? tool.title + ' · Reference Table'
      const tableBody = (() => {
        const header = '| ' + block.columns.join(' | ') + ' |'
        const sep = '| ' + block.columns.map(() => '---').join(' | ') + ' |'
        const body = block.rows.map((r) => '| ' + r.cells.join(' | ') + ' |').join('\n')
        return [header, sep, body].join('\n')
      })()
      const candidate: BeatBankBlock = {
        kind: 'table',
        title: tableTitle.trim().slice(0, 120),
        body: tableBody,
        titleAuthored: !!block.title?.trim(),
        pin: { title: tableTitle, sections: [{ id: 's1', heading: block.title ?? 'Reference Table', body: tableBody }] },
      }
      const isBanked = !!bankHas?.(candidate)
      const addTable = () => onAddToBank?.(candidate)
      return (
        <div
          key={key}
          role="group"
          aria-label={tableTitle}
          aria-keyshortcuts={onAddToBank ? keyNames : undefined}
          className={'beat-block beat-table' + (pointed ? ' teacher-point' : '')}
          tabIndex={0}
          onKeyDown={(e) => bankKeys(e, addTable, isBanked)}
        >
          <div className="beat-block-head">
            <span className="beat-block-tag">
              <MathText>{block.title ?? 'Reference Table'}</MathText>
            </span>
            <div className="beat-block-tools">
              {onAddToBank && (
                <button
                  type="button"
                  className={'beat-mini-btn' + (isBanked ? ' is-banked' : '')}
                  title={isBanked ? 'Already in your bank' : `Add to bank and pin it to the desk (${shortKeys})`}
                  aria-label={(isBanked ? 'In your bank: ' : 'Add to bank: ') + tableTitle}
                  aria-disabled={isBanked ? 'true' : undefined}
                  onClick={() => {
                    if (!isBanked) addTable()
                  }}
                >
                  {isBanked ? <Check aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
                  {isBanked ? 'In your bank' : 'Add to bank'}
                </button>
              )}
            </div>
          </div>
          <div className="beat-table-scroll">
            <table>
              <thead>
                <tr>
                  {block.columns.map((col, ci) => (
                    <th key={ci}>
                      <MathText>{col}</MathText>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, ri) => {
                  let active = false
                  if (row.activeWhen) {
                    const val = calculate(row.activeWhen.formula, sliderValue)
                    if (val !== undefined) {
                      const geMin = row.activeWhen.min === undefined || val >= row.activeWhen.min - 1e-7
                      const leMax = row.activeWhen.max === undefined || val <= row.activeWhen.max + 1e-7
                      active = geMin && leMax
                    }
                  }
                  return (
                    <tr key={ri} className={active ? 'is-active-row' : undefined}>
                      {row.cells.map((cell, ci) => (
                        <td key={ci}>
                          <MathText>{cell}</MathText>
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )
    }

    if (block.kind === 'derivation') {
      return (
        <div key={key} className={'beat-block beat-derivation' + (pointed ? ' teacher-point' : '')} tabIndex={pointed ? -1 : undefined}>
          <div className="beat-block-head">
            <span className="beat-block-tag">
              <MathText>{block.title ?? 'Worked Derivation'}</MathText>
            </span>
          </div>
          <ol className="beat-deriv-lines">
            {block.lines.map((line, li) => {
              return (
                <li key={li}>
                  <div className="beat-deriv-row">
                    <span className="beat-deriv-num">{li + 1}</span>
                    <div className="beat-deriv-expr">
                      <MathText>{line.expr.includes('$') ? line.expr : `$${line.expr}$`}</MathText>
                    </div>
                    <span className="beat-rule-tag">
                      <MathText>{line.rule}</MathText>
                    </span>
                    <button
                      type="button"
                      className="beat-mini-btn"
                      aria-label={`Ask about line ${li + 1}`}
                      onClick={() => ask(`About line ${li + 1} (${line.rule}): `)}
                    >
                      <HelpCircle aria-hidden="true" />
                    </button>
                  </div>
                  {line.why && (
                    <p className="beat-deriv-why">
                      <MathText>{line.why}</MathText>
                    </p>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      )
    }

    if (block.kind === 'classify') {
      const picks = classificationsMap[key] ?? {}
      const status = completedMap[key]
      const pickCategory = (itemId: string, cat: string) => {
        const nextPicks = { ...picks, [itemId]: cat }
        const allCorrect = block.items.every((it) => nextPicks[it.id] === it.category)
        const item = block.items.find((it) => it.id === itemId)!
        const wrongNow = cat !== item.category
        const nextMisses =
          wrongNow && !status
            ? {
                ...missesMap,
                [key]: {
                  count: clampMiss((missesMap[key]?.count ?? 0) + 1),
                  lastKind: 'classify',
                  lastMessage: clampMsg(item.cue),
                },
              }
            : missesMap
        const hadMiss = (nextMisses[key]?.count ?? 0) > 0
        const help = beatBlockHelp(bw, key, { hadPriorMiss: hadMiss, teacherHelp: helpFor(key) })
        const usedHelp = beatHelpUsed(help)
        const nextCompleted =
          allCorrect && !status
            ? { ...completedMap, [key]: (usedHelp ? 'assisted' : 'clean') as 'clean' | 'assisted' }
            : completedMap
        const nextBeatState: BeatWork = {
          ...bw,
          classifications: { ...classificationsMap, [key]: nextPicks },
          misses: nextMisses,
          completed: nextCompleted,
        }
        updateBeat({
          classifications: nextBeatState.classifications,
          misses: nextMisses,
          ...(allCorrect && !status ? { completed: nextCompleted } : {}),
        })
        if (allCorrect && !status) {
          emitEvidence({
            step: stageIdx,
            block: key,
            taskKey: beatTaskKey(tool, stageIdx, idx, block.prompt),
            result: 'match',
            keyed: true,
            help,
            beatComplete: isBeatComplete(tool, nextBeatState),
          })
        }
      }
      return (
        <div key={key} className={'beat-block beat-classify' + (pointed ? ' teacher-point' : '')} tabIndex={pointed ? -1 : undefined}>
          <div className="beat-block-head">
            <span className="beat-block-tag">Classify · Method recognition</span>
            {status && (
              <div className="beat-block-tools">
                <span className={'beat-status-pill ' + status}>
                  <CheckCircle2 aria-hidden="true" /> Done
                </span>
              </div>
            )}
          </div>
          <p className="beat-prompt">
            <MathText>{block.prompt}</MathText>
          </p>
          <ul className="beat-classify-list">
            {seededShuffle(block.items, key + block.prompt).map((item) => {
              const chosen = picks[item.id]
              const correct = chosen === item.category
              return (
                <li key={item.id} className={'beat-classify-item' + (chosen ? (correct ? ' is-ok' : ' is-cue') : '')}>
                  <div className="beat-classify-text">
                    <MathText>{item.text}</MathText>
                  </div>
                  <div className="beat-classify-cats" role="group" aria-label={`Category for ${item.text}`}>
                    {block.categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={chosen === cat}
                        className={'beat-cat-chip' + (chosen === cat ? (correct ? ' ok' : ' wrong') : '')}
                        onClick={() => pickCategory(item.id, cat)}
                      >
                        <MathText>{cat}</MathText>
                      </button>
                    ))}
                  </div>
                  {chosen && (
                    <small className="beat-classify-cue" role="status">
                      <MathText>{correct ? `Right — ${item.cue}` : item.cue}</MathText>
                    </small>
                  )}
                </li>
              )
            })}
          </ul>
          {renderDispute(key, idx, block.prompt, !status && missesMap[key]?.lastKind === 'classify')}
        </div>
      )
    }

    if (block.kind === 'spot-error') {
      const pickedLine = spottedMap[key]
      const found = pickedLine === block.errorLine
      const status = completedMap[key]
      const pickLine = (lineNum: number) => {
        const isBug = lineNum === block.errorLine
        const nextMisses =
          !isBug && !status
            ? {
                ...missesMap,
                [key]: {
                  count: clampMiss((missesMap[key]?.count ?? 0) + 1),
                  lastKind: 'spot-error',
                  lastMessage: clampMsg(block.cue ?? 'Look closer—that line follows validly from the previous one.'),
                },
              }
            : missesMap
        const hadMiss = (nextMisses[key]?.count ?? 0) > 0
        const help = beatBlockHelp(bw, key, { hadPriorMiss: hadMiss, teacherHelp: helpFor(key) })
        const usedHelp = beatHelpUsed(help)
        const nextCompleted =
          isBug && !status
            ? { ...completedMap, [key]: (usedHelp ? 'assisted' : 'clean') as 'clean' | 'assisted' }
            : completedMap
        const nextBeatState: BeatWork = {
          ...bw,
          spotted: { ...spottedMap, [key]: lineNum },
          misses: nextMisses,
          completed: nextCompleted,
        }
        updateBeat({
          spotted: nextBeatState.spotted,
          misses: nextMisses,
          ...(isBug && !status ? { completed: nextCompleted } : {}),
        })
        if (isBug && !status) {
          emitEvidence({
            step: stageIdx,
            block: key,
            taskKey: beatTaskKey(tool, stageIdx, idx, block.prompt),
            result: 'match',
            keyed: true,
            help,
            beatComplete: isBeatComplete(tool, nextBeatState),
          })
        }
      }
      return (
        <div key={key} className={'beat-block beat-spot-error' + (pointed ? ' teacher-point' : '')} tabIndex={pointed ? -1 : undefined}>
          <div className="beat-block-head">
            <span className="beat-block-tag">Spot the mistake</span>
            {status && (
              <div className="beat-block-tools">
                <span className={'beat-status-pill ' + status}>
                  <CheckCircle2 aria-hidden="true" /> Found
                </span>
              </div>
            )}
          </div>
          <p className="beat-prompt">
            <MathText>{block.prompt}</MathText>
          </p>
          <ol className="beat-error-lines">
            {block.lines.map((line, li) => {
              const num = li + 1
              const selected = pickedLine === num
              const isBug = num === block.errorLine
              return (
                <li key={num}>
                  <button
                    type="button"
                    aria-label={`Line ${num}${line.label ? ` · ${line.label}` : ''}: ${line.expr}`}
                    aria-pressed={selected}
                    className={
                      'beat-error-line' +
                      (selected ? (isBug ? ' is-found' : ' is-wrong') : '')
                    }
                    onClick={() => pickLine(num)}
                  >
                    <span className="beat-deriv-num">{num}</span>
                    <span className="beat-deriv-expr">
                      <MathText>{line.expr.includes('$') ? line.expr : `$${line.expr}$`}</MathText>
                    </span>
                    {line.label && (
                      <small>
                        <MathText>{line.label}</MathText>
                      </small>
                    )}
                  </button>
                </li>
              )
            })}
          </ol>
          {pickedLine !== undefined && (
            <div className={'beat-feedback ' + (found ? 'is-ok' : 'is-cue')} role="status">
              {found ? <CheckCircle2 aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
              <span>
                <MathText>
                  {found
                    ? `Line ${block.errorLine} is the break. ${block.explanation}`
                    : (block.cue ?? `Line ${pickedLine} is valid—check where an assumption or sign slipped.`)}
                </MathText>
              </span>
            </div>
          )}
          {renderDispute(key, idx, block.prompt, !status && !!missesMap[key] && missesMap[key]?.lastKind === 'spot-error')}
        </div>
      )
    }

    if (block.kind === 'predict') {
      const picked = predictionsMap[key]
      const correct = picked === block.answer
      const pickChoice = (choice: string) => {
        if (picked) return
        const extra: Partial<Work> =
          block.revealAt !== undefined &&
          tool.control &&
          block.revealAt >= tool.control.min &&
          block.revealAt <= tool.control.max
            ? { value: block.revealAt }
            : {}
        const wasComplete = isBeatComplete(tool, bw)
        const nextBeatState: BeatWork = {
          ...bw,
          predictions: { ...predictionsMap, [key]: choice },
          // Pre-reveal predictions test intuition before seeing the answer; a different guess is not "help".
          completed: { ...completedMap, [key]: 'clean' },
        }
        updateBeat(
          {
            predictions: nextBeatState.predictions,
            completed: nextBeatState.completed,
          },
          extra,
        )
        // Advance the path if this prediction was the final interactive block completing the Beat,
        // without recording synthetic mastery evidence for a guess.
        if (!wasComplete && isBeatComplete(tool, nextBeatState)) {
          onCompleteBeat?.()
        }
      }
      return (
        <div key={key} className={'beat-block beat-predict' + (pointed ? ' teacher-point' : '')} tabIndex={pointed ? -1 : undefined}>
          <div className="beat-block-head">
            <span className="beat-block-tag">Predict before reveal</span>
          </div>
          <p className="beat-prompt">
            <MathText>{block.prompt}</MathText>
          </p>
          <div className="beat-predict-choices" role="group" aria-label="Prediction choices">
            {seededShuffle(block.choices, key + block.prompt).map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                disabled={!!picked}
                aria-pressed={picked === c}
                className={
                  'beat-cat-chip' +
                  (picked
                    ? c === block.answer
                      ? ' ok'
                      : picked === c
                        ? ' wrong'
                        : ''
                    : '')
                }
                onClick={() => pickChoice(c)}
              >
                <MathText>{c}</MathText>
              </button>
            ))}
          </div>
          {picked && (
            <div className={'beat-feedback ' + (correct ? 'is-ok' : 'is-cue')} role="status">
              {correct ? <CheckCircle2 aria-hidden="true" /> : <Lightbulb aria-hidden="true" />}
              <span>
                <MathText>{block.why}</MathText>
              </span>
            </div>
          )}
        </div>
      )
    }

    if (block.kind === 'checkpoint') return renderCheckpoint(block, key, idx)
    if (block.kind === 'phase-line') return renderPhaseLine(block, key, !!pointed)
    if (block.kind === 'explain') {
      const taps: Record<number, string> = {}
      for (const [k, v] of Object.entries(bw.taps ?? {})) if (k.startsWith(key + ':')) taps[Number(k.slice(key.length + 1))] = v
      return (
        <ExplainBlock
          key={key}
          block={block}
          reached={bw.explained?.[key] ?? 0}
          taps={taps}
          pointed={!!pointed}
          onReach={(step) => updateBeat({ explained: { ...(bw.explained ?? {}), [key]: step } })}
          onTap={(step, choice) => updateBeat({ taps: { ...(bw.taps ?? {}), [`${key}:${step}`]: choice } })}
          onFocusStep={(step) => {
            setSpot(step.target ? { stage: stageIdx, target: step.target } : undefined)
            const c = tool.control
            if (c && step.at !== undefined && step.at !== sliderValue) {
              change({ value: Math.min(c.max, Math.max(c.min, step.at)) })
            }
          }}
          ask={ask}
        />
      )
    }
    return null
  }

  return (
    <section className="beat-view" data-beat-archetype={tool.archetype} ref={root}>
      {topic && (
        <div className="beat-meta-strip">
          <small className="beat-topic-pill">{topic}</small>
        </div>
      )}
      {helpNotice && (
        <p className="beat-help-notice" role="status">
          {helpNotice}
        </p>
      )}

      {tool.stages.length > 1 && (
        <nav className="beat-rail" aria-label="Beat stages">
          {tool.stages.map((s, i) => {
            const done = stageDone(i)
            const active = i === stageIdx
            return (
              <button
                key={s.id}
                type="button"
                aria-label={`Stage ${i + 1}: ${s.label}${done ? ' (completed)' : ''}`}
                className={'beat-rail-step' + (active ? ' active' : '') + (done ? ' done' : '')}
                aria-current={active ? 'step' : undefined}
                onClick={() => goToStage(i)}
              >
                <span className="beat-rail-num">{done ? <Check aria-hidden="true" /> : i + 1}</span>
                <span>{s.label}</span>
              </button>
            )
          })}
        </nav>
      )}

      {tool.control && stageUsesSlider(stage) && (
        <div className="beat-shared-control">
          <label className={point === 'control' ? 'teacher-point' : undefined}>
            <span>
              <MathText>{tool.control.label}</MathText> <strong>{fmt(sliderValue)}</strong>
            </span>
            <input
              type="range"
              aria-label={tool.control.label}
              min={tool.control.min}
              max={tool.control.max}
              step={tool.control.step}
              value={sliderValue}
              onChange={(e) => change({ value: e.currentTarget.valueAsNumber })}
            />
          </label>
        </div>
      )}

      <div
        className="beat-stage-body"
        ref={stageBody}
        tabIndex={-1}
        aria-label={`Stage ${stageIdx + 1}: ${stage.label}`}
      >
        {readingOrder(stage.blocks).map((idx) => renderBlock(stage.blocks[idx]!, idx))}
      </div>

      {stageFooter?.(stage, stageIdx)}

      {tool.stages.length > 1 && (
        <div className="beat-stage-nav">
          {stageIdx > 0 ? (
            <button type="button" className="outline" onClick={() => goToStage(stageIdx - 1)}>
              Back · {tool.stages[stageIdx - 1]!.label}
            </button>
          ) : (
            <span />
          )}
          {stageIdx + 1 < tool.stages.length && (
            <button
              type="button"
              className={stageDone(stageIdx) ? 'primary' : 'outline'}
              onClick={() => goToStage(stageIdx + 1)}
            >
              {tool.stages[stageIdx + 1]!.label} <ArrowRight aria-hidden="true" />
            </button>
          )}
        </div>
      )}


      {beatComplete && !temporary && (
        <footer className="beat-wrapup" role="region" aria-label="Beat summary">
          <div className="beat-wrapup-copy">
            <strong>
              {!allInteractive.length
                ? 'Ready for the next step when you are.'
                : !anyAssisted
                  ? 'Solved cleanly unaided.'
                  : anyRevealed
                    ? 'Worked through with a reveal — try a fresh example unaided before counting this independent.'
                    : 'Solved with help — try a fresh unaided check to lock it in.'}
            </strong>
          </div>
          {reviewDue && reviewDue.count > 0 && onReview && (
            <p className="beat-reviews">
              {reviewDue.count} {reviewDue.count === 1 ? 'review' : 'reviews'} due ·{' '}
              <button type="button" className="suggestion" onClick={onReview}>
                Review now
                {reviewDue.minutes > 0 && <span data-time> (~{reviewDue.minutes} min)</span>}
              </button>
            </p>
          )}
          <div className="beat-wrapup-actions">
            {firstCheckpointWithVariants ? (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  startFreshVariant(
                    firstCheckpointWithVariants.block,
                    firstCheckpointWithVariants.key,
                    firstCheckpointWithVariants.sIdx,
                  )
                }}
              >
                <RefreshCw aria-hidden="true" /> Try a fresh one unaided
              </button>
            ) : onPracticeSimilar ? (
              <button type="button" className="outline" disabled={busy} onClick={() => onPracticeSimilar(beatSummary(tool, bw))}>
                <RefreshCw aria-hidden="true" /> Try another problem
              </button>
            ) : null}
            {onNextBeat && (
              <button
                type="button"
                className={firstCheckpointWithVariants ? 'outline' : 'primary'}
                disabled={busy}
                onClick={() => onNextBeat(beatSummary(tool, bw))}
              >
                {nextBeatLabel} <ArrowRight aria-hidden="true" />
              </button>
            )}
          </div>
        </footer>
      )}
    </section>
  )
}
