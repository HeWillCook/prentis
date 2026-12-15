import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { changeMain, localEntry, newSubject } from '../app'
import {
  beat,
  blankWork,
  teacherModels,
  type BankEntry,
  type StudioPort,
  type Subject,
} from '../contracts'
import { StudyRoom } from './StudyRoom'

// The Beat ending's review line through the real room: it appears only when review is due,
// starts the one Practice card, and Later from that card writes no evidence.

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const dayMs = 86_400_000

function journey(): NonNullable<Subject['journey']> {
  return {
    steps: [
      { id: 'first-order', topic: 'First-order linear', task: 'Solve a first-order linear equation', minutes: 12 },
      { id: 'logistic', topic: 'Logistic growth', task: 'Model logistic growth', minutes: 15 },
    ],
    next: 'first-order',
    reason: 'Work through the course in order.',
    accepted: 0,
    archived: [],
  }
}

const tool = beat.parse({
  kind: 'beat',
  version: 1,
  title: 'Linear models',
  archetype: 'synthesis',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        { kind: 'checkpoint', id: 'cp0', prompt: 'Find the residual for x = 2.', answerExpr: '1', why: 'Subtract.' },
      ],
    },
  ],
})

function finishedBeat(): Subject {
  const base = { ...newSubject('s1', 'Differential equations'), journey: journey() }
  return changeMain(base, {
    entries: [
      {
        ...localEntry(tool),
        topicId: 'first-order',
        work: { ...blankWork, beat: { stage: 0, completed: { '0:0': 'clean' as const } } },
      },
    ],
    current: 0,
  })
}

function confirmed(updatedAt: number): BankEntry {
  return {
    id: 'b1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: updatedAt,
    updatedAt,
  }
}

function room(data: Subject) {
  let saved = data
  const save = vi.fn(async (next: Subject, revision: number) => {
    saved = next
    return revision + 1
  })
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
    save,
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview: teacher,
    teach: teacher,
    cancel: vi.fn(async () => {}),
  }
  render(
    <StudyRoom
      port={port}
      saves={new Map()}
      working={vi.fn()}
      visible
      notify={vi.fn()}
      initial={{ data, revision: 0 }}
      model={teacherModels[0]}
      install="local"
      setup={vi.fn()}
      home={vi.fn()}
    />,
  )
  return { saved: () => saved, save, teacher }
}

test('a finished Beat with review due shows the inline line, which opens the one Practice card', async () => {
  const user = userEvent.setup()
  const { teacher } = room({ ...finishedBeat(), bank: [confirmed(Date.now() - dayMs)] })
  const summary = await screen.findByRole('region', { name: 'Beat summary' })
  await waitFor(() => expect(summary.querySelector('.beat-reviews')?.textContent).toContain('1 review due'))
  const line = summary.querySelector('.beat-reviews')!
  expect(line.textContent!.replace(/\s+/g, ' ').trim()).toBe('1 review due · Review now (~1 min)')
  await user.click(within(summary).getByRole('button', { name: /Review now/ }))
  expect(await screen.findByRole('heading', { name: 'Review' })).toBeVisible()
  expect(screen.getByText('Item 1 of 1')).toBeVisible()
  expect(screen.getByText(/Recall · from your bank/)).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})

test('a finished Beat with nothing due shows no review line', async () => {
  room(finishedBeat())
  const summary = await screen.findByRole('region', { name: 'Beat summary' })
  expect(summary.querySelector('.beat-reviews')).toBeNull()
  expect(within(summary).queryByRole('button', { name: /Review now/ })).not.toBeInTheDocument()
})

test('Later from the Beat ending’s Practice card writes no evidence', async () => {
  const user = userEvent.setup()
  const { saved, save } = room({ ...finishedBeat(), bank: [confirmed(Date.now() - dayMs)] })
  const summary = await screen.findByRole('region', { name: 'Beat summary' })
  await waitFor(() => expect(within(summary).getByRole('button', { name: /Review now/ })).toBeVisible())
  await user.click(within(summary).getByRole('button', { name: /Review now/ }))
  const practice = await screen.findByRole('region', { name: 'Review' })
  const beforeEvidence = saved().evidence
  await user.click(within(practice).getByRole('button', { name: 'Later' }))
  await waitFor(() => expect(saved().review?.deferred).toHaveLength(1))
  expect(saved().evidence).toBe(beforeEvidence)
  expect(save).toHaveBeenCalled()
})
