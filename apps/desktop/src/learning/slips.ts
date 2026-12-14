import { slipLabels, type EvidenceRecord, type KeyDispute, type SlipClass, type SlipDismissal } from '../contracts'
import { effectiveEvidence } from './disputes'

// A slip is a mistake the local checker could name. The ledger is bookkeeping only:
// nothing here can raise or lower a level, and no teacher is asked.

// The label map lives in contracts so the checker and the ledger cannot drift apart.
export { slipLabel, slipLabels } from '../contracts'

// A watch-for note describes the work, never the learner (survey rule 4).
export const slipWordings: Record<SlipClass, string> = {
  sign: 'Watch for: sign flips when moving terms across =',
  'constant-missing': 'Watch for: a missing + C after integrating',
  factor: 'Watch for: dropped or extra constant factors',
  reciprocal: 'Watch for: fractions turned upside down',
  unit: 'Watch for: dropped or wrong units',
  rounding: 'Watch for: rounding too early or the wrong significant figures',
  'off-by-one': 'Watch for: an off-by-one count, such as degrees of freedom',
}

export type SlipAttempt = {
  id: string
  task: string
  topicId?: string
  day: string
  at: number
  step: number
}

export type SlipTotal = {
  slip: SlipClass
  label: string
  count: number
  attempts: SlipAttempt[]
}

export type SlipGroup = {
  slip: SlipClass
  label: string
  topicId?: string
  attempts: SlipAttempt[]
}

export type SlipLedger = {
  // Per class and topic, each with the attempts that made it.
  groups: SlipGroup[]
  // Per class across the subject, for a compact count beside the name.
  totals: SlipTotal[]
}

function attempt(record: EvidenceRecord): SlipAttempt {
  return {
    id: record.id,
    task: record.task,
    ...(record.topicId ? { topicId: record.topicId } : {}),
    day: record.day,
    at: record.at,
    step: record.step,
  }
}

function slipping(records: readonly EvidenceRecord[], disputes?: readonly KeyDispute[]) {
  return effectiveEvidence(records, disputes)
    .filter((record) => !!record.slip)
    .sort((a, b) => a.at - b.at)
}

export function slipLedger(records: readonly EvidenceRecord[], disputes?: readonly KeyDispute[]): SlipLedger {
  const groups = new Map<string, SlipGroup>()
  const totals = new Map<SlipClass, SlipTotal>()
  for (const record of slipping(records, disputes)) {
    const slip = record.slip!
    const item = attempt(record)
    const key = slip + '|' + (record.topicId ?? '')
    const group = groups.get(key) ?? {
      slip,
      label: slipLabels[slip],
      ...(record.topicId ? { topicId: record.topicId } : {}),
      attempts: [],
    }
    group.attempts.push(item)
    groups.set(key, group)
    const total = totals.get(slip) ?? { slip, label: slipLabels[slip], count: 0, attempts: [] }
    total.count++
    total.attempts.push(item)
    totals.set(slip, total)
  }
  return {
    groups: [...groups.values()],
    totals: [...totals.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  }
}

export type SlipDismissalRule = SlipDismissal

export type WatchForDraft = {
  slip: SlipClass
  // The watch-for note this draft would become, worded for the class.
  text: string
  count: number
  attempts: SlipAttempt[]
}

export const slipDraftThreshold = 3

// A later slip than the one the learner had seen when they said "Not now". The id is exact;
// a record a dispute removed no longer counts, so the time it was seen is the fallback.
function slippedAgain(attempts: readonly SlipAttempt[], last: NonNullable<SlipDismissal['last']>) {
  const index = attempts.findIndex((item) => item.id === last.id)
  if (index >= 0) return attempts.length > index + 1
  return attempts.some((item) => item.at > last.at)
}

// Three effective slips of one class propose a watch-for draft with the attempts linked.
// Repeated presses on one unchanged answer are one task seen with that slip, not three, so
// the threshold and the draft's count are distinct tasks; the linked attempt for a task is
// its latest. A disputed task's records never count, and a dismissal hides the draft until
// the class recurs (or for good). Drafts themselves are always derived from evidence.
export function slipDrafts(
  records: readonly EvidenceRecord[],
  disputes?: readonly KeyDispute[],
  dismissals: readonly SlipDismissal[] = [],
): WatchForDraft[] {
  const bySlip = new Map<SlipClass, Map<string, SlipAttempt>>()
  for (const record of slipping(records, disputes)) {
    const slip = record.slip!
    const tasks = bySlip.get(slip) ?? new Map<string, SlipAttempt>()
    // The evidence is in time order, so the later record for a task replaces the earlier one.
    tasks.set(record.task, attempt(record))
    bySlip.set(slip, tasks)
  }
  const hidden = new Map(dismissals.map((dismissal) => [dismissal.slip, dismissal]))
  const drafts: WatchForDraft[] = []
  for (const [slip, tasks] of bySlip) {
    const attempts = [...tasks.values()].sort((left, right) => left.at - right.at)
    if (attempts.length < slipDraftThreshold) continue
    const dismissal = hidden.get(slip)
    if (dismissal?.until === 'never') continue
    // "Not now" hides the draft until one more slip of that class lands; older dismissals
    // that stored only a count keep their old meaning.
    if (dismissal?.until === 'new-slip') {
      const seen = dismissal.last ? slippedAgain(attempts, dismissal.last) : attempts.length > dismissal.count
      if (!seen) continue
    }
    drafts.push({
      slip,
      text: slipWordings[slip],
      count: attempts.length,
      attempts: attempts.slice(-8),
    })
  }
  return drafts.sort((a, b) => (b.attempts.at(-1)?.at ?? 0) - (a.attempts.at(-1)?.at ?? 0))
}
