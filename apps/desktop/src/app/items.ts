import {
  type BankEntry,
  type Beat,
  type ExamQuestion,
  type CheckpointBlock,
  type Item,
  type ItemDistractor,
  type ItemRef,
  type ItemType,
  type SlipClass,
  type Subject,
  type WorkspaceModule,
} from '../contracts'
import { activeSitting, effectiveEvidence, outsideSitting, taskHash } from '../learning'
import { checkBeatCheckpoint } from '../teaching-tools'
import { recallResult } from './bankDrill'
import { beatBlockKey, beatTaskKey } from './beat'
import { allExamItems, keptExamItems } from './exam'
import { checkExamAnswer } from './examCheck'

// Items are derived from what the subject already holds: keyed Beat checkpoints (including
// each fresh variant), confirmed, non-table bank entries as recall prompts, and practice-exam
// questions whose key the learner kept (ADR 0017). There is no generated item and no copy of
// the material beyond the stem and key the item itself needs; every item points back to its
// source.

type Entry = Subject['threads'][number]['entries'][number]

export type LocatedItem =
  | {
      kind: 'checkpoint'
      tool: Beat
      entry: Entry
      block: CheckpointBlock
      stage: number
      blockIdx: number
      variant: number
      prompt: string
      key: string
    }
  | { kind: 'bank'; entry: BankEntry }
  | { kind: 'exam'; question: ExamQuestion }

export type ItemCheck = {
  keyed: boolean
  matches: boolean
  slip?: SlipClass
  message?: string
}

export function itemFamily(item: Pick<Item, 'ref'>): string {
  const ref = item.ref
  if (ref.kind === 'checkpoint') return `checkpoint:${ref.thread}:${ref.board}:${ref.block}`
  return ref.kind === 'bank' ? `bank:${ref.entry}` : `exam:${ref.question}`
}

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

function keyAndType(block: CheckpointBlock): { key: string; type: ItemType } | undefined {
  if (block.answerExpr) return { key: block.answerExpr, type: 'symbolic' }
  const check = block.check
  if (!check) return undefined
  if ('expr' in check) return { key: check.expr, type: 'symbolic' }
  if ('value' in check) return { key: String(check.value), type: 'numeric' }
  if ('rate' in check) return { key: `exp(${check.rate}${check.variable})`, type: 'rate' }
  if ('property' in check) return { key: JSON.stringify(check.property), type: 'property' }
  return undefined
}

function distractorsOf(traps: readonly { expr: string; cue: string }[] | undefined): ItemDistractor[] | undefined {
  if (!traps?.length) return undefined
  const seen = new Set<string>()
  const out: ItemDistractor[] = []
  for (const trap of traps) {
    if (seen.has(trap.expr)) continue
    seen.add(trap.expr)
    out.push({ value: trap.expr, reason: trap.cue })
  }
  return out.length ? out : undefined
}

function blockTraps(block: CheckpointBlock) {
  return [...(block.traps ?? []), ...(block.check && 'traps' in block.check ? (block.check.traps ?? []) : [])]
}

