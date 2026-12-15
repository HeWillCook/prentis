import { z } from 'zod'
import { id } from './activity'
import { itemId, itemType } from './items'
import { slipClass } from './memory'

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

/** A sitting holds at most this many items, bounded by the subject schema. */
export const maxSittingItems = 200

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
  // The served item's prompt or key changed after the sitting started, so submit refused
  // to judge it. No evidence is written for a changed item.
  changed: z.boolean().optional(),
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

const servedItemHash = z.string().regex(/^[0-9a-f]{16}$/)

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
    itemIds: z
      .array(itemId)
      .min(1)
      .max(maxSittingItems)
      .refine((ids) => new Set(ids).size === ids.length),
    // A bounded hash of each served item's full checker spec at start, so submit refuses
    // to judge content or checking rules that changed while the sitting ran.
    served: z.record(itemId, servedItemHash).optional(),
    answers: z.record(itemId, sittingAnswer).optional(),
    flags: z.array(itemId).max(maxSittingItems).optional(),
    results: z.record(itemId, sittingResult).optional(),
    blind: z.record(itemId, blindAnswer).optional(),
    misses: z.array(missTag).max(maxSittingItems).optional(),
    wrapper: wrapperAnswers.optional(),
  })
  .superRefine((run, ctx) => {
    const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })
    const inItems = (key: string) => run.itemIds.includes(key)
    for (const field of ['served', 'answers', 'results', 'blind'] as const) {
      const record = run[field] as Record<string, unknown> | undefined
      const keys = record ? Object.keys(record) : []
      if (keys.length > maxSittingItems || !keys.every(inItems)) bad([field], 'Bad items.')
    }
    if (run.served && !run.itemIds.every((id) => Object.hasOwn(run.served!, id))) {
      bad(['served'], 'Missing served item.')
    }
    for (const [key, value] of Object.entries(run.results ?? {})) {
      if (value.itemId !== key) bad(['results', key], 'Bad result.')
    }
    if (run.flags && (new Set(run.flags).size !== run.flags.length || !run.flags.every(inItems)))
      bad(['flags'], 'Bad flags.')
    if (
      run.misses &&
      (new Set(run.misses.map((miss) => miss.itemId)).size !== run.misses.length ||
        !run.misses.every((miss) => inItems(miss.itemId)))
    )
      bad(['misses'], 'Bad misses.')
  })
  .refine((run) => run.status === 'active' || run.endedAt !== undefined)
  .refine((run) => run.endedAt === undefined || run.endedAt >= run.startedAt)
export type SittingRun = z.infer<typeof sittingRun>
