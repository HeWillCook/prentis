import { z } from 'zod'
import { id } from './activity'

// App-owned record of what the learner did at a checked step. Teacher output
// never writes these; it can only cite them.
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const board = z.int().min(0).max(499)
const step = z.int().min(0).max(30)

// A named mistake the local checker was confident about. A small, closed set so a
// repeated class can propose a watch-for draft; it never changes a level.
export const slipClass = z.enum([
  'sign',
  'constant-missing',
  'factor',
  'reciprocal',
  'unit',
  'rounding',
  'off-by-one',
])
export type SlipClass = z.infer<typeof slipClass>

// The one line the app shows for a named slip. It lives in contracts so the checker, the
// ledger and the checkpoint all read the same words without any one module owning copy.
export const slipLabels: Record<SlipClass, string> = {
  sign: 'Sign flipped',
  'constant-missing': 'Missing + C',
  factor: 'Off by a constant factor',
  reciprocal: 'Upside down',
  unit: 'Unit dropped or wrong',
  rounding: 'Rounded too early / wrong sig figs',
  'off-by-one': 'Off by one',
}

export function slipLabel(slip: SlipClass) {
  return slipLabels[slip]
}

const evidence = z.strictObject({
  id,
  thread: id,
  at: z.int().nonnegative(),
  day,
  topicId: id.optional(),
  board,
  step,
  task: z.string().regex(/^[0-9a-f]{16}$/),
  result: z.enum(['match', 'mismatch', 'continue', 'retry', 'revealed', 'parked']),
  keyed: z.boolean(),
  // A diagnosed slip, when the checker could tell. Absent otherwise; never derived from help.
  slip: slipClass.optional(),
  help: z.strictObject({
    hint: z.int().min(0).max(3),
    walkthrough: z.boolean(),
    visual: z.boolean(),
    revealed: z.boolean(),
    // A bank entry read during the attempt. Absent in records made before it existed;
    // absent means no reference was consulted.
    reference: z.boolean().optional(),
  }),
  // The retention claim, not another help flag: a clean key match on a fresh variant at
  // least seven days after the last success on the same item. Absent means an ordinary
  // attempt; a recall prompt with no fresh variant can never set it.
  retention: z.boolean().optional(),
  // A sitting result, answered under exam conditions. Absent on every ordinary attempt.
  conditions: z.literal('exam').optional(),
  sitting: id.optional(),
})

// A slip names what a wrong answer got wrong, so it belongs only to a mismatch. Retention
// belongs only to a clean match: an attempt that saw a hint, walkthrough, visual, reference
// or the answer is never one. Data written before these rules (or by another version) still
// loads: a stray slip or retention flag is dropped, never the subject.
const cleanHelp = (help: z.infer<typeof evidence>['help']) =>
  help.hint === 0 && !help.walkthrough && !help.visual && !help.reference && !help.revealed
export const evidenceRecord = evidence.transform((record) => {
  const { slip, retention, ...rest } = record
  return {
    ...rest,
    ...(slip && record.result === 'mismatch' ? { slip } : {}),
    ...(retention && record.result === 'match' && cleanHelp(record.help) ? { retention } : {}),
  }
})
export type EvidenceRecord = z.infer<typeof evidenceRecord>

// A learner's claim that a teacher-written key is wrong. While it is open the
// task's evidence is frozen; a correction supersedes the records made before it.
export const keyDispute = z
  .strictObject({
    id,
    task: z.string().regex(/^[0-9a-f]{16}$/),
    at: z.int().nonnegative(),
    day,
    note: z.string().trim().min(1).max(300).optional(),
    resolution: z
      .strictObject({
        at: z.int().nonnegative(),
        by: z.enum(['learner', 'teacher']),
        outcome: z.enum(['key-corrected', 'key-stands']),
      })
      .optional(),
  })
  // A settlement cannot precede the claim it settles.
  .refine((d) => !d.resolution || d.resolution.at >= d.at)
export type KeyDispute = z.infer<typeof keyDispute>

export const pendingHelp = z.strictObject({
  thread: id,
  board,
  step,
  hint: z.int().min(0).max(3),
  walkthrough: z.boolean(),
  visual: z.boolean(),
  // A bank lookup; absent on help recorded before it existed.
  reference: z.boolean().optional(),
  // The Beat block the lookup was read in, so the reference stays with that attempt
  // and never helps every later checkpoint in the same Beat. Absent for board-wide help.
  block: z.string().min(1).max(64).optional(),
})
export type PendingHelp = z.infer<typeof pendingHelp>

