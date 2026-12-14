import { describe, expect, it } from 'vitest'
import { beatBlockKey, nextCheckpointBlock } from '../src/app'
import { activity, type Beat, type BeatWork } from '../src/contracts'

// Two checkpoints in the first stage, one in the second, and a read-through stage with none.
const parsed = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Residuals by hand',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        { kind: 'checkpoint', id: 'a', prompt: 'Compute the MSE.', answerExpr: '42', why: 'Divide by n - p.' },
        { kind: 'checkpoint', id: 'b', prompt: 'Compute the residual.', answerExpr: '0.6', why: 'Observed minus fitted.' },
      ],
    },
    {
      id: 'again',
      label: 'Try another',
      blocks: [{ kind: 'checkpoint', id: 'c', prompt: 'Compute the slope.', answerExpr: '7', why: 'Rise over run.' }],
    },
    { id: 'read', label: 'Read', blocks: [{ kind: 'note', text: 'MSE divides the sum of squares by n - p.' }] },
  ],
})
if (parsed.kind !== 'beat') throw new Error('This fixture must be a Beat.')
const beat: Beat = parsed

// A stage that mixes a non-checkpoint question with a checkpoint, so a completed classify
// before the checkpoint must not close it.
const mixedParsed = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Classify, then compute',
  archetype: 'fluency',
  stages: [
    {
      id: 'mixed',
      label: 'Mixed',
      blocks: [
        {
          kind: 'classify',
          prompt: 'Classify each item.',
          categories: ['A', 'B'],
          items: [{ id: 'i1', text: 'one', category: 'A', cue: 'the first one' }],
        },
        { kind: 'checkpoint', id: 'mc', prompt: 'Compute it.', answerExpr: '1', why: 'It is one.' },
      ],
    },
  ],
})
if (mixedParsed.kind !== 'beat') throw new Error('This fixture must be a Beat.')
const mixed: Beat = mixedParsed

const first = beatBlockKey(0, 0)
const second = beatBlockKey(0, 1)
const later = beatBlockKey(1, 0)

const work = (over: Partial<BeatWork> = {}): BeatWork => ({ stage: 0, ...over })

describe('nextCheckpointBlock', () => {
  it('picks the current stage’s first checkpoint that has not been checked', () => {
    expect(nextCheckpointBlock(beat, work())).toBe(first)
    expect(nextCheckpointBlock(beat, work({ completed: { [first]: 'clean' } }))).toBe(second)
  })

  it('finds nothing once that stage’s checkpoints are checked', () => {
    expect(nextCheckpointBlock(beat, work({ completed: { [first]: 'clean', [second]: 'assisted' } }))).toBeUndefined()
  })

  it('never reaches back to an earlier stage’s open checkpoint', () => {
    // Stage one has a checkpoint; stage two's checkpoint is the open one for this attempt.
    expect(nextCheckpointBlock(beat, work({ stage: 1 }))).toBe(later)
    expect(nextCheckpointBlock(beat, work({ stage: 1 }))).not.toBe(first)
  })

  it('finds nothing in a stage with no checkpoint', () => {
    expect(nextCheckpointBlock(beat, work({ stage: 2 }))).toBeUndefined()
  })

  it('treats a stage past the end as the last stage and a stage below zero as the first', () => {
    expect(nextCheckpointBlock(beat, work({ stage: 9 }))).toBeUndefined()
    expect(nextCheckpointBlock(beat, work({ stage: -1 }))).toBe(first)
  })

  it('starts at the first stage when no work has been saved yet', () => {
    expect(nextCheckpointBlock(beat, undefined)).toBe(first)
  })

  it('still finds the checkpoint when a non-checkpoint block before it is completed', () => {
    // The completed classify at 0:0 is not a checkpoint, so 0:1 is still the open one.
    expect(nextCheckpointBlock(mixed, { stage: 0, completed: { [beatBlockKey(0, 0)]: 'clean' } })).toBe(
      beatBlockKey(0, 1),
    )
  })

  it('finds nothing in a practice copy, even with a checkpoint open', () => {
    expect(nextCheckpointBlock(beat, work(), { practice: true })).toBeUndefined()
    expect(nextCheckpointBlock(beat, work({ stage: 1 }), { practice: true })).toBeUndefined()
  })
})
