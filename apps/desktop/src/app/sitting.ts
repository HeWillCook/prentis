import {
  missCauses,
  wrapperFocuses,
  wrapperPaces,
  wrapperWhens,
  maxSittingItems,
  type BlindAnswer,
  type EvidenceRecord,
  type Item,
  type ItemType,
  type MissCause,
  type MissTag,
  type SittingResult,
  type SittingRun,
  type SittingTiming,
  type Subject,
  type WrapperAnswers,
  type WrapperWhen,
} from '../contracts'
import { activeSitting, addDays, earnsRetention, effectiveEvidence, examDate, reviewLadder, sittingAllows, taskHash } from '../learning'
export {
  activeSitting,
  examDate,
  outsideSitting,
  sittingAllows,
  sittingHelpKinds,
  sittingLookupKinds,
  type SittingContext,
  type SittingHelpKind,
  type SittingPermission,
} from '../learning'
import { checkItem, itemAnswerSeen, itemTaskId, locateItem, selectFreshItems, sittingItems, subjectItems } from './items'
import { bankLookupItems } from './palette'
import { localAnswer } from './localAnswer'
import { maxEvidence, type Clock } from './memory'
import { reviewCandidates } from './review'
import { ensureWorkspace, minimizeModule } from './workspace'

// A Sitting is the strictest practice mode: one explicit run of items under exam rules.
// The state machine is pure (every clock and id comes from the caller). While it is active
// the room mounts only the sitting surface; the app-layer gate in learning/sitting.ts is the
// second line of defence for every help path. Evidence it writes is marked under exam
// conditions and counts as ordinary evidence; bank recall items keep only a sitting result.
// Abandoning keeps all work and writes no evidence.

export const sittingMinItems = 1

export type SittingResultResponse = {
  data: Subject
  sitting?: SittingRun
  reason?: string
}

export type SittingStartOptions = {
  /** The learner's explicit timing choice. Untimed and hidden by default. */
  timing?: SittingTiming
  /** How many items to take from the fresh pool. Defaults to all of them (clamped to 200). */
  size?: number
  /** Specific item ids, in the order they should run. */
  itemIds?: readonly string[]
  /** A teacher turn or chat is in flight, so a sitting cannot start until it lands. */
  busy?: boolean
}

function findItem(data: Subject, id: string): Item | undefined {
  return sittingItems(data).find((item) => item.id === id)
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key]
      if (item !== undefined) out[key] = stable(item)
    }
    return out
  }
  return value
}

/**
 * A bounded hash of everything the local checker reads for the item at the moment it is
 * served: the shown stem, key, type and choices, plus the full checker spec (tolerance,
 * form, traps/hints and any check configuration). A missing source cannot be snapshotted.
 */
function itemSnapshot(data: Subject, item: Item): string | undefined {
  const located = locateItem(data, item)
  if (!located) return undefined
  let checker: unknown
  if (located.kind === 'exam') {
    // The key is marked after the sitting, kept or fixed by the learner, so it is not part of
    // what was served: only the question the learner saw is.
    const { question } = located
    return taskHash(
      JSON.stringify(
        stable({
          item: { stem: item.stem, type: item.type, ...(item.topic ? { topic: item.topic } : {}) },
          checker: { answer: question.answer, table: question.table, source: question.source },
        }),
      ),
    )
  }
  if (located.kind === 'bank') {
    checker = {
      kind: located.entry.kind,
      status: located.entry.status,
      title: located.entry.title,
      body: located.entry.body,
      ...(located.entry.symbols ? { symbols: located.entry.symbols } : {}),
      ...(located.entry.appliesWhen ? { appliesWhen: located.entry.appliesWhen } : {}),
    }
  } else {
    const { block, variant } = located
    const fresh = variant > 0 ? block.variants?.[variant - 1] : undefined
    checker = fresh
      ? {
          prompt: fresh.prompt,
          answerExpr: fresh.answerExpr,
          form: block.form,
          traps: fresh.traps ?? block.traps,
          hints: fresh.hints,
        }
      : {
          prompt: block.prompt,
          answerExpr: block.answerExpr,
          check: block.check,
          form: block.form,
          traps: block.traps,
          hints: block.hints,
        }
  }
  return taskHash(
    JSON.stringify(
      stable({
        item: {
          stem: item.stem,
          key: item.key,
          type: item.type,
          ...(item.topic ? { topic: item.topic } : {}),
          ...(item.distractors ? { distractors: item.distractors } : {}),
        },
        checker,
      }),
    ),
  )
}

