import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { beat, blankWork, type Beat, type Work } from '../contracts'
import { BeatView, type BeatEvidenceEvent } from './BeatView'

const steps = [
  { how: 'Find the predicted value first.', why: 'The residual compares with that value.' },
  { how: 'Subtract predicted from observed.', why: 'The order fixes the sign.' },
  { how: 'State the residual with its sign.', why: 'A sign flip changes what it means.' },
] as const

function beatWithWalkthrough(): Beat {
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
          {
            kind: 'checkpoint',
            id: 'cp1',
            prompt: 'Find the residual for x = 2.',
            answerExpr: '1',
            why: 'Subtract.',
            walkthrough: { title: 'Similar residual', steps: [...steps] },
          },
        ],
      },
    ],
  })
}

function Harness({ onEvidence }: { onEvidence: (event: BeatEvidenceEvent) => void }) {
  const [work, setWork] = useState<Work>({ ...blankWork, beat: { stage: 0 } })
  return (
    <BeatView
      identity="s1:m1"
      tool={beatWithWalkthrough()}
      work={work}
      change={(patch) => setWork((prev) => ({ ...prev, ...patch }))}
      ask={vi.fn()}
      onEvidence={onEvidence}
      onEscalate={vi.fn()}
    />
  )
}

function faded() {
  return within(screen.getByRole('region', { name: 'Faded worked example' }))
}

test('faded example mounts only after the checkpoint walkthrough is requested and records no evidence', () => {
  const onEvidence = vi.fn()
  render(<Harness onEvidence={onEvidence} />)
  expect(screen.queryByRole('region', { name: 'Faded worked example' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Walk through similar/ })).toBeVisible()
  expect(onEvidence).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: /Walk through similar/ }))
  expect(screen.queryByText(steps[2].how)).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: 'Practise with fewer steps'}))
  fireEvent.click(faded().getByRole('button', { name: 'Hide last step' }))
  fireEvent.change(faded().getByLabelText('Your attempt for step 3'), {
    target: { value: 'Residual is 2 - 1 = 1.' },
  })
  fireEvent.click(faded().getByRole('button', { name: 'Compare step 3' }))
  expect(faded().getByText(steps[2].how)).toBeVisible()
  expect(onEvidence).not.toHaveBeenCalled()
})

test('a checkpoint answered after opening the walkthrough still counts walkthrough help', () => {
  const onEvidence = vi.fn()
  render(<Harness onEvidence={onEvidence} />)
  fireEvent.click(screen.getByRole('button', { name: /Walk through similar/ }))
  expect(screen.queryByText(steps[2].how)).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: 'Practise with fewer steps'}))
  fireEvent.click(faded().getByRole('button', { name: 'Hide last step' }))

  fireEvent.change(screen.getByLabelText('Final answer'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Check' }))
  expect(onEvidence).toHaveBeenCalledTimes(1)
  const event = onEvidence.mock.calls[0]![0] as BeatEvidenceEvent
  expect(event.result).toBe('match')
  expect(event.help.walkthrough).toBe(true)
  expect(event.help.hint).toBe(0)
})

test('closing the walkthrough unmounts the faded example', () => {
  render(<Harness onEvidence={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /Walk through similar/ }))
  expect(screen.queryByText(steps[2].how)).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: 'Practise with fewer steps'}))
  expect(screen.getByRole('region', { name: 'Faded worked example' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /Hide walkthrough/ }))
  expect(screen.queryByRole('region', { name: 'Faded worked example' })).not.toBeInTheDocument()
})

test('hiding the last step also removes the original walkthrough answer', () => {
  render(<Harness onEvidence={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /Walk through similar/ }))
  for (let n = 0; n < 2; n++) fireEvent.click(screen.getByRole('button', { name: /Next part/ }))
  expect(screen.getByText(steps[2].how)).toBeVisible()
  fireEvent.click(screen.getByRole('button', {name: 'Practise with fewer steps'}))
  fireEvent.click(faded().getByRole('button', {name: 'Hide last step'}))
  expect(screen.queryByText(steps[2].how)).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: 'Back to walkthrough'}))
  expect(screen.getByText(steps[2].how)).toBeVisible()
})
