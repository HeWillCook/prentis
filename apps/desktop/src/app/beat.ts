import { analyzePhaseLine } from '../teaching-tools'
import type { FocusChecks } from '../agent'
import { sittingAllows, type SittingContext } from '../learning'
import { beat as beatSchema, type Beat, type BeatBlock, type BeatWork, type CheckpointBlock, type EvidenceRecord, type ReferenceSheet, type Walkthrough } from '../contracts'

// Compact, collision-free key guaranteed <= 16 chars (well within beatWork's 64-char schema cap).
export function beatBlockKey(stageIdx: number, blockIdx: number): string {
  return `${stageIdx}:${blockIdx}`
}

export function isInteractiveBeatBlock(block: BeatBlock): boolean {
  return (
    block.kind === 'classify' ||
    block.kind === 'spot-error' ||
    block.kind === 'predict' ||
    block.kind === 'checkpoint'
  )
}

export function interactiveBeatEntries(tool: Beat) {
  return tool.stages.flatMap((stage, sIdx) =>
    stage.blocks
      .map((block, bIdx) => ({ stage, sIdx, bIdx, block, key: beatBlockKey(sIdx, bIdx) }))
      .filter(({ block }) => isInteractiveBeatBlock(block)),
  )
}

// Moving to a stage remembers the furthest one opened.
export function reachBeatStage(bw: BeatWork, stage: number): BeatWork {
  return { ...bw, stage, reached: Math.max(bw.reached ?? 0, bw.stage, stage) }
}

// The BeatWork fields that count as real learner work. isBeatMidway and the Beat card's
// timestamp share this one list, so passive reading never makes a stale Beat look fresh.
export const beatWorkFields = [
  'stage',
  'reached',
  'completed',
  'inputs',
  'hints',
  'misses',
  'classifications',
  'predictions',
  'spotted',
  'milestoneRevealed',
  'variantIndex',
] as const
export type BeatWorkField = (typeof beatWorkFields)[number]

export function beatWorkHasRealWork(bw: BeatWork): boolean {
  return beatWorkFields.some((field) => {
    switch (field) {
      case 'stage':
        return bw.stage > 0
      case 'reached':
        return (bw.reached ?? 0) > 0
      case 'completed':
        return Object.keys(bw.completed ?? {}).length > 0
      case 'inputs':
        return Object.values(bw.inputs ?? {}).some((value) => value.trim().length > 0)
      case 'hints':
        return Object.values(bw.hints ?? {}).some((count) => count > 0)
      case 'misses':
        return Object.values(bw.misses ?? {}).some((miss) => miss.count > 0)
      case 'classifications':
        return Object.keys(bw.classifications ?? {}).length > 0
      case 'predictions':
        return Object.keys(bw.predictions ?? {}).length > 0
      case 'spotted':
        return Object.keys(bw.spotted ?? {}).length > 0
      case 'milestoneRevealed':
        return Object.keys(bw.milestoneRevealed ?? {}).length > 0
      case 'variantIndex':
        return Object.values(bw.variantIndex ?? {}).some((index) => index > 0)
    }
  })
}

export function beatWorkPatchAdvances(patch: Partial<BeatWork>): boolean {
  return beatWorkFields.some((field) => patch[field] !== undefined)
}

// Every learner change to a Beat's work records when it changed, so Today can lead with the
// Beat the learner was in most recently. The input is left untouched.
export function touchBeatWork(bw: BeatWork, now: number): BeatWork {
  return { ...bw, touchedAt: now }
}

// A stage with questions is done when they are answered. A read-through stage is done once the
// learner has moved past it, and stays done if they come back to it.
export function beatStageDone(tool: Beat, bw: BeatWork, stageIdx: number): boolean {
  const interactive = interactiveBeatEntries(tool).filter((e) => e.sIdx === stageIdx)
  if (!interactive.length) return stageIdx < Math.max(bw.reached ?? 0, bw.stage)
  const completed = bw.completed ?? {}
  return interactive.every(({ key }) => !!completed[key])
}

export function isBeatComplete(tool: Beat, bw: BeatWork): boolean {
  const interactive = interactiveBeatEntries(tool)
  const furthest = Math.max(bw.reached ?? 0, bw.stage)
  if (!interactive.length) return Math.min(furthest, tool.stages.length - 1) === tool.stages.length - 1
  const completed = bw.completed ?? {}
  return interactive.every(({ key }) => !!completed[key])
}