export function startSitting(
  data: Subject,
  clock: Clock,
  options: SittingStartOptions = {},
): SittingResultResponse {
  if (activeSitting(data)) return { data, reason: 'A sitting is already in progress.' }
  if (options.busy) return { data, reason: 'Wait for the teacher\'s reply first.' }
  if (!examDate(data)) {
    return { data, reason: 'Set an exam date in the class contract before starting a sitting.' }
  }
  let chosen: Item[]
  if (options.itemIds) {
    // An explicit list may name a whole practice exam, suggested keys included: those answers
    // wait to be marked after the sitting (ADR 0017).
    const byId = new Map(sittingItems(data).map((item) => [item.id, item]))
    // The cap reads the raw list, before duplicate ids are collapsed.
    if (options.itemIds.length > maxSittingItems) {
      return { data, reason: `A sitting holds at most ${maxSittingItems} items.` }
    }
    const ids = [...new Set(options.itemIds)]
    if (!ids.length) return { data, reason: 'A sitting needs at least one item.' }
    const missing = ids.find((id) => !byId.has(id))
    if (missing) return { data, reason: 'That item is no longer in the subject.' }
    chosen = ids.map((id) => byId.get(id)!)
  } else {
    const pool = selectFreshItems(data, subjectItems(data))
    if (pool.length < sittingMinItems) return { data, reason: 'A sitting needs at least one item.' }
    const requested = options.size ?? pool.length
    if (!Number.isInteger(requested) || requested < sittingMinItems) {
      return { data, reason: 'A sitting needs at least one item.' }
    }
    const size = Math.min(requested, maxSittingItems)
    if (pool.length < size) {
      return { data, reason: `Not enough items for a sitting: found ${pool.length}, need ${size}.` }
    }
    chosen = pool.slice(0, size)
  }
  if (chosen.length < sittingMinItems) return { data, reason: 'A sitting needs at least one item.' }

  const timing = options.timing ?? { mode: 'untimed' as const }
  if (
    timing.mode === 'timed' &&
    (!Number.isInteger(timing.minutes) || timing.minutes < 1 || timing.minutes > 600)
  ) {
    return { data, reason: 'A timed sitting needs a whole number of minutes from 1 to 600.' }
  }
  const served: Record<string, string> = {}
  for (const item of chosen) {
    const snapshot = itemSnapshot(data, item)
    if (!snapshot) return { data, reason: 'A sitting item could not be snapshotted.' }
    served[item.id] = snapshot
  }
  const sitting: SittingRun = {
    id: clock.id(),
    startedAt: clock.now,
    day: clock.day,
    status: 'active',
    timing,
    clockVisible: false,
    itemIds: chosen.map((item) => item.id),
    served,
  }
  let next: Subject = {
    ...data,
    sitting,
    // A new sitting starts with a clean help slate; stale pending help belongs to the last
    // ordinary attempt and must not attach to a sitting item.
    pendingHelp: undefined,
  }
  // Every open card is shelved (minimized) at the start. The room unmounts the desk while
  // the sitting is active, and the cards stay shelved after submit or abandon; desk state
  // functions remain pure so a later UI lane can open, focus or close cards if it needs to.
  for (const mod of ensureWorkspace(next).modules) {
    if (mod.open && !mod.minimized) next = minimizeModule(next, mod.id)
  }
  return { data: next, sitting: next.sitting }
}

export type SittingTime = {
  visible: boolean
  elapsedMs: number
  remainingMs?: number
  expired: boolean
}