/** Every item the subject can serve, in deterministic source order, deduplicated by content. */
export function subjectItems(data: Subject): Item[] {
  const items: Item[] = []
  const seenIds = new Set<string>()
  const seenContent = new Set<string>()
  const modules = data.workspace?.modules ?? []
  const push = (item: Item) => {
    const content = [item.topic ?? '', item.type, item.stem, item.key].join('\n')
    if (seenIds.has(item.id) || seenContent.has(content)) return
    seenIds.add(item.id)
    seenContent.add(content)
    items.push(item)
  }

  for (const thread of data.threads) {
    thread.entries.forEach((entry, board) => {
      if (entry.tool?.kind !== 'beat') return
      const tool = entry.tool
      const module = moduleFor(modules, thread.id, data.active, board, tool)
      tool.stages.forEach((stage, stageIdx) => {
        stage.blocks.forEach((block, blockIdx) => {
          if (block.kind !== 'checkpoint') return
          const key = beatBlockKey(stageIdx, blockIdx)
          const identity = block.id
            ? taskHash(stage.id + '\n' + block.id)
            : key
          const baseRef: ItemRef = {
            kind: 'checkpoint',
            thread: thread.id,
            board,
            block: key,
            variant: 0,
            ...(module ? { module } : {}),
          }
          const idFor = (variant: number) =>
            `item-${taskHash(['checkpoint', thread.id, String(board), identity, String(variant)].join('\n'))}`
          const baseKey = keyAndType(block)
          if (baseKey) {
            const distractors = distractorsOf(blockTraps(block))
            push({
              id: idFor(0),
              stem: block.prompt,
              key: baseKey.key,
              ...(distractors ? { distractors } : {}),
              type: baseKey.type,
              ...(entry.topicId ? { topic: entry.topicId } : {}),
              ref: baseRef,
            })
          }
          ;(block.variants ?? []).forEach((variant, at) => {
            const variantIndex = at + 1
            const distractors = distractorsOf(variant.traps ?? block.traps)
            push({
              id: idFor(variantIndex),
              stem: variant.prompt,
              key: variant.answerExpr,
              ...(distractors ? { distractors } : {}),
              type: 'symbolic',
              ...(entry.topicId ? { topic: entry.topicId } : {}),
              ref: { ...baseRef, variant: variantIndex },
            })
          })
        })
      })
    })
  }

  for (const entry of data.bank ?? []) {
    if (entry.status !== 'confirmed' || entry.kind === 'table') continue
    push({
      id: `item-${taskHash(['bank', entry.id].join('\n'))}`,
      stem: entry.title,
      key: entry.body,
      type: 'recall',
      ...(entry.topic ? { topic: entry.topic } : {}),
      ref: { kind: 'bank', entry: entry.id },
    })
  }
  // Only a kept key may be served by the ordinary pools; a whole practice exam, suggested keys
  // included, is served only by `sittingItems` for the sitting that sits it.
  for (const item of keptExamItems(data)) push(item)
  return items
}

/** What a sitting may serve and look up: every subject item plus suggested exam questions. */
export function sittingItems(data: Subject): Item[] {
  const items = subjectItems(data)
  const ids = new Set(items.map((item) => item.id))
  for (const item of allExamItems(data)) if (!ids.has(item.id)) items.push(item)
  return items
}

export function locateItem(data: Subject, item: Item): LocatedItem | undefined {
  const ref = item.ref
  if (ref.kind === 'bank') {
    const entry = (data.bank ?? []).find((candidate) => candidate.id === ref.entry)
    return entry ? { kind: 'bank', entry } : undefined
  }
  if (ref.kind === 'exam') {
    const question = (data.examQuestions ?? []).find((candidate) => candidate.id === ref.question)
    return question ? { kind: 'exam', question } : undefined
  }
  const { thread, board, block: blockKey, variant } = ref
  const entry = data.threads.find((candidate) => candidate.id === thread)?.entries[board]
  if (entry?.tool?.kind !== 'beat') return undefined
  const tool = entry.tool
  const [stageText, blockText] = blockKey.split(':')
  const stage = Number(stageText)
  const blockIdx = Number(blockText)
  if (!Number.isInteger(stage) || !Number.isInteger(blockIdx)) return undefined
  const block = tool.stages[stage]?.blocks[blockIdx]
  if (block?.kind !== 'checkpoint') return undefined
  const fresh = variant > 0 ? block.variants?.[variant - 1] : undefined
  if (variant > 0 && !fresh) return undefined
  const prompt = fresh?.prompt ?? block.prompt
  const key = fresh?.answerExpr ?? keyAndType(block)?.key
  if (!key) return undefined
  return { kind: 'checkpoint', tool, entry, block, stage, blockIdx, variant, prompt, key }
}

/** The 16-hex task id a checkpoint item records under; bank recall items get their own key. */
export function itemTaskId(data: Subject, item: Item): string | undefined {
  if (item.ref.kind === 'bank') return taskHash('bank\n' + item.ref.entry)
  if (item.ref.kind === 'exam') return taskHash('exam\n' + item.ref.question)
  const located = locateItem(data, item)
  if (located?.kind !== 'checkpoint') return undefined
  return taskHash(beatTaskKey(located.tool, located.stage, located.blockIdx, located.prompt))
}

