import { describe, expect, it } from 'vitest'
import { beatWork } from '../contracts'
import { beatWorkFields, beatWorkPatchAdvances, touchBeatWork } from './beat'

// Beat work carries when it was last changed, so Today can lead with the Beat the learner
// was just in. Old work without a stamp still parses.

describe('Beat work timestamps', () => {
  it('accepts old Beat work without a stamp and new work with one', () => {
    expect(beatWork.parse({ stage: 0 })).toEqual({ stage: 0 })
    expect(beatWork.parse({ stage: 0, touchedAt: 1_765_000_000_000 })).toMatchObject({
      stage: 0,
      touchedAt: 1_765_000_000_000,
    })
  })

  it('stamps a change without dropping prior work or writing to its input', () => {
    const before = { stage: 0, inputs: { '0:0': '1' } }
    const after = touchBeatWork(before, 1_765_000_000_000)
    expect(after).toEqual({ stage: 0, inputs: { '0:0': '1' }, touchedAt: 1_765_000_000_000 })
    expect(before).toEqual({ stage: 0, inputs: { '0:0': '1' } })
  })


  it('stamps only the fields that count as real work, shared with today mid-way', () => {
    expect([...beatWorkFields]).toEqual([
      'stage',
      'reached',
      'completed',
      'inputs',
      'hints',
      'misses',
      'classifications',
      'predictions',
      'spotted',
      'milestoneRevealed',
      'variantIndex',
    ])
    const passive = [
      { explained: { '0:0': 1 } },
      { taps: { '0:0:1': 'A' } },
      { walkthroughOpen: { '0:0': 0 } },
      { walkthroughSeen: { '0:0': true } },
      { milestonesOpen: { '0:0': true } },
    ]
    for (const patch of passive) {
      expect(beatWorkPatchAdvances(patch as never), JSON.stringify(patch)).toBe(false)
    }
    const active = [
      { stage: 1 },
      { reached: 1 },
      { completed: { '0:0': 'clean' as const } },
      { inputs: { '0:0': '1' } },
      { hints: { '0:0': 1 } },
      { misses: { '0:0': { count: 1 } } },
      { classifications: { '0:0': {} } },
      { predictions: { '0:0': 'A' } },
      { spotted: { '0:0': 1 } },
      { milestoneRevealed: { '0:0': true } },
      { variantIndex: { '0:0': 1 } },
    ]
    for (const patch of active) {
      expect(beatWorkPatchAdvances(patch), JSON.stringify(patch)).toBe(true)
    }
  })
})
