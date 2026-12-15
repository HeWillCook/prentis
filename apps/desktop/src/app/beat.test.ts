import { describe, expect, it } from 'vitest'
import { beatWork } from '../contracts'
import { touchBeatWork } from './beat'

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
})
