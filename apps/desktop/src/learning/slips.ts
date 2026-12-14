import type { EvidenceRecord, KeyDispute, SlipClass } from '../contracts'
import { effectiveEvidence } from './disputes'

// A slip is a mistake the local checker could name. The ledger is bookkeeping only:
// nothing here can raise or lower a level, and no teacher is asked.

export const slipLabels: Record<SlipClass, string> = {
  sign: 'Sign flipped',
  'constant-missing': 'Missing + C',
  factor: 'Off by a constant factor',
  reciprocal: 'Upside down',
  unit: 'Unit dropped or wrong',
  rounding: 'Rounded too early / wrong sig figs',
  'off-by-one': 'Off by one',
}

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

export function slipLabel(slip: SlipClass) {
  return slipLabels[slip]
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
    const group = groups.get(key) ?? { slip, label: slipLabels[slip], ...(record.topicId ? { topicId: record.topicId } : {}), attempts: [] }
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

export type SlipDismissalRule = {
  slip: SlipClass
  until: 'new-slip' | 'never'
  count: number
}

export type WatchForDraft = {
  slip: SlipClass
  // The watch-for note this draft would become, worded for the class.
  text: string
  count: number
  attempts: SlipAttempt[]
}

export const slipDraftThreshold = 3

// Three effective slips of one class propose a watch-for draft with the attempts linked.
// A disputed task's records never count, and a dismissal hides the draft until the class
// recurs (or for good). Drafts themselves are always derived from evidence.
export function slipDrafts(
  records: readonly EvidenceRecord[],
  disputes?: readonly KeyDispute[],
  dismissals: readonly SlipDismissalRule[] = [],
): WatchForDraft[] {
  const bySlip = new Map<SlipClass, SlipAttempt[]>()
  for (const record of slipping(records, disputes)) {
    const slip = record.slip!
    bySlip.set(slip, [...(bySlip.get(slip) ?? []), attempt(record)])
  }
  const hidden = new Map(dismissals.map((dismissal) => [dismissal.slip, dismissal]))
  const drafts: WatchForDraft[] = []
  for (const [slip, attempts] of bySlip) {
    if (attempts.length < slipDraftThreshold) continue
    const dismissal = hidden.get(slip)
    if (dismissal?.until === 'never') continue
    // "Not now" hides while the count stands; one more slip of that class brings it back.
    if (dismissal?.until === 'new-slip' && attempts.length <= dismissal.count) continue
    drafts.push({
      slip,
      text: slipWordings[slip],
      count: attempts.length,
      attempts: attempts.slice(-8),
    })
  }
  return drafts.sort((a, b) => (b.attempts.at(-1)?.at ?? 0) - (a.attempts.at(-1)?.at ?? 0))
}
