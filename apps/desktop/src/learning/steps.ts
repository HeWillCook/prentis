import type { EvidenceRecord } from '../contracts'

// Personal-subject progress derived only from app-owned evidence. Questions,
// pauses and dismissals never appear here, so they can never lower anything.
export type StepLevel = 'not checked' | 'with help' | 'reviewed' | 'independent'
export type TopicProgress = {
  level: StepLevel
  // Two successes on different tasks, a day or more apart: the older recall claim.
  retention: boolean
  // The latest relevant success was recorded retention: clean, on a fresh variant, a week
  // after the last one. It is still independence; the label is what changes.
  retained: boolean
  attempts: number
  last?: EvidenceRecord
}

const retentionDelay = 86_400_000

export function helpKinds(help: EvidenceRecord['help']) {
  return Number(help.hint > 0) + Number(help.walkthrough) + Number(help.visual) + Number(!!help.reference)
}
function unaided(help: EvidenceRecord['help']) {
  return !helpKinds(help) && !help.revealed
}

export function stepProgress(records: EvidenceRecord[], now: number) {
  const topics = new Map<string, TopicProgress>()
  const revealed = new Set<string>()
  const independent = new Map<string, EvidenceRecord[]>()
  const ordered = records.filter((r) => r.at <= now).sort((a, b) => a.at - b.at)
  for (const record of ordered) {
    const key = record.topicId ?? ''
    const topic = topics.get(key) ?? {
      level: 'not checked' as StepLevel,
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
      const earlier = independent.get(key) ?? []
      topic.retention ||= earlier.some(
        (prior) => prior.task !== record.task && prior.day !== record.day && record.at - prior.at >= retentionDelay,
      )
      // The newest clean success decides the label: a recorded retention, or an ordinary one.
      topic.retained = record.retention === true
      independent.set(key, [...earlier, record])
      topic.level = 'independent'
    } else if (topic.level !== 'independent') {
      if (record.result === 'continue' && !record.keyed && clean) topic.level = 'reviewed'
      else if (topic.level !== 'reviewed') topic.level = 'with help'
    }
  }
  return topics
}

export function isStuck(records: EvidenceRecord[], at: { thread: string; board: number; step: number }) {
  const here = records.filter((r) => r.thread === at.thread && r.board === at.board && r.step === at.step)
  const solved = here.findLastIndex((r) => r.result === 'match' || r.result === 'continue')
  const misses = here.slice(solved + 1).filter((r) => r.result === 'mismatch' || r.result === 'retry')
  if (misses.length < 3) return false
  const kinds = new Set<string>()
  for (const { help } of misses) {
    if (help.hint > 0) kinds.add('hint')
    if (help.walkthrough) kinds.add('walkthrough')
    if (help.visual) kinds.add('visual')
    if (help.reference) kinds.add('reference')
  }
  return kinds.size >= 2
}

// FNV-1a 64-bit. Stable across runs and platforms without a crypto dependency.
export function taskHash(text: string) {
  let hash = 0xcbf29ce484222325n
  for (const char of text) {
    hash ^= BigInt(char.codePointAt(0)!)
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return hash.toString(16).padStart(16, '0')
}
