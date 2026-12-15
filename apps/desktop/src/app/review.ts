import type {
  Beat,
  CheckpointBlock,
  DrillOutcome,
  EvidenceRecord,
  SlipClass,
  Subject,
  WorkspaceModule,
} from '../contracts'
import {
  addDays,
  earnsRetention,
  effectiveEvidence,
  helpKinds,
  nextDue,
  parkReturned,
  planReview,
  reviewCeiling,
  sittingAllows,
  reviewItemSeconds,
  reviewLadder,
  taskHash,
  type ReviewCandidate,
  type ReviewItem,
} from '../learning'
import { recordDrillOutcome } from './bank'
import { beatBlockKey, beatTaskKey } from './beat'
import { daysBetween } from './brief'
import type { SavedChange } from './change'
import { evidenceTaskId, recordBeatEvidence, type Clock } from './memory'

// The review queue: which items are due, where each one lives, and the two things a card
// does with it — put it off with Later, or record the attempt. Everything here is local.
// The scheduling rules live in learning/review.ts; this module turns a subject into
// candidates and writes what a served item's attempt means.

export type { ReviewCandidate, ReviewItem, ReviewPlan } from '../learning'

// A day's queue. The estimate is deliberately rough — about 40 seconds an item — and is
// shown as an estimate, never as a measurement of this learner. `dueToday` is what the
// ceiling serves now; `backlog` is everything due, including the overdue items held back.
export type DueReview = {
  items: ReviewItem[]
  dueToday: number
  backlog: number
  estimateMinutes: number
  ceiling: number
  // The first day after the day asked about that anything practised comes back.
  next?: string
}

// Day arithmetic is the learner's own calendar day, the same portable ladder the queue uses.
// The Practice card names tomorrow with it instead of a clock.
export { addDays }

export const maxDeferrals = 200

type Entry = Subject['threads'][number]['entries'][number]

// Every checkpoint the learner could return to, with the task ids its variants would
// record, plus each confirmed bank entry the drill can serve.
export function reviewCandidates(data: Subject): ReviewCandidate[] {
  const candidates: ReviewCandidate[] = []
  const modules = data.workspace?.modules ?? []
  for (const thread of data.threads) {
    thread.entries.forEach((entry, board) => {
      if (entry.tool?.kind !== 'beat') return
      const tool = entry.tool
      const module = moduleFor(modules, thread.id, data.active, board, tool)
      tool.stages.forEach((stage, stageIdx) => {
        stage.blocks.forEach((block, blockIdx) => {
          if (block.kind !== 'checkpoint') return
          candidates.push(
            checkpointCandidate(tool, entry, thread.id, board, stageIdx, blockIdx, block, module),
          )
        })
      })
    })
  }
  // Same rule as bankDrill.drillableEntries, kept inline so this eager module does not pull
  // the lazy drill and checker chunk into first paint.
  for (const entry of (data.bank ?? []).filter((candidate) => candidate.status === 'confirmed' && candidate.kind !== 'table')) {
    candidates.push({
      id: `bank:${entry.id}`,
      ref: { kind: 'bank', entry: entry.id },
      title: entry.title,
      ...(entry.topic ? { topic: entry.topic } : {}),
      prompts: [entry.title],
      tasks: [],
      variants: 0,
      // The day the entry was confirmed decides when a never-drilled entry first comes back.
      confirmedAt: entry.updatedAt,
      ...(entry.drill ? { drill: entry.drill } : {}),
    })
  }
  return candidates
}

function checkpointCandidate(
  tool: Beat,
  entry: Entry,
  thread: string,
  board: number,
  stage: number,
  blockIdx: number,
  block: CheckpointBlock,
  module?: string,
): ReviewCandidate {
  const key = beatBlockKey(stage, blockIdx)
  const prompts = promptsOf(block)
  return {
    id: `checkpoint:${thread}:${board}:${checkpointIdentity(tool, stage, blockIdx, block)}`,
    ref: { kind: 'checkpoint', thread, board, block: key, ...(module ? { module } : {}) },
    title: block.prompt,
    ...(entry.topicId ? { topic: entry.topicId } : {}),
    prompts,
    tasks: prompts.map((prompt) => evidenceTaskId(beatTaskKey(tool, stage, blockIdx, prompt))),
    variants: block.variants?.length ?? 0,
    stage,
  }
}

