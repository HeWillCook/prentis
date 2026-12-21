import { z } from 'zod'
import { id } from './activity'
import { packId } from './packs'

// One kept fact from a subject: a formula, constant, table, definition or rule.
// It carries where it came from and whether the learner has confirmed it.
//
// Status is a rule, not a label. An `unverified` entry is untrusted data: no checker,
// hint or answer key may use it until the learner confirms it (`app/bank.ts` exports
// `usableBankEntries` for the code that reads entries that way). The bank never records
// evidence and never moves the learning path.
export const bankKind = z.enum(['formula', 'constant', 'table', 'definition', 'rule'])
export type BankKind = z.infer<typeof bankKind>

// The fields carry the bank's own limits, exported so the teacher's proposal schema
// reuses them and the two can never drift apart: a field the bank refuses is a field
// a proposal never carries.
export const entryTitle = z.string().trim().min(1).max(120)
export const entryBody = z.string().trim().min(1).max(4000)
export const entryAppliesWhen = z.string().trim().min(1).max(300)
const gloss = z.string().trim().min(1).max(160)

// The shared pigment list formula terms use across Beats and the Bank.
export const pigment = z.enum(['mint', 'gold', 'clay', 'violet', 'ink', 'sky'])
export type Pigment = z.infer<typeof pigment>

export const bankSymbol = z.strictObject({
  symbol: z.string().trim().min(1).max(60),
  meaning: gloss,
  // The colour a Beat chose for this term. Old entries omit it and the Bank colours them
  // in order, so saved subjects still parse unchanged.
  color: pigment.optional(),
})
export type BankSymbol = z.infer<typeof bankSymbol>

// Where the entry came from, in the learner's own terms: a page of an upload, a Beat's
// module, the learner typing it, or the teacher proposing it. Each kind names only what it
// actually points at, so an upload cannot lose the file it came from.
export const sourceLabel = z.string().trim().min(1).max(200)

export const bankSource = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('upload'),
    label: sourceLabel,
    uploadId: id,
    page: z.int().positive().optional(),
  }),
  z.strictObject({
    kind: z.literal('beat'),
    label: sourceLabel,
    moduleId: id.optional(),
  }),
  z.strictObject({ kind: z.literal('learner'), label: sourceLabel }),
  z.strictObject({ kind: z.literal('teacher'), label: sourceLabel }),
])
export type BankSource = z.infer<typeof bankSource>

// The last recall drill on an entry. It only decides which entries come first next time:
// a drill is a memory aid, not evidence, and it never changes the entry's status.
export const drillOutcome = z.enum(['correct', 'wrong', 'self-correct', 'self-wrong'])
export type DrillOutcome = z.infer<typeof drillOutcome>

// The highest rung a bank drill can reach. It names the review ladder's last index, so the
// contract's bound and the scheduler's step agree.
export const maxDrillStep = 4

export const bankDrill = z.strictObject({
  at: z.int().nonnegative(),
  outcome: drillOutcome,
  // The rung the last drill reached. A clean right climbs one, any miss returns to zero, and
  // a self-marked right holds. Absent on drills recorded before the review queue, which
  // read as rung 0.
  step: z.int().min(0).max(maxDrillStep).optional(),
})
export type BankDrill = z.infer<typeof bankDrill>

export const bankEntry = z.strictObject({
  id,
  kind: bankKind,
  title: entryTitle,
  // The formula, table or statement itself. LaTeX is allowed.
  body: entryBody,
  symbols: z.array(bankSymbol).max(24).optional(),
  // When this holds, and when it does not. The learner's own words.
  appliesWhen: entryAppliesWhen.optional(),
  // "The mistake I made with this", learned from a real miss.
  mistake: z.string().trim().min(1).max(300).optional(),
  // A topic title, the same strings a subject keeps in `topics`.
  topic: z.string().trim().min(1).max(300).optional(),
  source: bankSource,
  status: z.enum(['unverified', 'confirmed']),
  by: z.enum(['teacher', 'learner']),
  createdAt: z.int().nonnegative(),
  updatedAt: z.int().nonnegative(),
  // Absent until the entry is first drilled, so old subjects parse unchanged.
  drill: bankDrill.optional(),
  // Add to bank pins the entry at the top of the one Bank module. Absent on older entries.
  pinned: z.boolean().optional(),
  // A pack-typed entry later; absent means the core types above.
  pack: packId.optional(),
})
export type BankEntry = z.infer<typeof bankEntry>