/** Read the clock from explicit caller time; the hidden state is separate from elapsed time. */
export function sittingTime(sitting: SittingRun, now: number): SittingTime {
  const end = sitting.endedAt ?? now
  const elapsedMs = Math.max(0, end - sitting.startedAt)
  if (sitting.timing.mode === 'untimed') {
    return { visible: sitting.clockVisible, elapsedMs, expired: false }
  }
  const limit = sitting.timing.minutes * 60_000
  const remainingMs = Math.max(0, limit - elapsedMs)
  return {
    visible: sitting.clockVisible,
    elapsedMs,
    remainingMs,
    expired: elapsedMs >= limit,
  }
}

/** The learner chooses to show or hide the clock. It stays hidden by default on start. */
export function setSittingClock(data: Subject, visible: boolean): SittingResultResponse {
  const sitting = activeSitting(data)
  if (!sitting) return { data, reason: 'There is no sitting in progress.' }
  const next = { ...sitting, clockVisible: visible }
  return { data: { ...data, sitting: next }, sitting: next }
}

export function toggleSittingClock(data: Subject): SittingResultResponse {
  const sitting = activeSitting(data)
  if (!sitting) return { data, reason: 'There is no sitting in progress.' }
  return setSittingClock(data, !sitting.clockVisible)
}

export function answer(data: Subject, itemId: string, input: string, now: number): SittingResultResponse {
  const sitting = activeSitting(data)
  if (!sitting) return { data, reason: 'There is no sitting in progress.' }
  if (!sitting.itemIds.includes(itemId)) return { data, reason: 'That item is not part of this sitting.' }
  if (input.length > 8000) return { data, reason: 'That answer is too long to save.' }
  if (sittingTime(sitting, now).expired) {
    return { data, reason: 'Time is up. Submit your sitting.' }
  }
  const next: SittingRun = {
    ...sitting,
    answers: { ...(sitting.answers ?? {}), [itemId]: { input, at: now } },
  }
  return { data: { ...data, sitting: next }, sitting: next }
}

export function flag(data: Subject, itemId: string, flagged: boolean, now: number): SittingResultResponse {
  const sitting = activeSitting(data)
  if (!sitting) return { data, reason: 'There is no sitting in progress.' }
  if (!sitting.itemIds.includes(itemId)) return { data, reason: 'That item is not part of this sitting.' }
  if (sittingTime(sitting, now).expired) {
    return { data, reason: 'Time is up. Submit your sitting.' }
  }
  const current = new Set(sitting.flags ?? [])
  if (flagged) current.add(itemId)
  else current.delete(itemId)
  const next: SittingRun = {
    ...sitting,
    flags: sitting.itemIds.filter((id) => current.has(id)),
  }
  return { data: { ...data, sitting: next }, sitting: next }
}

function evidenceRecord(
  data: Subject,
  item: Item,
  at: number,
  day: string,
  clock: Clock,
  sitting: SittingRun,
  checked: { matches: boolean; keyed: boolean; slip?: EvidenceRecord['slip']; retention?: boolean },
): { record: EvidenceRecord; topicId?: string } | undefined {
  const located = locateItem(data, item)
  const task = itemTaskId(data, item)
  if (!located || !task || located.kind !== 'checkpoint') return undefined
  const seen = itemAnswerSeen(data, item)
  const result = checked.matches ? 'match' : 'mismatch'
  const ref = item.ref
  const checkpointRef = ref.kind === 'checkpoint' ? ref : undefined
  return {
    ...(located.entry.topicId ? { topicId: located.entry.topicId } : {}),
    record: {
      id: clock.id(),
      thread: checkpointRef ? checkpointRef.thread : data.active,
      at,
      day,
      ...(located.entry.topicId ? { topicId: located.entry.topicId } : {}),
      board: checkpointRef ? checkpointRef.board : 0,
      step: located.stage,
      task,
      result,
      keyed: checked.keyed,
      ...(checked.slip && result === 'mismatch' ? { slip: checked.slip } : {}),
      help: { hint: 0, walkthrough: false, visual: false, reference: false, revealed: seen },
      ...(checked.retention ? { retention: true } : {}),
      conditions: 'exam',
      sitting: sitting.id,
    },
  }
}

