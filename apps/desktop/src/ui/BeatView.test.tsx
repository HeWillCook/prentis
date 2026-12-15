import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { beat, blankWork, type Beat } from '../contracts'
import { BeatView } from './BeatView'

// Beat work stamps touchedAt from the room's clock helper, not a raw Date.now, and merely
// opening the Beat never writes a change.

const NOW = 1_765_700_000_000

vi.mock('./clock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./clock')>()
  return {
    ...actual,
    localClock: () => ({ now: NOW, day: '2026-12-14', id: () => 'test-id' }),
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

function tool(): Beat {
  return beat.parse({
    kind: 'beat',
    version: 1,
    title: 'Residuals',
    archetype: 'fluency',
    stages: [
      {
        id: 'solve',
        label: 'Solve',
        blocks: [
          { kind: 'checkpoint', id: 'cp1', prompt: 'Find the residual for x = 2.', answerExpr: '1', why: 'Subtract.' },
        ],
      },
    ],
  })
}

test('opening a Beat does not stamp touchedAt', () => {
  const change = vi.fn()
  render(
    <BeatView
      identity="s1:m1"
      tool={tool()}
      work={{ ...blankWork, beat: { stage: 0 } }}
      change={change}
      ask={vi.fn()}
      onEvidence={vi.fn()}
      onEscalate={vi.fn()}
    />,
  )
  expect(screen.getByLabelText('Final answer')).toBeVisible()
  expect(change).not.toHaveBeenCalled()
})

test('a learner change in BeatView stamps touchedAt from the room clock helper', () => {
  expect(Date.now()).not.toBe(NOW)
  const change = vi.fn()
  render(
    <BeatView
      identity="s1:m1"
      tool={tool()}
      work={{ ...blankWork, beat: { stage: 0 } }}
      change={change}
      ask={vi.fn()}
      onEvidence={vi.fn()}
      onEscalate={vi.fn()}
    />,
  )
  fireEvent.change(screen.getByLabelText('Final answer'), { target: { value: '1' } })
  expect(change).toHaveBeenCalled()
  const patch = change.mock.calls.at(-1)![0] as { beat?: { touchedAt?: number; inputs?: Record<string, string> } }
  expect(patch.beat?.touchedAt).toBe(NOW)
  expect(patch.beat?.inputs).toEqual({ '0:0': '1' })
})
