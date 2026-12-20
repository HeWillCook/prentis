import { z } from 'zod'
import { id } from './activity'

// An item is one serveable question: its stem, key, optional distractor reasons and type
// tag, plus where it lives in the subject. Like a review item it points at its source and
// never repeats the Beat or bank entry around it.

export const itemType = z.enum(['numeric', 'symbolic', 'rate', 'property', 'recall', 'written'])
export type ItemType = z.infer<typeof itemType>

export const itemId = z.string().min(1).max(160)

/** The discrimination log holds the newest this many records. */
export const maxDiscrimination = 500

export const itemDistractor = z.strictObject({
  value: z.string().trim().min(1).max(400),
  reason: z.string().trim().min(1).max(400),
})
export type ItemDistractor = z.infer<typeof itemDistractor>

export const itemRef = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('checkpoint'),
    thread: id,
    board: z.int().min(0).max(499),
    block: z.string().min(1).max(64),
    // 0 is the checkpoint's own prompt; 1.. are its fresh variants in order.
    variant: z.int().min(0).max(6),
    module: id.optional(),
  }),
  z.strictObject({ kind: z.literal('bank'), entry: id }),
  // A question from a practice exam the learner added (ADR 0017).
  z.strictObject({ kind: z.literal('exam'), question: id }),
])
export type ItemRef = z.infer<typeof itemRef>

export const item = z.strictObject({
  id: itemId,
  stem: z.string().trim().min(1).max(2000),
  key: z.string().trim().min(1).max(2000),
  distractors: z.array(itemDistractor).max(6).optional(),
  type: itemType,
  topic: z.string().trim().min(1).max(300).optional(),
  ref: itemRef,
})
export type Item = z.infer<typeof item>

// The discrimination log remembers which methods or items were confused, alongside the
// item that exposed the confusion. It never writes evidence or moves the path.
export const discriminationRecord = z.strictObject({
  id,
  at: z.int().nonnegative(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  item: itemId,
  ref: itemRef,
  topic: z.string().trim().min(1).max(300).optional(),
  picked: z.string().trim().min(1).max(300),
  correct: z.string().trim().min(1).max(300),
})
export type DiscriminationRecord = z.infer<typeof discriminationRecord>