/**
 * The checkpoint the learner is working on right now: the current stage's first checkpoint that
 * has not been checked. A checkpoint left unchecked in an earlier stage is not this attempt's, and
 * a checked one is closed, so help read here can only ever attach to the attempt it helped.
 * A practice copy is not an attempt at all, so it has no open checkpoint. A Beat with no work saved
 * yet counts as its first stage.
 */
export function nextCheckpointBlock(
  tool: Beat,
  bw?: BeatWork,
  opts?: { practice?: boolean },
): string | undefined {
  if (opts?.practice) return undefined
  const stageIdx = Math.min(Math.max(0, bw?.stage ?? 0), tool.stages.length - 1)
  const stage = tool.stages[stageIdx]
  if (!stage) return undefined
  const completed = bw?.completed ?? {}
  for (let bIdx = 0; bIdx < stage.blocks.length; bIdx++) {
    if (stage.blocks[bIdx]!.kind !== 'checkpoint') continue
    const key = beatBlockKey(stageIdx, bIdx)
    if (!completed[key]) return key
  }
  return undefined
}

// Compute explicit per-block help snapshot from persisted BeatWork so hints/walkthroughs/reveals
// on one block can never be consumed by, or leak into, another block.
export function beatBlockHelp(
  bw: BeatWork,
  key: string,
  opts?: {
    hadPriorMiss?: boolean
    milestoneHintUsed?: boolean
    teacherHelp?: { hint?: number; walkthrough?: boolean; visual?: boolean; reference?: boolean }
  },
): EvidenceRecord['help'] {
  const baseHint = bw.hints?.[key] ?? 0
  const hint = Math.min(
    3,
    Math.max(baseHint, opts?.teacherHelp?.hint ?? 0, opts?.hadPriorMiss || opts?.milestoneHintUsed ? 1 : 0),
  )
  const walkthrough = !!bw.walkthroughSeen?.[key] || bw.walkthroughOpen?.[key] !== undefined || !!opts?.teacherHelp?.walkthrough
  const visual = !!opts?.teacherHelp?.visual
  const reference = !!opts?.teacherHelp?.reference
  const revealed = !!bw.milestoneRevealed?.[key] || bw.completed?.[key] === 'revealed'
  return { hint, walkthrough, visual, reference, revealed }
}

// Unique per-problem task key (title + stage/block + active prompt) so distinct problems,
// fresh variants, and "practice another" Beats never taint each other's reveal/retention history.
export function beatTaskKey(tool: Beat, stageIdx: number, blockIdx: number, activePrompt: string): string {
  return `${tool.title}\n${stageIdx}:${blockIdx}\n${activePrompt.slice(0, 300)}`
}

// A milestone's work belongs to the variant it was answered on, so a fresh variant starts empty.
export function beatMilestoneKey(key: string, variantIndex: number, milestoneIndex: number): string {
  return `${key}:v${variantIndex}:m${milestoneIndex}`
}

/** Any help at all, so every path that decides "Unaided" reads it the same way. */
export function beatHelpUsed(help: EvidenceRecord['help']): boolean {
  return help.hint > 0 || help.walkthrough || help.visual || !!help.reference || help.revealed
}

/**
 * Revealing a hint is one step at a time, never past the hints the block actually has (the schema
 * also caps hints at 3, so the `Math.min(3, …)` can only bind on unvalidated work), and never once
 * the attempt is settled: a later key match would then be recorded as if it were unaided.
 */
export type BeatHelpResult = { patch?: Partial<BeatWork>; reason?: string }

export function nextBeatHint(
  bw: BeatWork,
  key: string,
  hintCount: number,
  available: number,
  answered: boolean,
  subject: SittingContext,
): BeatHelpResult {
  const permission = sittingAllows(subject, 'hint')
  if (!permission.allowed) return { reason: permission.refusal }
  if (answered || hintCount >= available) return {}
  const next = Math.min(3, hintCount + 1)
  if (next <= hintCount) return {}
  return { patch: { hints: { ...bw.hints, [key]: next } } }
}

