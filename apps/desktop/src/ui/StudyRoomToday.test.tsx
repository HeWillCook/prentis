import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { newSubject, changeMain, localEntry } from '../app'
import {
  beat,
  blankWork,
  teacherModels,
  type BankEntry,
  type EvidenceRecord,
  type StudioPort,
  type Subject,
} from '../contracts'
import { StudyRoom } from './StudyRoom'

// The Today card in the room: an empty desk shows it, work on the desk only gets a line on
// Progress, /today opens it on purpose, and one offer per session is shared with Progress.

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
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

function subject(over: Partial<Subject> = {}): Subject {
  return { ...newSubject('s1', 'Differential equations'), journey: journey(), ...over }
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

function slip(id: string, at: number, day: string, kind: EvidenceRecord['slip']): EvidenceRecord {
  return {
    id,
    thread: 'first',
    at,
    day,
    topicId: 'first-order',
    board: 0,
    step: 0,
    task: id.padStart(16, '0'),
    result: 'mismatch',
    keyed: true,
    help: none,
    slip: kind,
  }
}

// A Beat board on the desk, so the room opens with work and Today must stay out of its way.
function withBeat(): Subject {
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
          { kind: 'explain', steps: [{ say: 'A residual is the observed value minus the fitted one.' }] },
          {
            kind: 'checkpoint',
            id: 'cp0',
            prompt: 'Find the residual for x = 2.',
            answerExpr: '1',
            why: 'Subtract the fitted value from the observed one.',
          },
        ],
      },
    ],
  })
  const changed = changeMain(subject(), {
    entries: [
      { ...localEntry(tool), topicId: 'first-order', work: { ...blankWork, beat: { stage: 0 } } },
    ],
    current: 0,
  })
  return changed
}

function room(data: Subject) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
    save: saved,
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
  return { saved, teacher, port }
}

test('an empty desk opens on Today, and Enter starts the lead without asking the teacher', async () => {
  const user = userEvent.setup()
  const { teacher } = room(subject({ bank: [confirmed(Date.now() - dayMs)] }))
  const card = await screen.findByRole('region', { name: 'Today' })
  const lead = await screen.findByRole('button', { name: /Review · 1 due/ })
  await waitFor(() => expect(lead).toHaveFocus())
  expect(card).toBeVisible()
  await user.keyboard('{Enter}')
  // Reviews lead, so the Practice card takes the desk. Both are local.
  await waitFor(() => expect(document.querySelector('.practice')).not.toBeNull())
  expect(teacher).not.toHaveBeenCalled()
})

test('work on the desk keeps Today away; Progress names its lead in one line and opens the card', async () => {
  const user = userEvent.setup()
  const { teacher } = room(withBeat())
  await waitFor(() => expect(document.querySelector('.desk-stage')).not.toBeNull())
  expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Progress' }))
  const line = await screen.findByText(/^Today:/)
  expect(line.parentElement!.textContent).toContain('First-order linear')
  await user.click(screen.getByRole('button', { name: 'First-order linear' }))
  expect(await screen.findByRole('region', { name: 'Today' })).toBeVisible()
  expect(teacher).not.toHaveBeenCalled()
})

test('/today opens the card on an empty desk and Escape dismisses it for the visit', async () => {
  const user = userEvent.setup()
  const { teacher, port } = room(subject())
  // Opening a subject with an empty desk shows Today by itself.
  const first = await screen.findByRole('region', { name: 'Today' })
  await waitFor(() => expect(within(first).getByRole('button', { name: /First-order linear/ })).toHaveFocus())
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())

  // /today opens it again on purpose, from the composer.
  const draft = screen.getByLabelText('Ask the teacher')
  await user.click(draft)
  await user.keyboard('/today')
  await user.keyboard('{Enter}')
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(card).toBeVisible()
  // Opened from the composer, the card never steals focus from the field being typed in.
  expect(draft).toHaveFocus()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Today' })).not.toBeInTheDocument())
  // Opening, dismissing and typing a command are all local: no save, no teacher request.
  expect(teacher).not.toHaveBeenCalled()
  expect(port.preview).not.toHaveBeenCalled()
})

test('one offer per session is shared by Today and Progress', async () => {
  const user = userEvent.setup()
  const at = Date.now()
  const day = (offset: number) => new Date(at - offset * dayMs).toISOString().slice(0, 10)
  const data = subject({
    evidence: [
      // The sign class is the newer of the two, so it is this session's offer.
      slip('1', at - 9 * dayMs, day(9), 'unit'),
      slip('2', at - 8 * dayMs, day(8), 'unit'),
      slip('3', at - 7 * dayMs, day(7), 'unit'),
      slip('4', at - 3 * dayMs, day(3), 'sign'),
      slip('5', at - 2 * dayMs, day(2), 'sign'),
      slip('6', at - 1 * dayMs, day(1), 'sign'),
    ],
  })
  const { saved } = room(data)
  const card = await screen.findByRole('region', { name: 'Today' })
  expect(card.querySelector('.today-offer')!.textContent).toContain('sign flips')
  await user.click(screen.getByRole('button', { name: 'Not now' }))
  await waitFor(() => expect(card.querySelector('.today-offer')).toBeNull())
  // The unit class is still eligible, but this session's one offer was the sign draft.
  await user.click(screen.getByRole('button', { name: 'Progress' }))
  await waitFor(() => expect(document.querySelector('.overview-draft')).toBeNull())
  expect(screen.queryByText(/^Suggested:/)).not.toBeInTheDocument()
  // "Not now" is the slips feature's own dismissal, saved like any other subject edit.
  await waitFor(() =>
    expect(saved.mock.calls.at(-1)?.[0].slipDismissals).toEqual([
      expect.objectContaining({ slip: 'sign', until: 'new-slip', count: 3 }),
    ]),
  )
})
