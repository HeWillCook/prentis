import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { beat, blankWork, type Beat, type BeatWork } from '../contracts'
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

test('passive explanation stepping and quick taps never stamp touchedAt', () => {
  const explain = beat.parse({
    kind: 'beat',
    version: 1,
    title: 'Explanations',
    archetype: 'intuition',
    stages: [
      {
        id: 'read',
        label: 'Read',
        blocks: [
          {
            kind: 'explain',
            steps: [
              { say: 'First idea.' },
              {
                say: 'Second idea.',
                ask: { prompt: 'Which is right?', choices: ['A', 'B'], answer: 'A', why: 'Because it follows.' },
              },
            ],
          },
        ],
      },
    ],
  })
  const change = vi.fn()
  const work = { ...blankWork, beat: { stage: 0 } }
  const view = render(
    <BeatView
      identity="s1:m1"
      tool={explain}
      work={work}
      change={change}
      ask={vi.fn()}
      onEvidence={vi.fn()}
      onEscalate={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  const afterStep = (change.mock.calls.at(-1)![0] as { beat: BeatWork }).beat
  expect(afterStep.explained).toEqual({ '0:0': 1 })
  expect(afterStep.touchedAt).toBeUndefined()

  view.rerender(
    <BeatView
      identity="s1:m1"
      tool={explain}
      work={{ ...work, beat: afterStep }}
      change={change}
      ask={vi.fn()}
      onEvidence={vi.fn()}
      onEscalate={vi.fn()}
    />,
  )
  const group = screen.getByRole('group', { name: 'Quick check' })
  fireEvent.click(within(group).getByRole('button', { name: 'A' }))
  const afterTap = (change.mock.calls.at(-1)![0] as { beat: BeatWork }).beat
  expect(afterTap.taps).toEqual({ '0:0:1': 'A' })
  expect(afterTap.touchedAt).toBeUndefined()
})

