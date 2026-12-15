import type { EvidenceRecord } from '../contracts'
import type { StepLevel, TopicProgress } from './steps'

// Storage pressure: review adds records faster than the 4,000-record cap allows.
// A rollup is a compact, JSON-serialisable summary of older evidence that derives
// exactly what the raw records would (see rollup.test.ts). Raw records near the
// present stay alongside it until review can archive them.
//
// Contract: a rollup covers records up to `through` and is merged with those that
// come after. Records arrive in time order, as the app appends them; within one
// `at` the earlier list wins, as the stable sort in stepProgress does.

const retentionDelay = 86_400_000
// Version 2 carries `retained` on a topic and its independent pairs: a rollup written
// before the retention claim cannot say whether the newest success was one, so it is
// recomputed rather than read as false.
const version = 2

// The topic a record belongs to. stepProgress groups by `topicId ?? ''`.
export type RollupTopic = { task: string; day: string; at: number; retained?: boolean; conditions?: 'exam' }
export type RollupReview = { task: string; at: number }

export type TopicRollup = {
  level: StepLevel
  retention: boolean
  // The latest clean success was recorded retention. Read from the Newest independent pair,
  // so a rollup and the raw records agree on the label.
  retained: boolean
  attempts: number
  last?: EvidenceRecord
  // A match or continue that was not clean: "with help", unless something better exists.
  supported: boolean
  // One clean keyed match per task and day: everything retention can ask for.
  independent: RollupTopic[]
  // One clean unkeyed continue per task, in case a later merge invalidates it.
  reviewed: RollupReview[]
}
export type EvidenceRollup = {
  version: 2
  through?: number
  // Earliest reveal per task, across topics: a seen answer never counts as independent.
  revealed: Record<string, number>
  topics: Record<string, TopicRollup>
}

type TopicDraft = {
  attempts: number
  last?: EvidenceRecord
  supported: boolean
  independent: Map<string, RollupTopic>
  reviewed: Map<string, RollupReview>
}

const unaided = (help: EvidenceRecord['help']) =>
  help.hint === 0 && !help.walkthrough && !help.visual && !help.reference && !help.revealed

const pairKey = (task: string, day: string) => task + '|' + day

function levelOf(
  supported: boolean,
  independent: readonly RollupTopic[],
  reviewed: readonly RollupReview[],
): StepLevel {
  if (independent.length) return 'independent'
  if (reviewed.length) return 'reviewed'
  return supported ? 'with help' : 'not checked'
}

// Retention is a claim about the independent records alone: one success, then a
// later one on another task and another day, at least a day apart. Reading the
// set rather than the order keeps it stable across a rollup boundary.
//
// A sliding window over the ordered pairs keeps it O(n log n): once a pair is old
// enough to be an earlier success, the counts per task and per day alone say
// whether any of them is still compatible with the later one.
function retentionOf(pairs: readonly RollupTopic[]) {
  if (pairs.length < 2) return false
  const ordered = [...pairs].sort((a, b) => a.at - b.at)
  const byTask = new Map<string, number>()
  const byDay = new Map<string, number>()
  const byBoth = new Map<string, number>()
  let eligible = 0
  let next = 0
  for (const later of ordered) {
    while (next < ordered.length && ordered[next]!.at <= later.at - retentionDelay) {
      const earlier = ordered[next]!
      byTask.set(earlier.task, (byTask.get(earlier.task) ?? 0) + 1)
      byDay.set(earlier.day, (byDay.get(earlier.day) ?? 0) + 1)
      const both = pairKey(earlier.task, earlier.day)
      byBoth.set(both, (byBoth.get(both) ?? 0) + 1)
      eligible++
      next++
    }
    if (!eligible) continue
    const incompatible =
      (byTask.get(later.task) ?? 0) +
      (byDay.get(later.day) ?? 0) -
      (byBoth.get(pairKey(later.task, later.day)) ?? 0)
    if (eligible > incompatible) return true
  }
  return false
}

