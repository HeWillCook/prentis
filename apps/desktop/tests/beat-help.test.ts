import { describe, expect, it } from 'vitest'
import {
  beatBlockHelp,
  beatBlockKey,
  beatHelpUsed,
  beatMilestoneKey,
  freshBeatVariant as freshBeatVariantResult,
  nextBeatHint as nextBeatHintResult,
  nextMilestoneHint as nextMilestoneHintResult,
  outsideSitting,
} from '../src/app'
import { beatWork, type BeatWork, type CheckpointBlock } from '../src/contracts'

// One checkpoint with two surface hints, a milestone with its own hints, and two fresh variants.
const checkpoint: CheckpointBlock = {
  kind: 'checkpoint',
  prompt: 'Solve y = ?',
  answerExpr: 'x',
  why: 'Move the term first.',
  hints: ['Look at the characteristic equation.', 'Repeated roots need a t factor.'],
  milestones: [
    {
      label: 'Repeated root',
      ask: 'Solve r^2 + 2r + 1 = 0',
      answerExpr: '-1',
      why: 'It factors as (r + 1)^2.',
      hints: ['Check the discriminant.', 'The root repeats.'],
    },
  ],
  variants: [
    { prompt: 'Fresh one', answerExpr: '2x', why: 'Variant why one.', hints: ['Variant hint one.'] },
    { prompt: 'Fresh two', answerExpr: '3x', why: 'Variant why two.' },
  ],
}

const nextBeatHint = (
  bw: BeatWork,
  key: string,
  hintCount: number,
  available: number,
  answered: boolean,
) => nextBeatHintResult(bw, key, hintCount, available, answered, outsideSitting).patch ?? null
const nextMilestoneHint = (
  bw: BeatWork,
  key: string,
  hintCount: number,
  available: number,
  answered: boolean,
) => nextMilestoneHintResult(bw, key, hintCount, available, answered, outsideSitting).patch ?? null
const freshBeatVariant = (
  block: CheckpointBlock,
  bw: BeatWork,
  key: string,
  stage: number,
) => freshBeatVariantResult(block, bw, key, stage, outsideSitting).patch ?? null

const key = beatBlockKey(0, 0)
const milestoneKey = beatMilestoneKey(key, 0, 0)

const helped: BeatWork = {
  stage: 0,
  completed: { [key]: 'assisted', [milestoneKey]: 'clean' },
  inputs: { [key]: 'e^(-t)', [milestoneKey]: '-1' },
  hints: { [key]: 2, [milestoneKey]: 1 },
  misses: { [key]: { count: 1, lastKind: 'mismatch' } },
  walkthroughOpen: { [key]: 0 },
  walkthroughSeen: { [key]: true },
  milestoneRevealed: { [key]: true },
  variantIndex: { [key]: 0 },
}

describe('hints', () => {
  it('reveals one hint at a time, up to three', () => {
    expect(nextBeatHint({ stage: 0 }, key, 0, 3, false)).toEqual({ hints: { [key]: 1 } })
    expect(nextBeatHint({ stage: 0, hints: { [key]: 1 } }, key, 1, 3, false)).toEqual({ hints: { [key]: 2 } })
    expect(nextBeatHint({ stage: 0, hints: { [key]: 2 } }, key, 2, 3, false)).toEqual({ hints: { [key]: 3 } })
  })

  it('never opens more hints than the block has, or a fourth', () => {
    expect(nextBeatHint({ stage: 0, hints: { [key]: 2 } }, key, 2, 2, false)).toBeNull()
    expect(nextBeatHint({ stage: 0 }, key, 0, 1, false)).toEqual({ hints: { [key]: 1 } })
    expect(nextBeatHint({ stage: 0, hints: { [key]: 3 } }, key, 3, 3, false)).toBeNull()
  })

  it('gives no hint once the attempt is settled, so a later check cannot read as unaided', () => {
    expect(nextBeatHint({ stage: 0 }, key, 0, 2, true)).toBeNull()
    expect(nextBeatHint(helped, key, 2, 2, true)).toBeNull()
  })

  it('keeps milestone hints namespaced by variant', () => {
    expect(beatMilestoneKey(key, 0, 0)).toBe(`${key}:v0:m0`)
    expect(beatMilestoneKey(key, 1, 0)).not.toBe(beatMilestoneKey(key, 0, 0))
    expect(nextMilestoneHint({ stage: 0 }, beatMilestoneKey(key, 1, 0), 0, 2, false)).toEqual({
      hints: { [`${key}:v1:m0`]: 1 },
    })
  })

  it('gives no milestone hint once that step is settled or the block is answered', () => {
    expect(nextMilestoneHint({ stage: 0 }, milestoneKey, 0, 2, true)).toBeNull()
    expect(nextMilestoneHint(helped, milestoneKey, 1, 2, false)).toEqual({
      hints: { [key]: 2, [milestoneKey]: 2 },
    })
    expect(nextMilestoneHint(helped, milestoneKey, 2, 2, false)).toBeNull()
  })
})