export function submit(
  data: Subject,
  clock: Clock,
  dayOf: (at: number) => string,
): SittingResultResponse {
  const sitting = activeSitting(data)
  if (!sitting) return { data, reason: 'There is no sitting in progress.' }
  const byId = new Map(sittingItems(data).map((item) => [item.id, item]))
  const candidates = reviewCandidates(data)
  const storedEvidence = data.evidence ?? []
  let evidence = effectiveEvidence(storedEvidence, data.keyDisputes)
  const results: Record<string, SittingResult> = {}
  const records: EvidenceRecord[] = []
  for (const itemId of sitting.itemIds) {
    const item = byId.get(itemId)
    const stored = sitting.answers?.[itemId]
    const input = stored?.input ?? ''
    const at = stored?.at ?? clock.now
    const answered = !!stored && input.trim().length > 0
    const seen = item ? itemAnswerSeen(data, item) : false
    const snapshot = sitting.served?.[itemId]
    const changed = !item || snapshot === undefined || itemSnapshot(data, item) !== snapshot
    if (changed) {
      // The served prompt or key changed after the sitting started: refuse to judge it and
      // write no evidence. The learner's answer is kept in the result for review.
      results[itemId] = {
        itemId,
        input,
        at,
        answered,
        judged: false,
        keyed: false,
        seen,
        changed: true,
      }
      continue
    }
    if (!answered) {
      results[itemId] = {
        itemId,
        input,
        at,
        answered: false,
        judged: false,
        keyed: false,
        seen,
      }
      continue
    }
    const checked = checkItem(data, item, input)
    if (!checked) {
      results[itemId] = {
        itemId,
        input,
        at,
        answered: true,
        judged: false,
        keyed: false,
        seen,
      }
      continue
    }
    results[itemId] = {
      itemId,
      input,
      at,
      answered: true,
      judged: true,
      correct: checked.matches,
      keyed: checked.keyed,
      seen,
      ...(checked.slip && !checked.matches ? { slip: checked.slip } : {}),
    }
    // Bank recall and practice-exam items keep their result in the sitting only: neither
    // records evidence (ADR 0017).
    if (item.ref.kind === 'checkpoint') {
      const day = dayOf(at)
      const ref = item.ref
      const candidate =
        ref.kind === 'checkpoint'
          ? candidates.find(
              (entry) =>
                entry.ref.kind === 'checkpoint' &&
                entry.ref.thread === ref.thread &&
                entry.ref.board === ref.board &&
                entry.ref.block === ref.block,
            )
          : undefined
      // Retention is earned exactly as on the Practice card: a clean keyed match on a fresh
      // variant, a week after the item's last success with nothing attempted in between.
      const retention =
        checked.matches &&
        checked.keyed &&
        !seen &&
        !!candidate &&
        ref.kind === 'checkpoint' &&
        earnsRetention(candidate, evidence, at, ref.variant)
      const made = evidenceRecord(data, item, at, day, clock, sitting, {
        ...checked,
        ...(retention ? { retention: true } : {}),
      })
      if (made) {
        records.push(made.record)
        // Later items in the same sitting see the records it already emitted, so a miss on
        // one variant prevents a later variant from falsely claiming retention.
        evidence = effectiveEvidence([...storedEvidence, ...records], data.keyDisputes)
      }
    }
  }
  const endedAt = Math.max(sitting.startedAt, clock.now)
  const next: SittingRun = {
    ...sitting,
    status: 'submitted',
    endedAt,
    results,
  }
  return {
    data: {
      ...data,
      sitting: next,
      ...(records.length
        ? { evidence: [...(data.evidence ?? []), ...records].slice(-maxEvidence) }
        : {}),
    },
    sitting: next,
  }
}

