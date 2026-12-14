import type {
  Beat,
  CheckpointBlock,
  DrillOutcome,
  EvidenceRecord,
  Subject,
  WorkspaceModule,
} from '../contracts'
import {
  earnsRetention,
  effectiveEvidence,
  helpKinds,
  planReview,
  reviewCeiling,
  reviewItemSeconds,
  type ReviewCandidate,
  type ReviewItem,
} from '../learning'
import { recordDrillOutcome } from './bank'
import { drillableEntries } from './bankDrill'
import { beatBlockKey, beatTaskKey } from './beat'
import type { SavedChange } from './change'
import { evidenceTaskId, recordBeatEvidence, type Clock } from './memory'

// The review queue: which items are due, where each one lives, and the two things a card
// does with it — put it off with Later, or record the attempt. Everything here is local.
// The scheduling rules live in learning/review.ts; this module turns a subject into
// candidates and writes what a served item's attempt means.

export type { ReviewCandidate, ReviewItem, ReviewPlan } from '../learning'

// A day's queue. The estimate is deliberately rough — about 40 seconds an item — and is
// shown as an estimate, never as a measurement of this learner.
export type DueReview = {
  items: ReviewItem[]
  dueCount: number
  estimateMinutes: number
  ceiling: number
}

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
  for (const entry of drillableEntries(data.bank ?? [])) {
    candidates.push({
      id: `bank:${entry.id}`,
      ref: { kind: 'bank', entry: entry.id },
      title: entry.title,
      ...(entry.topic ? { topic: entry.topic } : {}),
      tasks: [],
      used: 0,
      variants: 0,
      ...(entry.drill ? { drill: { at: entry.drill.at, outcome: entry.drill.outcome } } : {}),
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
  return {
    id: `checkpoint:${thread}:${board}:${key}`,
    ref: { kind: 'checkpoint', thread, board, block: key, ...(module ? { module } : {}) },
    title: block.prompt,
    ...(entry.topicId ? { topic: entry.topicId } : {}),
    tasks: promptsOf(block).map((prompt) => evidenceTaskId(beatTaskKey(tool, stage, blockIdx, prompt))),
    used: entry.work.beat?.variantIndex?.[key] ?? 0,
    variants: block.variants?.length ?? 0,
  }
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
// served; the rest are re-spread over the next days, oldest first, so a backlog drains
// rather than arriving at once.
export function dueReview(data: Subject, now: number, day: string, ceiling = reviewCeiling): DueReview {
  const plan = planReview(
    reviewCandidates(data),
    effectiveEvidence(data.evidence ?? [], data.keyDisputes),
    data.review,
    day,
    now,
    ceiling,
  )
  return {
    items: plan.items,
    dueCount: plan.items.length,
    estimateMinutes: Math.ceil((plan.items.length * reviewItemSeconds) / 60),
    ceiling: plan.ceiling,
  }
}

// Later puts one item off until the day it names. It is not a judgment: no evidence is
// written and the ladder does not move, so the item comes back where it left off.
export function deferReview(
  data: Subject,
  itemId: string,
  untilDay: string,
  clock: Clock,
): { data: Subject; saved?: SavedChange; reason?: string } {
  const item = itemId.trim()
  if (!item) return { data, reason: 'There is nothing to put off.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(untilDay) || untilDay < clock.day) {
    return { data, reason: 'Later needs a day from today onwards.' }
  }
  const deferred = [
    ...(data.review?.deferred ?? []).filter((entry) => entry.item !== item),
    { item, until: untilDay },
  ].slice(-maxDeferrals)
  return {
    data: { ...data, review: { deferred } },
    // No Undo: putting an item off is the whole change, and its History chip records it.
    saved: { kind: 'review', label: 'Review set aside until ' + untilDay },
  }
}

export type ReviewAttempt =
  | {
      kind: 'checkpoint'
      result: EvidenceRecord['result']
      keyed: boolean
      help: EvidenceRecord['help']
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
): { data: Subject; saved?: SavedChange; reason?: string } {
  if (item.ref.kind === 'bank') {
    if (attempt.kind !== 'bank') {
      return { data, reason: 'That review item is a bank entry, so it needs a drill outcome.' }
    }
    const result = recordDrillOutcome(data, item.ref.entry, attempt.outcome, clock)
    return {
      data: result.data,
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
  const prompt = item.variant ? (block.variants?.[item.variant - 1]?.prompt ?? block.prompt) : block.prompt
  const taskKey = beatTaskKey(tool, stage, blockIdx, prompt)
  const task = evidenceTaskId(taskKey)
  const evidence = effectiveEvidence(data.evidence ?? [], data.keyDisputes)
  const seen = evidence.some(
    (record) => record.task === task && (record.result === 'revealed' || record.help.revealed),
  )
  const candidate = checkpointCandidate(tool, entry, item.ref.thread, item.ref.board, stage, blockIdx, block)
  // Retention needs a fresh variant — the original prompt the learner saw is not one — a
  // clean key match, an answer they have not seen, and a week since the item's last success.
  const retention =
    !!item.variant &&
    attempt.result === 'match' &&
    attempt.keyed &&
    helpKinds(attempt.help) === 0 &&
    !attempt.help.revealed &&
    !seen &&
    earnsRetention(candidate, evidence, clock.now)
  return {
    data: recordBeatEvidence(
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
        ...(retention ? { retention: true } : {}),
      },
      clock,
    ),
  }
}

// `recordBeatEvidence` lives in memory.ts; this module only passes it a retention flag,
// so the dependency runs one way and memory never imports review.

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