// An item's own identity, which must not move when the board is edited: inserting a block
// shifts every later block's position, so a position key would hand a deferral, or the
// session's "items added to review" count, to a different question. The block's own id,
// scoped to its stage's id, is what the teacher keeps across an edit; it is hashed so the
// id stays inside the deferral's length bound. A board without block ids keeps the position.
function checkpointIdentity(tool: Beat, stage: number, blockIdx: number, block: CheckpointBlock) {
  if (!block.id) return beatBlockKey(stage, blockIdx)
  const stageId = tool.stages[stage]?.id ?? String(stage)
  return taskHash(stageId + '\n' + block.id)
}

// The block's own prompt first, then each fresh variant in order: exactly the prompts the
// Beat records evidence under.
function promptsOf(block: CheckpointBlock): string[] {
  return [block.prompt, ...(block.variants ?? []).map((variant) => variant.prompt)]
}

// The workspace tile holding the same Beat, so a card can open the item where it lives.
// Only the active thread has a workspace, and only a tile mirroring this board counts.
function moduleFor(
  modules: readonly WorkspaceModule[],
  thread: string,
  active: string,
  board: number,
  tool: Beat,
): string | undefined {
  if (thread !== active) return undefined
  return modules.find(
    (mod) =>
      mod.kind === 'activity' &&
      mod.tool.kind === 'beat' &&
      mod.tool.title === tool.title &&
      mod.entryIndex === board,
  )?.id
}

// What is due today. Effective evidence only: a disputed key freezes its item out of the
// queue exactly as it freezes the item out of the path. The ceiling decides how many are
// served; the rest stay counted in the backlog, oldest first, instead of disappearing.
// `dayOf` is the learner's own calendar day for a stored time, matching `day`.
export function dueReview(
  data: Subject,
  now: number,
  day: string,
  dayOf: (at: number) => string,
  ceiling = reviewCeiling,
): DueReview {
  const candidates = reviewCandidates(data).filter((candidate) => !pausedStep(candidate, data, day))
  const plan = planReview(
    candidates,
    effectiveEvidence(data.evidence ?? [], data.keyDisputes),
    data.review,
    day,
    now,
    dayOf,
    ceiling,
    // Usage reads every stored attempt: a disputed prompt is still one the learner saw,
    // even though it no longer counts toward the schedule.
    data.evidence ?? [],
  )
  return {
    items: plan.items,
    dueToday: plan.items.length,
    backlog: plan.backlog,
    estimateMinutes: Math.ceil((plan.items.length * reviewItemSeconds) / 60),
    ceiling: plan.ceiling,
    ...(plan.next ? { next: plan.next } : {}),
  }
}

// The next day the queue has something due: today while items wait, otherwise the soonest
// scheduled day after it. A parked step is left out, exactly as it is left out of today's
// queue. Only the session summary asks; nothing is served from here.
export function nextReviewDay(
  data: Subject,
  now: number,
  day: string,
  dayOf: (at: number) => string,
): string | undefined {
  const candidates = reviewCandidates(data).filter((candidate) => !pausedStep(candidate, data, day))
  return nextDue(
    candidates,
    effectiveEvidence(data.evidence ?? [], data.keyDisputes),
    data.review,
    day,
    now,
    dayOf,
  )
}

// A parked step is a pause, not a failure: its items leave the queue until the return day
// without moving a rung. A park names the board and the stage it paused.
function pausedStep(candidate: ReviewCandidate, data: Subject, today: string) {
  if (candidate.ref.kind !== 'checkpoint') return false
  const { thread, board } = candidate.ref
  return (data.parked ?? []).some(
    (park) =>
      park.thread === thread &&
      park.board === board &&
      (candidate.stage === undefined || park.step === candidate.stage) &&
      (!park.topicId || !candidate.topic || park.topicId === candidate.topic) &&
      !parkReturned(park.returnBy, today),
  )
}