export function abandon(data: Subject, clock: Clock): SittingResultResponse {
  const sitting = activeSitting(data)
  if (!sitting) return { data, reason: 'There is no sitting in progress.' }
  const next: SittingRun = {
    ...sitting,
    status: 'incomplete',
    endedAt: Math.max(sitting.startedAt, clock.now),
  }
  return { data: { ...data, sitting: next }, sitting: next }
}

// ---- After the sitting: blind review, miss tags, wrapper ----

export type SkippedQuestion = {
  itemId: string
  question: number
  reason: string
}

type ServedItemCheck = { ok: true; item: Item } | { ok: false; reason: string }

/**
 * Verify the current source still matches the hash recorded when the item was served.
 * A missing source, a missing hash, or a source changed at any point leaves the item
 * unreviewable: nothing from the altered item can stand in for what the learner saw.
 */
function servedItem(data: Subject, sitting: SittingRun, itemId: string): ServedItemCheck {
  const item = findItem(data, itemId)
  if (!item) return { ok: false, reason: 'Its source is no longer in the subject.' }
  if (sitting.results?.[itemId]?.changed) {
    return { ok: false, reason: 'It changed during the sitting and was not judged.' }
  }
  const snapshot = sitting.served?.[itemId]
  if (snapshot === undefined) {
    return { ok: false, reason: 'Its served copy could not be verified.' }
  }
  if (itemSnapshot(data, item) !== snapshot) {
    return { ok: false, reason: 'Its source changed since the sitting started.' }
  }
  return { ok: true, item }
}

function skippedQuestion(sitting: SittingRun, itemId: string, reason: string): SkippedQuestion {
  const at = sitting.itemIds.indexOf(itemId)
  return { itemId, question: at >= 0 ? at + 1 : 0, reason }
}

function withSkipped<T extends unknown[]>(
  items: T,
  skipped: SkippedQuestion[],
): T & { skipped: SkippedQuestion[] } {
  Object.defineProperty(items, 'skipped', { value: skipped, enumerable: false })
  return items as T & { skipped: SkippedQuestion[] }
}

export type BlindReviewItem = {
  id: string
  stem: string
  type: ItemType
  ref: Item['ref']
  flagged: true
}

export type BlindReviewQueue = BlindReviewItem[] & { skipped: SkippedQuestion[] }

function submittedSitting(data: Subject): SittingRun | undefined {
  return data.sitting?.status === 'submitted' ? data.sitting : undefined
}

/**
 * Flagged items in sitting order, projected without the key or distractor reasons so the
 * learner re-answers blind. Nothing is shown for an item they did not flag, or whose source
 * changed or disappeared; skipped holds a concise explanation for each one.
 */
export function blindReviewItems(data: Subject): BlindReviewQueue {
  const sitting = submittedSitting(data)
  if (!sitting) return withSkipped([], [])
  const flagged = new Set(sitting.flags ?? [])
  const out: BlindReviewItem[] = []
  const skipped: SkippedQuestion[] = []
  for (const id of sitting.itemIds) {
    if (!flagged.has(id)) continue
    const checked = servedItem(data, sitting, id)
    if (!checked.ok) {
      skipped.push(skippedQuestion(sitting, id, checked.reason))
      continue
    }
    const item = checked.item
    out.push({ id: item.id, stem: item.stem, type: item.type, ref: item.ref, flagged: true })
  }
  return withSkipped(out, skipped)
}

export function answerBlindReview(
  data: Subject,
  itemId: string,
  input: string,
  clock: Clock,
): SittingResultResponse {
  const sitting = submittedSitting(data)
  if (!sitting) return { data, reason: 'Submit the sitting before blind review.' }
  if (!(sitting.flags ?? []).includes(itemId)) {
    return { data, reason: 'Only flagged items are re-answered in blind review.' }
  }
  const checked = servedItem(data, sitting, itemId)
  if (!checked.ok) return { data, reason: checked.reason }
  if (input.length > 8000) return { data, reason: 'That answer is too long to save.' }
  const blind: Record<string, BlindAnswer> = {
    ...(sitting.blind ?? {}),
    [itemId]: { input, at: clock.now },
  }
  const next: SittingRun = { ...sitting, blind }
  return { data: { ...data, sitting: next }, sitting: next }
}

