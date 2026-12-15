import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { coursePath } from '../src/app'
import type { Entry } from '../src/app'
import { ArtifactDetail } from '../src/ui/Artifacts'
import { Shell } from '../src/ui/Shell'

let threadLoads = 0
vi.mock('../src/ui/Thread', () => {
  threadLoads++
  if (threadLoads === 1) throw new Error('The Thread chunk failed to load.')
  return { Thread: () => <div>loaded thread</div> }
})

let pdfLoads = 0
vi.mock('../src/ui/PdfReader', () => {
  pdfLoads++
  if (pdfLoads === 1) throw new Error('The PDF chunk failed to load.')
  return { PdfReader: ({ id }: { id: string }) => <div>loaded pdf {id}</div> }
})

test('a rejected Thread import shows the calm fallback and Try again re-imports it', async () => {
  const user = userEvent.setup()
  render(<Shell mode="demo" />)
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  expect(threadLoads).toBe(1)
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('loaded thread')).toBeVisible()
  expect(threadLoads).toBe(2)
})

test('a rejected PdfReader import shows the calm fallback and Try again re-imports it', async () => {
  const user = userEvent.setup()
  const topic = coursePath[0]!
  const entry: Entry = {
    name: 'Paper.pdf',
    kind: 'pdf',
    topic,
    origin: 'upload',
    artifact: {
      id: 'a1',
      version: 1,
      activityId: topic.exercise.id,
      at: 1,
      origin: 'upload',
      kind: 'pdf',
      title: 'Paper.pdf',
    },
  }
  const close = vi.fn()
  render(<ArtifactDetail entry={entry} close={close} save={vi.fn()} />)
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('This panel couldn’t open. Your work is saved.')
  expect(pdfLoads).toBe(1)
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('loaded pdf a1')).toBeVisible()
  expect(pdfLoads).toBe(2)
  expect(close).not.toHaveBeenCalled()
})