// Later puts one item off until the day it names. It is not a judgment: no evidence is
// written and the ladder does not move, so the item comes back where it left off. Only an
// item still in the queue can be put off, and older deferrals are pruned before the cap.
export function deferReview(
  data: Subject,
  itemId: string,
  untilDay: string,
  clock: Clock,
): { data: Subject; saved?: SavedChange; reason?: string } {
  const permission = sittingAllows(data, 'review')
  if (!permission.allowed) return { data, reason: permission.refusal }
  const item = itemId.trim()
  if (!item) return { data, reason: 'There is nothing to put off.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(untilDay) || daysBetween(clock.day, untilDay) < 0) {
    return { data, reason: 'Later needs a day from today onwards.' }
  }
  const candidates = new Set(reviewCandidates(data).map((candidate) => candidate.id))
  if (!candidates.has(item)) return { data, reason: 'That item is no longer in the review queue.' }
  // Drop a deferral whose item has gone, or whose day has already passed, before the cap.
  const deferred = [
    ...(data.review?.deferred ?? []).filter(
      (entry) => entry.item !== item && candidates.has(entry.item) && daysBetween(clock.day, entry.until) >= 0,
    ),
    { item, until: untilDay },
  ].slice(-maxDeferrals)
  return {
    data: { ...data, review: { deferred } },
    // No Undo: putting an item off is the whole change, and its History chip records it.
    saved: { kind: 'review', label: 'Review set aside until ' + untilDay },
  }
}

// The learner's own "I had it" in the Practice card. A self-mark is not a local check, so it
// writes no evidence: holding the item for the rung's own interval keeps its ladder and its
// level exactly where they were, instead of writing a `continue` that reads as teacher review.
export function holdReview(
  data: Subject,
  item: ReviewItem,
  clock: Clock,
): { data: Subject; saved?: SavedChange; reason?: string } {
  const step = Math.min(reviewLadder.length - 1, Math.max(0, item.step))
  const until = addDays(clock.day, reviewLadder[step]!)
  const result = deferReview(data, item.id, until, clock)
  if (!result.saved) return result
  // The same stored deferral as Later, said for what the learner actually did.
  return { ...result, saved: { ...result.saved, label: 'Review held until ' + until } }
}

export type ReviewAttempt =
  | {
      kind: 'checkpoint'
      result: EvidenceRecord['result']
      keyed: boolean
      help: EvidenceRecord['help']
      /** The named mistake the local checker was confident about. */
      slip?: SlipClass
    }
  | { kind: 'bank'; outcome: DrillOutcome }