function hasAttempt(data: Subject, item: Item): boolean {
  const task = itemTaskId(data, item)
  if (!task) return true
  return (data.evidence ?? []).some((record) => record.task === task && record.result !== 'parked')
}

/**
 * One item per family: the original prompt until it has been attempted, then the first
 * unused fresh variant while one is left, and the original prompt again (a recall prompt)
 * once every variant is spent.
 */
export function selectFreshItems(data: Subject, items: readonly Item[] = subjectItems(data)): Item[] {
  const families = new Map<string, Item[]>()
  for (const item of items) {
    const key = itemFamily(item)
    const list = families.get(key)
    if (list) list.push(item)
    else families.set(key, [item])
  }
  const chosen: Item[] = []
  for (const family of families.values()) {
    const checkpoint = family.every((item) => item.ref.kind === 'checkpoint')
    if (!checkpoint) {
      if (family[0]) chosen.push(family[0])
      continue
    }
    const sorted = [...family].sort((left, right) => {
      const l = left.ref.kind === 'checkpoint' ? left.ref.variant : 0
      const r = right.ref.kind === 'checkpoint' ? right.ref.variant : 0
      return l - r
    })
    const base = sorted.find((item) => item.ref.kind === 'checkpoint' && item.ref.variant === 0) ?? sorted[0]
    if (!base) continue
    if (!hasAttempt(data, base)) {
      chosen.push(base)
      continue
    }
    const fresh = sorted.find(
      (item) =>
        item !== base &&
        item.ref.kind === 'checkpoint' &&
        item.ref.variant > 0 &&
        !hasAttempt(data, item),
    )
    chosen.push(fresh ?? base)
  }
  return chosen
}

/** Whether this item's answer was seen before (a reveal), never a prior right answer alone. */
export function itemAnswerSeen(data: Subject, item: Item): boolean {
  const ref = item.ref
  if (ref.kind === 'bank') {
    const entry = (data.bank ?? []).find((candidate) => candidate.id === ref.entry)
    return entry?.drill?.outcome === 'self-wrong'
  }
  // Keeping or fixing a key means the learner has read it, so a later try is not a first try.
  if (ref.kind === 'exam') {
    return (data.examQuestions ?? []).find((candidate) => candidate.id === ref.question)?.status === 'kept'
  }
  const task = itemTaskId(data, item)
  if (!task) return false
  return effectiveEvidence(data.evidence ?? [], data.keyDisputes).some(
    (record) => record.task === task && (record.result === 'revealed' || record.help.revealed),
  )
}

/** The local checker's verdict for an item, or undefined when it must abstain. */
export function checkItem(data: Subject, item: Item, input: string): ItemCheck | undefined {
  if (!input.trim()) return undefined
  // During an active sitting only its own served items may be judged (submit and blind review);
  // any other item is outside the sitting and must not be checked through this seam.
  const sitting = activeSitting(data)
  if (sitting && !sitting.itemIds.includes(item.id)) return undefined
  const located = locateItem(data, item)
  if (!located) return undefined
  if (located.kind === 'bank') {
    if (located.entry.status !== 'confirmed' || located.entry.kind === 'table') return undefined
    const checked = recallResult(located.entry, input, outsideSitting)
    if (checked.outcome === 'unchecked') return undefined
    return { keyed: true, matches: checked.outcome === 'correct' }
  }
  if (located.kind === 'exam') {
    // A suggested key is untrusted: the checker abstains until the learner keeps or fixes it.
    const checked = checkExamAnswer(located.question, input)
    if (!checked) return undefined
    return {
      keyed: true,
      matches: checked.matches,
      ...(checked.slip ? { slip: checked.slip } : {}),
      ...(checked.message ? { message: checked.message } : {}),
    }
  }
  const checked = checkBeatCheckpoint(located.block, input, located.variant)
  if (!checked) return undefined
  return {
    keyed: true,
    matches: checked.matches,
    ...(checked.slip ? { slip: checked.slip } : {}),
    message: checked.message,
  }
}
