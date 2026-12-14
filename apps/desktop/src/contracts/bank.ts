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

const entryTitle = z.string().trim().min(1).max(120)
const entryBody = z.string().trim().min(1).max(4000)
const gloss = z.string().trim().min(1).max(160)

export const bankSymbol = z.strictObject({
  symbol: z.string().trim().min(1).max(60),
  meaning: gloss,
})
export type BankSymbol = z.infer<typeof bankSymbol>

// Where the entry came from, in the learner's own terms: a page of an upload, a Beat's
// module, the learner typing it, or the teacher proposing it. Each kind names only what it
// actually points at, so an upload cannot lose the file it came from.
const sourceLabel = z.string().trim().min(1).max(200)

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

export const bankEntry = z.strictObject({
  id,
  kind: bankKind,
  title: entryTitle,
  // The formula, table or statement itself. LaTeX is allowed.
  body: entryBody,
  symbols: z.array(bankSymbol).max(24).optional(),
  // When this holds, and when it does not. The learner's own words.
  appliesWhen: z.string().trim().min(1).max(300).optional(),
  // "The mistake I made with this", learned from a real miss.
  mistake: z.string().trim().min(1).max(300).optional(),
  // A topic title, the same strings a subject keeps in `topics`.
  topic: z.string().trim().min(1).max(300).optional(),
  source: bankSource,
  status: z.enum(['unverified', 'confirmed']),
  by: z.enum(['teacher', 'learner']),
  createdAt: z.int().nonnegative(),
  updatedAt: z.int().nonnegative(),
  // A pack-typed entry later; absent means the core types above.
  pack: packId.optional(),
})
export type BankEntry = z.infer<typeof bankEntry>