// What happened on a served item. A checkpoint attempt goes through the same evidence path
// as the Beat itself: ordinary evidence, and the retention claim only when it is earned. A
// bank entry records only its drill outcome, as a drill always does.
export function recordReviewResult(
  data: Subject,
  item: ReviewItem,
  attempt: ReviewAttempt,
  clock: Clock,
): { data: Subject; saved?: SavedChange; reason?: string; retention?: boolean } {
  const permission = sittingAllows(data, 'review')
  if (!permission.allowed) return { data, reason: permission.refusal }
  if (item.ref.kind === 'bank') {
    if (attempt.kind !== 'bank') {
      return { data, reason: 'That review item is a bank entry, so it needs a drill outcome.' }
    }
    const result = recordDrillOutcome(data, item.ref.entry, attempt.outcome, clock)
    return {
      data: result.data,
      retention: false,
      ...(result.saved ? { saved: result.saved } : {}),
      ...(result.reason ? { reason: result.reason } : {}),
    }
  }
  if (attempt.kind !== 'checkpoint') {
    return { data, reason: 'That review item is a checkpoint, so it needs an attempt.' }
  }
  const found = locate(data, item)
  if (!found) return { data, reason: 'That review item is no longer on the board.' }
  const { tool, entry, at, block, stage, blockIdx } = found
  // The served prompt: the fresh variant's when there is one, the block's own otherwise.
  // A variant that has gone since the card was planned is refused, never replaced by the
  // original prompt the learner already saw.
  let prompt = block.prompt
  if (item.variant !== undefined) {
    const variant = block.variants?.[item.variant - 1]
    if (!variant) {
      return { data, reason: 'That item’s fresh variant is no longer there, so nothing was recorded.' }
    }
    prompt = variant.prompt
  }
  // A card planned against an older board is refused rather than recorded under a different
  // prompt: the learner would answer the old question and the app would credit a new one.
  if (prompt !== item.title) {
    return { data, reason: 'That item’s prompt has changed on the board, so nothing was recorded.' }
  }
  const taskKey = beatTaskKey(tool, stage, blockIdx, prompt)
  const task = evidenceTaskId(taskKey)
  const evidence = effectiveEvidence(data.evidence ?? [], data.keyDisputes)
  // A prompt already tried is spent even if a dispute froze that record: the learner saw it.
  const already = (data.evidence ?? []).some(
    (record) => record.task === task && record.result !== 'parked',
  )
  if (item.variant !== undefined && already) {
    return { data, reason: 'That fresh variant has already been answered, so this item needs a new one.' }
  }
  const seen = evidence.some(
    (record) => record.task === task && (record.result === 'revealed' || record.help.revealed),
  )
  const candidate = checkpointCandidate(tool, entry, item.ref.thread, item.ref.board, stage, blockIdx, block)
  // Retention needs a fresh variant — the original prompt the learner saw is not one — a
  // clean key match, an answer they have not seen, and a week since the item's last success.
  // recordBeatEvidence merges pending help and withholds the flag if the final record is
  // helped, so a record can never carry retention and any help at once.
  const retention =
    attempt.result === 'match' &&
    attempt.keyed &&
    helpKinds(attempt.help) === 0 &&
    !attempt.help.revealed &&
    !seen &&
    earnsRetention(candidate, evidence, clock.now, item.variant)
  // The flag as written, after pending help was merged in: the card's quiet note reads this
  // rather than guessing from the previous record.
  const next = recordBeatEvidence(
    data,
    at,
    {
      taskKey,
      result: attempt.result,
      keyed: attempt.keyed,
      help: attempt.help,
      // A review never completes the Beat or moves the path on its own.
      beatComplete: false,
      ...(entry.topicId ? { topicId: entry.topicId } : {}),
      block: item.ref.block,
      ...(attempt.slip ? { slip: attempt.slip } : {}),
      ...(retention ? { retention: true } : {}),
    },
    clock,
  )
  return { data: next, retention: !!next.evidence?.at(-1)?.retention }
}

// `recordBeatEvidence` lives in memory.ts; this module only passes it a retention flag,
// so the dependency runs one way and memory never imports review.

// The checkpoint a served item asks about, and the variant to check it against. A card uses
// the same local checker as the Beat through this, so review never grows a second one.
export function reviewCheckpoint(
  data: Subject,
  item: ReviewItem,
): { block: CheckpointBlock; variant: number; keyed: boolean } | undefined {
  if (!sittingAllows(data, 'review').allowed) return undefined
  const found = locate(data, item)
  if (!found) return undefined
  const variant = item.variant ?? 0
  const fresh = variant > 0 ? found.block.variants?.[variant - 1] : undefined
  return {
    block: found.block,
    variant,
    // The same rule as the Beat's own answer field: a fresh variant's key, the block's key,
    // or a key list. An open response has none, and the checker abstains on it.
    keyed: !!(fresh?.answerExpr || found.block.answerExpr || found.block.check),
  }
}

type Located = {
  tool: Beat
  entry: Entry
  at: { thread: string; board: number; step: number }
  block: CheckpointBlock
  stage: number
  blockIdx: number
}

// The block a review item points at, on the board it named.
function locate(data: Subject, item: ReviewItem): Located | undefined {
  if (item.ref.kind !== 'checkpoint') return undefined
  const { thread, board, block } = item.ref
  const entry = data.threads.find((t) => t.id === thread)?.entries[board]
  if (entry?.tool?.kind !== 'beat') return undefined
  const [stageText, blockText] = block.split(':')
  const stage = Number(stageText)
  const blockIdx = Number(blockText)
  const found = entry.tool.stages[stage]?.blocks[blockIdx]
  if (found?.kind !== 'checkpoint') return undefined
  return { tool: entry.tool, entry, at: { thread, board, step: stage }, block: found, stage, blockIdx }
}