/** A milestone hint follows the same rule as the checkpoint's, under its own variant key. */
export function nextMilestoneHint(
  bw: BeatWork,
  milestoneKey: string,
  hintCount: number,
  available: number,
  answered: boolean,
  subject: SittingContext,
): BeatHelpResult {
  return nextBeatHint(bw, milestoneKey, hintCount, available, answered, subject)
}

/**
 * Starting a fresh variant is a new unaided attempt at the same idea: the next variant opens with
 * no answer, hints, misses, walkthrough or reveal. Only an attempt that needed help is repeated,
 * and only while a variant is left. `stage` is the block's own stage, as today.
 */
export function freshBeatVariant(
  block: CheckpointBlock,
  bw: BeatWork,
  key: string,
  stage: number,
  subject: SittingContext,
): BeatHelpResult {
  const permission = sittingAllows(subject, 'fresh-variant')
  if (!permission.allowed) return { reason: permission.refusal }
  const vIdx = bw.variantIndex?.[key] ?? 0
  const status = bw.completed?.[key]
  if (vIdx >= (block.variants?.length ?? 0)) return {}
  if (status !== 'assisted' && status !== 'revealed') return {}
  const completed = { ...bw.completed }
  delete completed[key]
  const misses = { ...bw.misses }
  delete misses[key]
  const walkthroughOpen = { ...bw.walkthroughOpen }
  delete walkthroughOpen[key]
  const walkthroughSeen = { ...bw.walkthroughSeen }
  delete walkthroughSeen[key]
  const milestoneRevealed = { ...bw.milestoneRevealed }
  delete milestoneRevealed[key]
  return {
    patch: {
      stage,
      completed,
      inputs: { ...bw.inputs, [key]: '' },
      hints: { ...bw.hints, [key]: 0 },
      misses,
      walkthroughOpen,
      walkthroughSeen,
      milestoneRevealed,
      variantIndex: { ...bw.variantIndex, [key]: vIdx + 1 },
    },
  }
}

/** Open, close or move within a checkpoint's similar walkthrough; help is off in a sitting. */
export function beatWalkthroughPatch(
  bw: BeatWork,
  key: string,
  part: number | undefined,
  subject: SittingContext,
): BeatHelpResult {
  const permission = sittingAllows(subject, 'walkthrough')
  if (!permission.allowed) return { reason: permission.refusal }
  if (part !== undefined) {
    return {
      patch: {
        walkthroughOpen: { ...bw.walkthroughOpen, [key]: Math.max(0, part) },
        walkthroughSeen: { ...bw.walkthroughSeen, [key]: true },
      },
    }
  }
  const walkthroughOpen = { ...bw.walkthroughOpen }
  delete walkthroughOpen[key]
  return { patch: { walkthroughOpen } }
}

/** Reveal a checkpoint's worked answer; help is off in a sitting. */
export function revealBeatAnswer(bw: BeatWork, key: string, subject: SittingContext): BeatHelpResult {
  const permission = sittingAllows(subject, 'reveal')
  if (!permission.allowed) return { reason: permission.refusal }
  return { patch: { completed: { ...bw.completed, [key]: 'revealed' } } }
}

/** Reveal one intermediate step and remember the checkpoint saw its answer. */
export function revealBeatMilestone(
  bw: BeatWork,
  key: string,
  milestoneKey: string,
  subject: SittingContext,
): BeatHelpResult {
  const permission = sittingAllows(subject, 'reveal')
  if (!permission.allowed) return { reason: permission.refusal }
  return {
    patch: {
      completed: { ...bw.completed, [milestoneKey]: 'revealed' },
      milestoneRevealed: { ...bw.milestoneRevealed, [key]: true },
    },
  }
}

export function beatSummary(tool: Beat, bw: BeatWork): string {
  const interactive = interactiveBeatEntries(tool)
  if (!interactive.length) return `Reviewed Beat "${tool.title}" (${tool.archetype}).`
  const completed = bw.completed ?? {}
  const misses = bw.misses ?? {}
  const cleanCount = interactive.filter(({ key }) => completed[key] === 'clean').length
  const assistedCount = interactive.filter(({ key }) => completed[key] === 'assisted').length
  const revealedCount = interactive.filter(({ key }) => completed[key] === 'revealed').length
  const slips = Object.values(misses)
    .map((m) => m.lastKind)
    .filter((k): k is string => !!k && k !== 'exact')
  return [
    `Completed Beat "${tool.title}" (${tool.archetype}).`,
    `${cleanCount} clean, ${assistedCount} with help, ${revealedCount} revealed.`,
    ...(slips.length ? [`Slips/traps seen: ${[...new Set(slips)].join(', ')}.`] : []),
  ].join(' ')
}