function uniquePairs(pairs: readonly RollupTopic[]): RollupTopic[] {
  const out: RollupTopic[] = []
  const index = new Map<string, number>()
  for (const pair of pairs) {
    const key = pairKey(pair.task, pair.day)
    const seen = index.get(key)
    if (seen === undefined) {
      index.set(key, out.length)
      out.push({ ...pair })
    } else if (pair.at < out[seen]!.at) {
      out[seen] = { ...pair }
    }
  }
  return out
}

function uniqueReviews(reviews: readonly RollupReview[]): RollupReview[] {
  const out: RollupReview[] = []
  const index = new Map<string, number>()
  for (const review of reviews) {
    const seen = index.get(review.task)
    if (seen === undefined) {
      index.set(review.task, out.length)
      out.push({ ...review })
    } else if (review.at < out[seen]!.at) {
      out[seen] = { ...review }
    }
  }
  return out
}

function topicRollup(
  attempts: number,
  supported: boolean,
  last: EvidenceRecord | undefined,
  independent: readonly RollupTopic[],
  reviewed: readonly RollupReview[],
): TopicRollup {
  const pairs = uniquePairs(independent)
  return {
    level: levelOf(supported, pairs, reviewed),
    retention: retentionOf(pairs),
    retained: retainedOf(pairs),
    attempts,
    ...(last ? { last } : {}),
    supported,
    independent: pairs,
    reviewed: uniqueReviews(reviewed),
  }
}

// The newest clean success says whether the step shows the retention label. Ties keep the
// order the records arrived in, as the stable sort in stepProgress does.
function retainedOf(pairs: readonly RollupTopic[]) {
  if (!pairs.length) return false
  const latest = [...pairs].sort((left, right) => left.at - right.at).at(-1)
  return latest?.retained === true
}

function laterThrough(first: number | undefined, second: number | undefined) {
  if (first === undefined) return second
  if (second === undefined) return first
  return Math.max(first, second)
}

function laterRecord(first: EvidenceRecord | undefined, second: EvidenceRecord | undefined) {
  if (!second) return first
  if (!first || second.at >= first.at) return second
  return first
}

// Roll up the records at or before `through`. The latest included time is kept so
// a caller can see what the rollup already covers.
export function rollupEvidence(
  records: readonly EvidenceRecord[],
  through = Number.POSITIVE_INFINITY,
): EvidenceRollup {
  const ordered = records.filter((record) => record.at <= through).sort((a, b) => a.at - b.at)
  const revealed: Record<string, number> = {}
  const drafts = new Map<string, TopicDraft>()
  for (const record of ordered) {
    const key = record.topicId ?? ''
    const draft: TopicDraft = drafts.get(key) ?? {
      attempts: 0,
      supported: false,
      independent: new Map(),
      reviewed: new Map(),
    }
    drafts.set(key, draft)
    draft.attempts++
    draft.last = record
    if (record.result === 'revealed' || record.help.revealed) {
      const seen = Object.hasOwn(revealed, record.task) ? revealed[record.task]! : undefined
      revealed[record.task] = seen === undefined ? record.at : Math.min(seen, record.at)
    }
    if (record.result !== 'match' && record.result !== 'continue') continue
    const clean = unaided(record.help) && !Object.hasOwn(revealed, record.task)
    if (record.result === 'match' && record.keyed && clean) {
      draft.independent.set(pairKey(record.task, record.day), {
        task: record.task,
        day: record.day,
        at: record.at,
        ...(record.retention === true ? { retained: true } : {}),
        ...(record.conditions ? { conditions: record.conditions } : {}),
      })
    } else if (record.result === 'continue' && !record.keyed && clean) {
      const prior = draft.reviewed.get(record.task)
      if (!prior || record.at < prior.at) draft.reviewed.set(record.task, { task: record.task, at: record.at })
    } else {
      draft.supported = true
    }
  }
  const topics: Record<string, TopicRollup> = {}
  for (const [key, draft] of drafts) {
    topics[key] = topicRollup(draft.attempts, draft.supported, draft.last, [...draft.independent.values()], [
      ...draft.reviewed.values(),
    ])
  }
  const latest = ordered.at(-1)
  return { version, ...(latest ? { through: latest.at } : {}), revealed, topics }
}

