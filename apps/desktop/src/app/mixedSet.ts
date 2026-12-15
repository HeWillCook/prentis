import { maxDiscrimination, type BankEntry, type DiscriminationRecord, type Item, type Subject } from '../contracts'
import { addDays, dayNumber, reviewLadder, sittingAllows, taskHash } from '../learning'
import type { Clock } from './memory'
import { itemFamily, itemTaskId, selectFreshItems, subjectItems } from './items'

// Mixed sets (X7): 6–10 items from at least three topics, interleaved so neighbouring
// items rarely share a method. The set carries no topic labels; the UI shows only each
// item's stem and type. Planning prefers due and weak items and serves a fresh variant
// whenever one is available.

export type MixedSetOptions = {
  /** 6 to 10. Defaults to 8. */
  size?: number
  /** At least this many distinct topics; values below 3 clamp to 3. Defaults to 3. */
  minTopics?: number
  /** Injected so a chosen interleaving is reproducible. */
  seed?: number | string
  /** The learner's own calendar day. */
  day: string
  /** Turns a stored time into the learner's own calendar day, as review does. */
  dayOf?: (at: number) => string
}

export type MixedSet = {
  items: Item[]
  reason?: string
}

function seedNumber(seed: number | string): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.floor(seed) >>> 0
  // A small deterministic string hash, enough to vary tie breaks without Math.random.
  let hash = 2166136261
  for (const char of String(seed)) {
    hash ^= char.codePointAt(0)!
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function tieValue(seed: number, id: string): number {
  const hex = taskHash(seed + '\n' + id).slice(0, 8)
  return parseInt(hex, 16) / 0x100000000
}

// Weakness belongs to the checkpoint family, not only to the variant being served: a fresh
// variant of a missed item should still be preferred, with the fresh prompt intact.
function evidenceByFamily(data: Subject, pool: readonly Item[]): Map<string, ReturnType<typeof familyRecords>> {
  const tasks = new Map<string, Set<string>>()
  for (const item of pool) {
    const family = itemFamily(item)
    const set = tasks.get(family) ?? new Set<string>()
    const task = itemTaskId(data, item)
    if (task) set.add(task)
    tasks.set(family, set)
  }
  const map = new Map<string, ReturnType<typeof familyRecords>>()
  for (const [family, set] of tasks) {
    map.set(
      family,
      familyRecords(data, set),
    )
  }
  return map
}

function familyRecords(data: Subject, tasks: Set<string>) {
  return (data.evidence ?? [])
    .filter((record) => tasks.has(record.task) && record.result !== 'parked')
    .sort((left, right) => left.at - right.at)
}

// Higher means more worth serving: a miss or reveal first, then help, then an unseen item;
// due items gain a little more the longer they have waited.
function bankDueDay(entry: BankEntry | undefined, dayOf: (at: number) => string): string | undefined {
  if (!entry) return undefined
  const drill = entry.drill
  const step = Math.min(reviewLadder.length - 1, Math.max(0, drill?.step ?? 0))
  const from = drill ? dayOf(drill.at) : dayOf(entry.updatedAt)
  return addDays(from, reviewLadder[step]!)
}

function scoreItem(
  data: Subject,
  item: Item,
  day: string,
  dayOf: (at: number) => string,
  families: Map<string, ReturnType<typeof familyRecords>>,
): number {
  let score = 0
  let lastDay: string | undefined
  if (item.ref.kind === 'bank') {
    const entryId = item.ref.entry
    const entry = (data.bank ?? []).find((candidate) => candidate.id === entryId)
    const drill = entry?.drill
    if (!drill) score += 3
    else {
      if (drill.outcome === 'wrong' || drill.outcome === 'self-wrong') score += 6
      else if (drill.outcome === 'correct') score += 1
      else score += 4
    }
    lastDay = bankDueDay(entry, dayOf)
  } else {
    const records = families.get(itemFamily(item)) ?? []
    const latest = records.at(-1)
    if (!latest) score += 3
    else {
      lastDay = latest.day
      if (latest.result === 'mismatch' || latest.result === 'retry' || latest.result === 'revealed') score += 6
      else if (
        latest.result === 'match' &&
        (latest.help.hint > 0 ||
          latest.help.walkthrough ||
          latest.help.visual ||
          latest.help.reference ||
          latest.help.revealed)
      )
        score += 4
      else if (latest.result === 'match') score += 1
      if (records.some((record) => record.slip)) score += 3
    }
  }
  if (lastDay) {
    const waiting = dayNumber(day) - dayNumber(lastDay)
    if (waiting > 0) score += 2 + Math.min(8, waiting)
  }
  return score
}

function stripTopic(item: Item): Item {
  const { topic: _topic, ...shown } = item
  return shown
}

export function buildMixedSet(data: Subject, options: MixedSetOptions): MixedSet {
  const permission = sittingAllows(data, 'review')
  if (!permission.allowed) return { items: [], reason: permission.refusal }
  const size = options.size ?? 8
  const requestedMinTopics = options.minTopics ?? 3
  const seed = seedNumber(options.seed ?? 1)
  const dayOf = options.dayOf ?? ((at: number) => addDays('1970-01-01', Math.floor(at / 86_400_000)))
  if (!Number.isInteger(size) || size < 6 || size > 10) {
    return { items: [], reason: 'A mixed set needs 6 to 10 items.' }
  }
  if (!Number.isInteger(requestedMinTopics) || requestedMinTopics > size) {
    return { items: [], reason: 'Choose between 3 and the set size topics.' }
  }
  const minTopics = Math.max(3, requestedMinTopics)
  const pool = selectFreshItems(data, subjectItems(data)).filter((item) => !!item.topic)
  if (pool.length < size) {
    return { items: [], reason: `Not enough items for a mixed set: found ${pool.length}, need ${size}.` }
  }
  const byTopic = new Map<string, Item[]>()
  for (const item of pool) {
    const topic = item.topic!
    const list = byTopic.get(topic)
    if (list) list.push(item)
    else byTopic.set(topic, [item])
  }
  if (byTopic.size < minTopics) {
    return {
      items: [],
      reason: `Not enough topics for a mixed set: found ${byTopic.size}, need ${minTopics}.`,
    }
  }

  const families = evidenceByFamily(data, pool)
  const ranked = [...byTopic].map(([topic, items]) => {
    const ordered = [...items].sort((left, right) => {
      const byScore =
        scoreItem(data, right, options.day, dayOf, families) - scoreItem(data, left, options.day, dayOf, families)
      if (byScore) return byScore
      const byTie = tieValue(seed, left.id) - tieValue(seed, right.id)
      return byTie || (left.id < right.id ? -1 : 1)
    })
    return { topic, ordered, best: scoreItem(data, ordered[0]!, options.day, dayOf, families) }
  })
  ranked.sort(
    (left, right) =>
      right.best - left.best ||
      tieValue(seed, 'topic:' + left.topic) - tieValue(seed, 'topic:' + right.topic) ||
      left.topic.localeCompare(right.topic),
  )

  // Round-robin across topics: the first pass visits distinct topics, so no two
  // consecutive items share a topic while any other topic still has an item.
  const items: Item[] = []
  const at = new Map<string, number>(ranked.map((group) => [group.topic, 0]))
  while (items.length < size) {
    let added = false
    for (const group of ranked) {
      if (items.length >= size) break
      const index = at.get(group.topic) ?? 0
      const item = group.ordered[index]
      if (!item) continue
      items.push(item)
      at.set(group.topic, index + 1)
      added = true
    }
    if (!added) break
  }
  return { items: items.map(stripTopic) }
}

export type ConfusionInput = {
  itemId: string
  picked: string
  correct: string
}

export type ConfusionResult = {
  data: Subject
  record?: DiscriminationRecord
  reason?: string
}

/** Record a method confusion from a mixed set. It never writes evidence or moves the path. */
export function recordConfusion(data: Subject, confusion: ConfusionInput, clock: Clock): ConfusionResult {
  const permission = sittingAllows(data, 'review')
  if (!permission.allowed) return { data, reason: permission.refusal }
  const item = subjectItems(data).find((candidate) => candidate.id === confusion.itemId)
  if (!item) return { data, reason: 'That item is no longer in the subject.' }
  const picked = confusion.picked.trim()
  const correct = confusion.correct.trim()
  if (!picked || !correct || picked.length > 300 || correct.length > 300) {
    return { data, reason: 'A confusion needs the item and both methods.' }
  }
  const record: DiscriminationRecord = {
    id: clock.id(),
    at: clock.now,
    day: clock.day,
    item: item.id,
    ref: item.ref,
    ...(item.topic ? { topic: item.topic } : {}),
    picked,
    correct,
  }
  return {
    data: {
      ...data,
      discrimination: [...(data.discrimination ?? []), record].slice(-maxDiscrimination),
    },
    record,
  }
}
