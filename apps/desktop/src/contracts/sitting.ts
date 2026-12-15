import { z } from 'zod'
import { id } from './activity'
import { itemId, itemType } from './items'
import { slipClass } from './memory'

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

// How the sitting's clock runs. The learner chooses timing explicitly: an untimed sitting
// is the default, and a timed sitting has a fixed limit the caller passes in.
export const sittingTiming = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('untimed') }),
  z.strictObject({ mode: z.literal('timed'), minutes: z.int().min(1).max(600) }),
])
export type SittingTiming = z.infer<typeof sittingTiming>

export const sittingStatus = z.enum(['active', 'submitted', 'incomplete'])
export type SittingStatus = z.infer<typeof sittingStatus>

export const sittingAnswer = z.strictObject({
  input: z.string().max(8000),
  at: z.int().nonnegative(),
})
export type SittingAnswer = z.infer<typeof sittingAnswer>

export const sittingResult = z.strictObject({
  itemId,
  input: z.string().max(8000),
  at: z.int().nonnegative(),
  answered: z.boolean(),
  judged: z.boolean(),
  correct: z.boolean().optional(),
  keyed: z.boolean(),
  seen: z.boolean(),
  slip: slipClass.optional(),
})
export type SittingResult = z.infer<typeof sittingResult>

export const blindAnswer = z.strictObject({
  input: z.string().max(8000),
  at: z.int().nonnegative(),
})
export type BlindAnswer = z.infer<typeof blindAnswer>

// A miss tag has two closed axes: the item's own type tag, and why it was missed.
export const missCauses = ['misread', 'method-choice', 'slip', 'timing', 'content-gap'] as const
export const missCause = z.enum(missCauses)
export type MissCause = z.infer<typeof missCause>

export const missTag = z.strictObject({
  itemId,
  type: itemType,
  cause: missCause,
  at: z.int().nonnegative(),
  day,
})
export type MissTag = z.infer<typeof missTag>

export const wrapperPaces = ['ran-out', 'rushed', 'steady', 'early'] as const
export const wrapperPace = z.enum(wrapperPaces)
export type WrapperPace = z.infer<typeof wrapperPace>

export const wrapperFocuses = [...missCauses, 'none'] as const
export const wrapperFocus = z.enum(wrapperFocuses)
export type WrapperFocus = z.infer<typeof wrapperFocus>

export const wrapperWhens = ['tomorrow', 'in-three-days'] as const
export const wrapperWhen = z.enum(wrapperWhens)
export type WrapperWhen = z.infer<typeof wrapperWhen>

// The three post-sitting wrapper answers. They adjust the next review day through the
// existing review ladder and never touch evidence, a path level or mastery.
export const wrapperAnswers = z.strictObject({
  pace: wrapperPace,
  focus: wrapperFocus,
  when: wrapperWhen,
})
export type WrapperAnswers = z.infer<typeof wrapperAnswers>

export const sittingRun = z
  .strictObject({
    id,
    startedAt: z.int().nonnegative(),
    day,
    status: sittingStatus,
    endedAt: z.int().nonnegative().optional(),
    timing: sittingTiming,
    // The clock is hidden by default and shown only when the learner asks for it.
    clockVisible: z.boolean(),
    itemIds: z.array(itemId).min(1).max(200).refine((ids) => new Set(ids).size === ids.length),
    answers: z.record(itemId, sittingAnswer).optional(),
    flags: z.array(itemId).max(200).optional(),
    results: z.record(itemId, sittingResult).optional(),
    blind: z.record(itemId, blindAnswer).optional(),
    misses: z.array(missTag).max(200).optional(),
    wrapper: wrapperAnswers.optional(),
  })
  .refine((run) => run.status === 'active' || run.endedAt !== undefined)
  .refine((run) => run.endedAt === undefined || run.endedAt >= run.startedAt)
export type SittingRun = z.infer<typeof sittingRun>