// Join two rollups as if every record of `second` came after every record of `first`.
// A reveal in the first part still blocks a clean-looking match in the second.
export function mergeRollups(first: EvidenceRollup, second: EvidenceRollup): EvidenceRollup {
  const topics: Record<string, TopicRollup> = { ...first.topics }
  const revealed: Record<string, number> = { ...first.revealed }
  for (const [task, at] of Object.entries(second.revealed)) {
    const seen = Object.hasOwn(revealed, task) ? revealed[task]! : undefined
    revealed[task] = seen === undefined ? at : Math.min(seen, at)
  }
  for (const [key, topic] of Object.entries(second.topics)) {
    const blocked =
      topic.independent.some((pair) => Object.hasOwn(first.revealed, pair.task)) ||
      topic.reviewed.some((review) => Object.hasOwn(first.revealed, review.task))
    const independent = topic.independent.filter((pair) => !Object.hasOwn(first.revealed, pair.task))
    const reviewed = topic.reviewed.filter((review) => !Object.hasOwn(first.revealed, review.task))
    const supported = topic.supported || blocked
    const prior = first.topics[key]
    topics[key] = prior
      ? topicRollup(
          prior.attempts + topic.attempts,
          prior.supported || supported,
          laterRecord(prior.last, topic.last),
          [...prior.independent, ...independent],
          [...prior.reviewed, ...reviewed],
        )
      : topicRollup(topic.attempts, supported, topic.last, independent, reviewed)
  }
  const through = laterThrough(first.through, second.through)
  return { version, ...(through !== undefined ? { through } : {}), revealed, topics }
}

// Derive the same per-topic progress stepProgress gives, starting from a rollup of
// the older records. `now` must be at or after the rollup's `through`; anything
// earlier is a caller bug, so it throws rather than inventing an answer.
export function deriveRollupProgress(
  rollup: EvidenceRollup,
  records: readonly EvidenceRecord[],
  now: number,
): Map<string, TopicProgress> {
  if (rollup.through !== undefined && now < rollup.through)
    throw new Error('now is before the rollup\'s through')
  const topics = new Map<string, TopicProgress>()
  const independent = new Map<string, RollupTopic[]>()
  for (const [key, topic] of Object.entries(rollup.topics)) {
    topics.set(key, {
      level: topic.level,
      retention: topic.retention,
      retained: topic.retained === true,
      attempts: topic.attempts,
      ...(topic.last ? { last: topic.last } : {}),
    })
    independent.set(key, topic.independent.map((pair) => ({ ...pair })))
  }
  const revealed = new Set(Object.keys(rollup.revealed))
  const ordered = records.filter((record) => record.at <= now).sort((a, b) => a.at - b.at)
  for (const record of ordered) {
    const key = record.topicId ?? ''
    const topic: TopicProgress = topics.get(key) ?? {
      level: 'not checked',
      retention: false,
      retained: false,
      attempts: 0,
    }
    topics.set(key, topic)
    topic.attempts++
    topic.last = record
    if (record.result === 'revealed' || record.help.revealed) revealed.add(record.task)
    if (record.result !== 'match' && record.result !== 'continue') continue
    const clean = unaided(record.help) && !revealed.has(record.task)
    if (record.result === 'match' && record.keyed && clean) {
      const pairs = independent.get(key) ?? []
      topic.retention ||= pairs.some(
        (pair) =>
          pair.task !== record.task &&
          pair.day !== record.day &&
          record.at - pair.at >= retentionDelay,
      )
      pairs.push({
        task: record.task,
        day: record.day,
        at: record.at,
        ...(record.retention === true ? { retained: true } : {}),
        ...(record.conditions ? { conditions: record.conditions } : {}),
      })
      independent.set(key, pairs)
      topic.retained = record.retention === true
      topic.level = 'independent'
    } else if (topic.level !== 'independent') {
      if (record.result === 'continue' && !record.keyed && clean) topic.level = 'reviewed'
      else if (topic.level !== 'reviewed') topic.level = 'with help'
    }
  }
  return topics
}
