import { describe, expect, it } from 'vitest'
import { beatBlockKey, openCheckpointBlock } from '../src/app'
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

const first = beatBlockKey(0, 0)
const second = beatBlockKey(0, 1)
const later = beatBlockKey(1, 0)

const work = (over: Partial<BeatWork> = {}): BeatWork => ({ stage: 0, ...over })

describe('openCheckpointBlock', () => {
  it('picks the current stage’s first checkpoint that has not been checked', () => {
    expect(openCheckpointBlock(beat, work())).toBe(first)
    expect(openCheckpointBlock(beat, work({ completed: { [first]: 'clean' } }))).toBe(second)
  })

  it('finds nothing once that stage’s checkpoints are checked', () => {
    expect(openCheckpointBlock(beat, work({ completed: { [first]: 'clean', [second]: 'assisted' } }))).toBeUndefined()
  })

  it('never reaches back to an earlier stage’s open checkpoint', () => {
    // Stage one has a checkpoint; stage two's checkpoint is the open one for this attempt.
    expect(openCheckpointBlock(beat, work({ stage: 1 }))).toBe(later)
    expect(openCheckpointBlock(beat, work({ stage: 1 }))).not.toBe(first)
  })

  it('finds nothing in a stage with no checkpoint', () => {
    expect(openCheckpointBlock(beat, work({ stage: 2 }))).toBeUndefined()
  })

  it('finds nothing in a practice copy, even with a checkpoint open', () => {
    expect(openCheckpointBlock(beat, work(), true)).toBeUndefined()
    expect(openCheckpointBlock(beat, work({ stage: 1 }), true)).toBeUndefined()
  })
})