const NOTE_MAX = 1200
const STAGE_BLOCKS = 10
const MAX_STAGES = 8

function notesFor(parts: string[][]): BeatBlock[] | undefined {
  const blocks: BeatBlock[] = []
  for (const part of parts) {
    const joined = part.join('\n')
    if (joined.length <= NOTE_MAX) blocks.push({ kind: 'note', text: joined })
    else if (part.every((p) => p.length <= NOTE_MAX)) blocks.push(...part.map((text) => ({ kind: 'note' as const, text })))
    else return undefined
  }
  return blocks.length && blocks.length <= STAGE_BLOCKS ? blocks : undefined
}

function stageId(tool: Beat, base: string): string {
  const taken = new Set(tool.stages.map((s) => s.id))
  let n = 1
  while (taken.has(n === 1 ? base : base + n)) n++
  return n === 1 ? base : base + n
}

const stageLabel = (text: string) => (text.length > 160 ? text.slice(0, 159).trimEnd() + '…' : text)

/**
 * A new Beat holds its own teaching. A walkthrough sent with it becomes its opening
 * stage (each move with its reason in view) and a reference sheet its closing stage,
 * so nothing that explains the Beat opens beside it. Whatever does not fit the Beat's
 * limits is reported back unfolded.
 */
export function foldIntoBeat(
  tool: Beat,
  extra: { walkthrough?: Walkthrough; reference?: ReferenceSheet },
): { tool: Beat; walkthrough: boolean; reference: boolean } {
  let next = tool
  const fits = (candidate: Beat) => candidate.stages.length <= MAX_STAGES && beatSchema.safeParse(candidate).success
  let walkthrough = false
  let reference = false
  // Its own stage first; with no stage left, the top of the first stage (or the end of the last).
  const place = (blocks: BeatBlock[], label: string, base: string, atStart: boolean): Beat | undefined => {
    const own = { id: stageId(next, base), label: stageLabel(label), blocks }
    const asStage = { ...next, stages: atStart ? [own, ...next.stages] : [...next.stages, own] }
    if (fits(asStage)) return asStage
    const i = atStart ? 0 : next.stages.length - 1
    const host = next.stages[i]!
    const merged = { ...host, blocks: atStart ? [...blocks, ...host.blocks] : [...host.blocks, ...blocks] }
    const inStage = { ...next, stages: next.stages.map((s, j) => (j === i ? merged : s)) }
    return merged.blocks.length <= STAGE_BLOCKS && fits(inStage) ? inStage : undefined
  }
  // A step held back as a spoiler stays out of sight in its own card; folding it would show it.
  if (extra.walkthrough && !extra.walkthrough.steps.some((s) => s.held)) {
    // One guided explanation: each move with its reason, revealed a step at a time.
    const explain: BeatBlock = {
      kind: 'explain',
      title: extra.walkthrough.title,
      steps: extra.walkthrough.steps.map((s) => ({ say: `${s.how}\n\n**Why:** ${s.why}` })),
    }
    const placed = place([explain], extra.walkthrough.title, 'why', true)
    if (placed) {
      next = placed
      walkthrough = true
    }
  }
  if (extra.reference) {
    const blocks = notesFor(extra.reference.sections.map((s) => (s.heading ? [s.heading, s.body] : [s.body])))
    const placed = blocks && place(blocks, extra.reference.title, 'sheet', false)
    if (placed) {
      next = placed
      reference = true
    }
  }
  return { tool: next, walkthrough, reference }
}

/** What the teacher is told about the learner's view needs the local math engine for phase lines. */
export const focusChecks: FocusChecks = {
  phaseLineDrawn: (b) => analyzePhaseLine({ f: b.f, variable: b.variable, points: b.points }).ok,
}
