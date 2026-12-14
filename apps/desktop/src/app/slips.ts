import { slipDrafts, slipLedger, type SlipDismissalRule, type SlipLedger, type WatchForDraft } from '../learning'
import type { Subject } from '../contracts'
import { applyStruggles, type Clock } from './memory'

// The mistake ledger and its watch-for drafts, as the subject sees them. Disputed tasks
// are excluded by the learning rules; these functions only read and record.

export type { WatchForDraft } from '../learning'

export function slipLedgerOf(data: Subject): SlipLedger {
  return slipLedger(data.evidence ?? [], data.keyDisputes)
}

// A draft is a proposal, not a note. The learner has already answered this one if it
// became a watch-for note (active, resolved or dismissed), or hid it in `slipDismissals`.
export function slipDraftFor(data: Subject): WatchForDraft | undefined {
  const noted = new Set((data.struggles ?? []).map((struggle) => struggle.text))
  const dismissals: SlipDismissalRule[] = data.slipDismissals ?? []
  return slipDrafts(data.evidence ?? [], data.keyDisputes, dismissals).find((draft) => !noted.has(draft.text))
}

// Keeping a draft takes the existing watch-for path: a normal note citing the attempts,
// with a SavedChange and Undo. Nothing here contacts the teacher.
export function keepSlipDraft(data: Subject, draft: WatchForDraft, clock: Clock) {
  const evidence = draft.attempts.slice(-8).map((attempt) => attempt.id)
  const topicId = draft.attempts.at(-1)?.topicId
  return applyStruggles(
    data,
    { add: [{ text: draft.text, ...(topicId ? { topicId } : {}), evidence }] },
    clock,
  )
}

// One entry per slip class: a later answer replaces an earlier one.
function dismiss(data: Subject, draft: WatchForDraft, until: SlipDismissalRule['until']): Subject {
  const rest = (data.slipDismissals ?? []).filter((entry) => entry.slip !== draft.slip)
  return { ...data, slipDismissals: [...rest, { slip: draft.slip, until, count: draft.count }] }
}

// Hidden until one more slip of the class brings the draft back.
export function notNowSlipDraft(data: Subject, draft: WatchForDraft) {
  return dismiss(data, draft, 'new-slip')
}

// The class is never proposed again.
export function neverSuggestSlip(data: Subject, draft: WatchForDraft) {
  return dismiss(data, draft, 'never')
}