export type BlindComparison = {
  itemId: string
  first: string
  second: string
  key: string
  firstCorrect?: boolean
  secondCorrect?: boolean
  changed: boolean
  improved: boolean
}

export type BlindComparisonList = BlindComparison[] & { skipped: SkippedQuestion[] }

/** Release the key for the compare stage: both answers, the key, and what changed. */
export function compareBlindReview(data: Subject): BlindComparisonList {
  const sitting = submittedSitting(data)
  if (!sitting) return withSkipped([], [])
  const flagged = new Set(sitting.flags ?? [])
  const out: BlindComparison[] = []
  const skipped: SkippedQuestion[] = []
  for (const id of sitting.itemIds) {
    if (!flagged.has(id)) continue
    const checked = servedItem(data, sitting, id)
    if (!checked.ok) {
      skipped.push(skippedQuestion(sitting, id, checked.reason))
      continue
    }
    const item = checked.item
    const second = sitting.blind?.[id]?.input
    if (second === undefined) continue
    const result = sitting.results?.[id]
    const first = result?.input ?? sitting.answers?.[id]?.input ?? ''
    const firstCorrect = result?.judged ? result.correct : undefined
    const secondChecked = checkItem(data, item, second)
    const secondCorrect = secondChecked?.matches
    const changed = first.trim() !== second.trim()
    const improved = firstCorrect === false && secondCorrect === true
    out.push({
      itemId: id,
      first,
      second,
      key: item.key,
      ...(firstCorrect !== undefined ? { firstCorrect } : {}),
      ...(secondCorrect !== undefined ? { secondCorrect } : {}),
      changed,
      improved,
    })
  }
  return withSkipped(out, skipped)
}

export type TagMissResult = {
  data: Subject
  sitting?: SittingRun
  tag?: MissTag
  reason?: string
}

export function tagMiss(
  data: Subject,
  itemId: string,
  cause: MissCause,
  clock: Clock,
): TagMissResult {
  const sitting = submittedSitting(data)
  if (!sitting) return { data, reason: 'Submit the sitting before tagging misses.' }
  const causes: readonly string[] = missCauses
  if (!causes.includes(cause)) return { data, reason: 'Choose a miss cause from the list.' }
  const result = sitting.results?.[itemId]
  if (!result || !result.judged || result.correct !== false) {
    return { data, reason: 'Only a judged miss can be tagged.' }
  }
  const checked = servedItem(data, sitting, itemId)
  if (!checked.ok) return { data, reason: checked.reason }
  const item = checked.item
  const tag: MissTag = {
    itemId,
    type: item.type,
    cause,
    at: clock.now,
    day: clock.day,
  }
  const misses = [...(sitting.misses ?? []).filter((entry) => entry.itemId !== itemId), tag]
  const next: SittingRun = { ...sitting, misses }
  return { data: { ...data, sitting: next }, sitting: next, tag }
}

export type WrapperQuestion = {
  id: 'pace' | 'focus' | 'when'
  prompt: string
  options: readonly { value: string; label: string }[]
}

// The three questions after a sitting: what the clock felt like, what drove the misses,
// and when the ideas should return. Their answers only adjust the plan through the same
// review ladder and no evidence or path level is touched.
export const wrapperQuestions: readonly WrapperQuestion[] = [
  {
    id: 'pace',
    prompt: 'How did the timing go?',
    options: [
      { value: 'ran-out', label: 'I ran out of time' },
      { value: 'rushed', label: 'I felt rushed' },
      { value: 'steady', label: 'About right' },
      { value: 'early', label: 'I finished early' },
    ],
  },
  {
    id: 'focus',
    prompt: 'What was the main source of your misses?',
    options: [
      { value: 'misread', label: 'Misread the question' },
      { value: 'method-choice', label: 'Picked the wrong method' },
      { value: 'slip', label: 'A slip' },
      { value: 'timing', label: 'Timing' },
      { value: 'content-gap', label: 'A content gap' },
      { value: 'none', label: 'No misses' },
    ],
  },
  {
    id: 'when',
    prompt: 'When should these ideas come back?',
    options: [
      { value: 'tomorrow', label: 'Tomorrow' },
      { value: 'in-three-days', label: 'In three days' },
    ],
  },
]