export const overview = z.strictObject({
  kind: z.enum(['exam', 'test', 'course', 'skill', 'interest']),
  title: z.string().trim().min(1).max(120),
  dates: z.array(z.strictObject({ label: z.string().trim().min(1).max(60), date: day })).max(6),
  measures: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(60),
        target: z.string().trim().max(20).optional(),
        best: z.string().trim().max(20).optional(),
      }),
    )
    .max(12),
  materials: z.array(z.strictObject({ label: z.string().trim().min(1).max(80), have: z.boolean() })).max(16),
  notes: z.string().trim().max(400).optional(),
})
export type Overview = z.infer<typeof overview>
export const overviewPatch = overview.partial()
export type OverviewPatch = z.infer<typeof overviewPatch>

const struggleText = z.string().trim().min(1).max(200)
export const struggle = z.strictObject({
  id,
  text: struggleText,
  topicId: id.optional(),
  evidence: z.array(id).min(1).max(8),
  status: z.enum(['active', 'resolved', 'dismissed']),
})
export type Struggle = z.infer<typeof struggle>
export const strugglePatch = z.strictObject({
  add: z
    .array(z.strictObject({ text: struggleText, topicId: id.optional(), evidence: z.array(id).min(1).max(8) }))
    .max(3)
    .optional(),
  resolve: z.array(id).max(12).optional(),
})
export type StrugglePatch = z.infer<typeof strugglePatch>

// How the learner answered a watch-for draft. Drafts themselves are derived from evidence;
// only this small list is stored. "new-slip" hides a draft until that class recurs.
export const slipDismissal = z.strictObject({
  slip: slipClass,
  until: z.enum(['new-slip', 'never']),
  count: z.int().min(0).max(1000),
  // The last attempt the learner had seen when they answered. A later attempt is a new slip;
  // a count alone breaks once a dispute removes a record. Absent on dismissals made before it.
  last: z.strictObject({ id, at: z.int().nonnegative() }).optional(),
})
export type SlipDismissal = z.infer<typeof slipDismissal>

const reason = z.string().trim().min(1).max(160)
export const parked = z.strictObject({
  id,
  thread: id,
  board,
  step,
  topicId: id.optional(),
  reason,
  returnBy: day,
})
export type Parked = z.infer<typeof parked>
export const parkRequest = z.strictObject({ reason, returnBy: day })
export type ParkRequest = z.infer<typeof parkRequest>

// Where a review item lives, compact enough to keep in a deferral and to hand a card.
// A checkpoint names its thread board and block ("stage:block" inside the Beat); `module`
// is the workspace tile that holds the same Beat when one does. A bank entry names the
// entry the recall drill serves. Nothing here repeats what the subject already stores.
export const reviewItemRef = z.union([
  z.strictObject({
    kind: z.literal('checkpoint'),
    thread: id,
    board,
    block: z.string().min(1).max(64),
    module: id.optional(),
  }),
  z.strictObject({ kind: z.literal('bank'), entry: id }),
  z.strictObject({ kind: z.literal('interview'), source: z.enum(['mock', 'leetcode']), entry: id }),
])
export type ReviewItemRef = z.infer<typeof reviewItemRef>

// Deferrals are the only review state a subject keeps. They are not evidence: "Later"
// moves an item's next appearance and nothing else, so it can never move the ladder or
// count against the learner. `item` is the review item's own id.
export const reviewDeferral = z.strictObject({ item: z.string().min(1).max(160), until: day })
export const reviewQueue = z.strictObject({ deferred: z.array(reviewDeferral).max(200) })
export type ReviewQueue = z.infer<typeof reviewQueue>

// How this learner learns, shared across subjects. Never course content.
const noteText = z.string().trim().min(1).max(160)
const noteKind = z.enum(['said', 'observed'])
const basis = z.string().trim().min(1).max(60)
export const profileNote = z.strictObject({
  id,
  text: noteText,
  kind: noteKind,
  basis: basis.optional(),
  updated: z.int().nonnegative(),
})
export type ProfileNote = z.infer<typeof profileNote>
export const learnerProfile = z.strictObject({ version: z.literal(1), notes: z.array(profileNote).max(24) })
export type LearnerProfile = z.infer<typeof learnerProfile>
export const emptyProfile: LearnerProfile = { version: 1, notes: [] }
export const profilePatch = z.strictObject({
  add: z.array(z.strictObject({ text: noteText, kind: noteKind, basis: basis.optional() })).max(3).optional(),
  remove: z.array(id).max(24).optional(),
})
export type ProfilePatch = z.infer<typeof profilePatch>
