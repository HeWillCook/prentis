import type { Beat, BeatBlock, BeatWork, EvidenceRecord } from '../contracts'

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

// Compute explicit per-block help snapshot from persisted BeatWork so hints/walkthroughs/reveals
// on one block can never be consumed by, or leak into, another block.
export function beatBlockHelp(
  bw: BeatWork,
  key: string,
  opts?: {
    hadPriorMiss?: boolean
    milestoneHintUsed?: boolean
    teacherHelp?: { hint?: number; walkthrough?: boolean; visual?: boolean }
  },
): EvidenceRecord['help'] {
  const baseHint = bw.hints?.[key] ?? 0
  const hint = Math.min(
    3,
    Math.max(baseHint, opts?.teacherHelp?.hint ?? 0, opts?.hadPriorMiss || opts?.milestoneHintUsed ? 1 : 0),
  )
  const walkthrough = !!bw.walkthroughSeen?.[key] || bw.walkthroughOpen?.[key] !== undefined || !!opts?.teacherHelp?.walkthrough
  const visual = !!opts?.teacherHelp?.visual
  const revealed = !!bw.milestoneRevealed?.[key] || bw.completed?.[key] === 'revealed'
  return { hint, walkthrough, visual, revealed }
}

// Unique per-problem task key (title + stage/block + active prompt) so distinct problems,
// fresh variants, and "practice another" Beats never taint each other's reveal/retention history.
export function beatTaskKey(tool: Beat, stageIdx: number, blockIdx: number, activePrompt: string): string {
  return `${tool.title}\n${stageIdx}:${blockIdx}\n${activePrompt.slice(0, 300)}`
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