describe('fresh variants', () => {
  it('moves to the next variant with no answer, hints or misses carried over', () => {
    const patch = freshBeatVariant(checkpoint, helped, key, 1)
    expect(patch).not.toBeNull()
    expect(patch!.variantIndex).toEqual({ [key]: 1 })
    expect(patch!.completed).toEqual({ [milestoneKey]: 'clean' })
    expect(patch!.inputs).toEqual({ [key]: '', [milestoneKey]: '-1' })
    expect(patch!.hints).toEqual({ [key]: 0, [milestoneKey]: 1 })
    expect(patch!.misses).toEqual({})
    expect(patch!.walkthroughOpen).toEqual({})
    expect(patch!.walkthroughSeen).toEqual({})
    expect(patch!.milestoneRevealed).toEqual({})
    expect(patch!.stage).toBe(1)
  })

  it('starts the fresh variant with no milestone hints of its own', () => {
    const patch = freshBeatVariant(checkpoint, helped, key, 1)!
    expect(patch.hints![beatMilestoneKey(key, 1, 0)]).toBeUndefined()
    expect(patch.hints![beatMilestoneKey(key, 0, 0)]).toBe(1)
  })

  it('returns nothing when the variants are used up', () => {
    expect(freshBeatVariant(checkpoint, { ...helped, variantIndex: { [key]: 2 } }, key, 1)).toBeNull()
    expect(freshBeatVariant(checkpoint, { ...helped, variantIndex: { [key]: 1 } }, key, 1)!.variantIndex).toEqual({
      [key]: 2,
    })
    expect(freshBeatVariant({ ...checkpoint, variants: undefined }, helped, key, 1)).toBeNull()
  })

  it('returns nothing for an attempt that is still unaided or unfinished', () => {
    expect(freshBeatVariant(checkpoint, { stage: 0, variantIndex: { [key]: 0 } }, key, 0)).toBeNull()
    expect(freshBeatVariant(checkpoint, { ...helped, completed: { [key]: 'clean' } }, key, 1)).toBeNull()
    expect(freshBeatVariant(checkpoint, { ...helped, completed: {} }, key, 1)).toBeNull()
  })

  it('also starts from a revealed answer', () => {
    const patch = freshBeatVariant(checkpoint, { ...helped, completed: { [key]: 'revealed' } }, key, 2)
    expect(patch!.variantIndex).toEqual({ [key]: 1 })
    expect(patch!.completed).toEqual({})
  })
})

describe('variant index', () => {
  const sixVariants: CheckpointBlock = {
    ...checkpoint,
    variants: [0, 1, 2, 3, 4, 5].map((n) => ({
      prompt: `Variant ${n}`,
      answerExpr: `${n + 2}x`,
      why: `Variant why ${n}.`,
    })),
  }

  it('lets a six-variant checkpoint advance to its last variant and still be valid BeatWork', () => {
    const patch = freshBeatVariant(sixVariants, { ...helped, variantIndex: { [key]: 5 } }, key, 0)
    expect(patch!.variantIndex).toEqual({ [key]: 6 })
    expect(beatWork.safeParse({ ...helped, ...patch }).success).toBe(true)
  })

  it('still reads stored BeatWork written under the old cap', () => {
    expect(beatWork.safeParse({ stage: 0, variantIndex: { [key]: 4 } }).success).toBe(true)
  })
})

describe('beatHelpUsed', () => {
  it('is false only when the whole attempt was unaided', () => {
    expect(beatHelpUsed({ hint: 0, walkthrough: false, visual: false, reference: false, revealed: false })).toBe(false)
    expect(beatHelpUsed({ hint: 1, walkthrough: false, visual: false, reference: false, revealed: false })).toBe(true)
    expect(beatHelpUsed({ hint: 0, walkthrough: true, visual: false, reference: false, revealed: false })).toBe(true)
    expect(beatHelpUsed({ hint: 0, walkthrough: false, visual: true, reference: false, revealed: false })).toBe(true)
    expect(beatHelpUsed({ hint: 0, walkthrough: false, visual: false, reference: true, revealed: false })).toBe(true)
    expect(beatHelpUsed({ hint: 0, walkthrough: false, visual: false, reference: false, revealed: true })).toBe(true)
  })
})

describe('beatBlockHelp', () => {
  it('carries a bank lookup as reference help and nothing else', () => {
    const help = beatBlockHelp({ stage: 0 }, key, { teacherHelp: { reference: true } })
    expect(help).toEqual({ hint: 0, walkthrough: false, visual: false, reference: true, revealed: false })
    expect(beatHelpUsed(help)).toBe(true)
    expect(beatBlockHelp({ stage: 0 }, key).reference).toBe(false)
  })
})

describe('inputs', () => {
  it('never mutates the BeatWork it was given', () => {
    const before = JSON.stringify(helped)
    const hint = nextBeatHint(helped, key, 2, 3, false)
    const step = nextMilestoneHint(helped, milestoneKey, 1, 3, false)
    const fresh = freshBeatVariant(checkpoint, helped, key, 1)
    expect(JSON.stringify(helped)).toBe(before)
    expect(hint!.hints).not.toBe(helped.hints)
    expect(step!.hints).not.toBe(helped.hints)
    expect(fresh!.hints).not.toBe(helped.hints)
    expect(fresh!.variantIndex).not.toBe(helped.variantIndex)
    expect(fresh!.completed).not.toBe(helped.completed)
  })
})