export type WrapperPlan = {
  nextReview: string
  focus?: MissCause
  timedPractice: boolean
}

function wrapperPlanFrom(answers: WrapperAnswers, day: string): WrapperPlan {
  const ladder: Record<WrapperWhen, number> = {
    tomorrow: reviewLadder[0]!,
    'in-three-days': reviewLadder[1]!,
  }
  const nextReview = addDays(day, ladder[answers.when])
  return {
    nextReview,
    ...(answers.focus === 'none' ? {} : { focus: answers.focus }),
    timedPractice: answers.pace === 'ran-out' || answers.pace === 'rushed',
  }
}

export function wrapperPlan(answers: WrapperAnswers, day: string): WrapperPlan {
  return wrapperPlanFrom(answers, day)
}

export type WrapperResult = {
  data: Subject
  sitting?: SittingRun
  plan?: WrapperPlan
  reason?: string
}

export function applyWrapper(
  data: Subject,
  answers: WrapperAnswers,
  clock: Clock,
): WrapperResult {
  const sitting = submittedSitting(data)
  if (!sitting) return { data, reason: 'Submit the sitting before the wrapper.' }
  const paces: readonly string[] = wrapperPaces
  const focuses: readonly string[] = wrapperFocuses
  const whens: readonly string[] = wrapperWhens
  if (
    !answers ||
    !paces.includes(answers.pace) ||
    !focuses.includes(answers.focus) ||
    !whens.includes(answers.when)
  ) {
    return { data, reason: 'Answer all three wrapper questions.' }
  }
  const plan = wrapperPlanFrom(answers, clock.day)
  const next: SittingRun = { ...sitting, wrapper: answers }
  return { data: { ...data, sitting: next }, sitting: next, plan }
}

// Typed hook for the batched teacher miss review (TP30). The prompt budget does not allow
// this turn yet, so this builds only local data and sends nothing; a later lane can hand
// it to the teacher when the prompt has room.
export type SittingMissReview = {
  sitting: string
  misses: {
    itemId: string
    stem: string
    input: string
    key: string
    type: ItemType
    cause?: MissCause
  }[]
  skipped?: SkippedQuestion[]
}

/** Subject-bound local answer helper (gated by an active sitting). */
export function localAnswerFor(data: Subject, question: string) {
  return localAnswer(question, data.bank ?? [], data)
}

/** Subject-bound ⌘K//f bank lookup helper (gated by an active sitting). */
export function subjectBankLookupItems(data: Subject, query: string) {
  return bankLookupItems(data.bank ?? [], query, data)
}

export function sittingMissReview(data: Subject): SittingMissReview | undefined {
  const sitting = submittedSitting(data)
  if (!sitting) return undefined
  const causes = new Map((sitting.misses ?? []).map((tag) => [tag.itemId, tag.cause]))
  const misses: SittingMissReview['misses'] = []
  const skipped: SkippedQuestion[] = []
  for (const id of sitting.itemIds) {
    const result = sitting.results?.[id]
    if (!result || !result.judged || result.correct !== false) continue
    const checked = servedItem(data, sitting, id)
    if (!checked.ok) {
      skipped.push(skippedQuestion(sitting, id, checked.reason))
      continue
    }
    const item = checked.item
    const cause = causes.get(id)
    misses.push({
      itemId: id,
      stem: item.stem,
      input: result.input,
      key: item.key,
      type: item.type,
      ...(cause ? { cause } : {}),
    })
  }
  return { sitting: sitting.id, misses, ...(skipped.length ? { skipped } : {}) }
}
