import { z } from 'zod'

// How this class wants work written down: its notation, constants, rounding and
// preferred methods. It is convention, never a claim about the learner, and the
// teacher only proposes entries the learner confirms.

// The one source of every ceiling and field length. The schema below, the merge in
// contract.ts and the editor all read these, so the three can never disagree.
export const contractLimits = {
  // How many rows each list can hold.
  notation: 24,
  constants: 24,
  methods: 12,
  avoid: 12,
  // How long one entry may be.
  symbol: 24,
  meaning: 60,
  textbook: 60,
  constantName: 10,
  constantValue: 10,
  constantUnit: 6,
  // A method, an avoid line, an essay field or the exam sheet.
  text: 60,
  examNotes: 120,
  // Rounding is a whole number in these bounds.
  sigFigsMin: 1,
  sigFigsMax: 8,
  decimalsMin: 0,
  decimalsMax: 8,
} as const

const short = z.string().trim().min(1).max(contractLimits.text)

/** A real calendar day in YYYY-MM-DD form, rejecting impossible dates like 2026-02-30. */
export function isCalendarDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const date = Number(match[3])
  if (month < 1 || month > 12 || date < 1) return false
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!
  return date <= days
}

const examDay = z.string().refine(isCalendarDay, 'Use a real calendar date like 2026-12-20.')

export const classContract = z.strictObject({
  // "your notes write μ(x)"; ours is what the class uses, means what it is.
  notation: z
    .array(
      z.strictObject({
        ours: z.string().trim().min(1).max(contractLimits.symbol),
        means: z.string().trim().min(1).max(contractLimits.meaning),
        textbook: z.string().trim().min(1).max(contractLimits.textbook).optional(),
      }),
    )
    .max(contractLimits.notation)
    .optional(),
  // The value the class uses, such as g = 9.8. Kept as text because "9.80" and
  // "9.8" can carry different meaning to the class.
  constants: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(contractLimits.constantName),
        value: z.string().trim().min(1).max(contractLimits.constantValue),
        unit: z.string().trim().min(1).max(contractLimits.constantUnit).optional(),
      }),
    )
    .max(contractLimits.constants)
    .optional(),
  rounding: z
    .strictObject({
      sigFigs: z.int().min(contractLimits.sigFigsMin).max(contractLimits.sigFigsMax).optional(),
      decimals: z.int().min(contractLimits.decimalsMin).max(contractLimits.decimalsMax).optional(),
    })
    .optional(),
  // Preferred methods, and what this class asks the learner not to do.
  methods: z.array(short).max(contractLimits.methods).optional(),
  avoid: z.array(short).max(contractLimits.avoid).optional(),
  essay: z
    .strictObject({
      frame: z.string().trim().min(1).max(contractLimits.text).optional(),
      citationStyle: z.string().trim().min(1).max(contractLimits.text).optional(),
    })
    .optional(),
  exam: z
    .strictObject({
      sheet: z.string().trim().min(1).max(contractLimits.text).optional(),
      calculator: z.boolean().optional(),
      notes: z.string().trim().min(1).max(contractLimits.examNotes).optional(),
      // Optional so subjects saved before the exam kit parse unchanged. An impossible stored
      // date degrades to absent instead of blocking the subject from opening. The Sitting
      // mode appears only while the subject has this date and items.
      date: examDay.optional().catch(undefined),
    })
    .optional(),
  updatedAt: z.int().nonnegative().optional(),
})
export type ClassContract = z.infer<typeof classContract>
// The teacher's copy: exactly the fields a turn can carry, without the bookkeeping
// timestamp. Listed one by one so the type cannot promise a field the app never sends.
export type TeacherClassContract = {
  notation?: ClassContract['notation']
  constants?: ClassContract['constants']
  rounding?: ClassContract['rounding']
  methods?: ClassContract['methods']
  avoid?: ClassContract['avoid']
  essay?: ClassContract['essay']
  exam?: ClassContract['exam']
}
