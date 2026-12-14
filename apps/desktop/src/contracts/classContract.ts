import { z } from 'zod'

// How this class wants work written down: its notation, constants, rounding and
// preferred methods. It is convention, never a claim about the learner, and the
// teacher only proposes entries the learner confirms.
const short = z.string().trim().min(1).max(60)

export const classContract = z.strictObject({
  // "your notes write μ(x)"; ours is what the class uses, means what it is.
  notation: z
    .array(
      z.strictObject({
        ours: z.string().trim().min(1).max(24),
        means: z.string().trim().min(1).max(60),
        textbook: z.string().trim().min(1).max(60).optional(),
      }),
    )
    .max(24)
    .optional(),
  // The value the class uses, such as g = 9.8. Kept as text because "9.80" and
  // "9.8" can carry different meaning to the class.
  constants: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(10),
        value: z.string().trim().min(1).max(10),
        unit: z.string().trim().min(1).max(6).optional(),
      }),
    )
    .max(24)
    .optional(),
  rounding: z
    .strictObject({
      sigFigs: z.int().min(1).max(8).optional(),
      decimals: z.int().min(0).max(8).optional(),
    })
    .optional(),
  // Preferred methods, and what this class asks the learner not to do.
  methods: z.array(short).max(12).optional(),
  avoid: z.array(short).max(12).optional(),
  essay: z
    .strictObject({
      frame: z.string().trim().min(1).max(60).optional(),
      citationStyle: z.string().trim().min(1).max(60).optional(),
    })
    .optional(),
  exam: z
    .strictObject({
      sheet: z.string().trim().min(1).max(60).optional(),
      calculator: z.boolean().optional(),
      notes: z.string().trim().min(1).max(120).optional(),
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
