import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { changeMain, localEntry, newSubject } from '../app'
import {
  activity,
  blankWork,
  teacherModels,
  type BankEntry,
  type StudioPort,
  type Subject,
} from '../contracts'
import { StudyRoom } from './StudyRoom'

vi.mock('./TodayCard', () => ({
  get TodayCard() {
    throw new Error('Today chunk failed')
  },
}))

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

function journey(): NonNullable<Subject['journey']> {
  return {
    steps: [{ id: 'first-order', topic: 'First-order linear', task: 'Solve a first-order linear equation', minutes: 12 }],
    next: 'first-order',
    reason: 'Work through the course in order.',
    accepted: 0,
    archived: [],
  }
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

const steps = activity.parse({
  kind: 'steps',
  title: 'Steps',
  steps: [{ ask: 'Step prompt', why: 'Step why' }],
})

function subject(open: boolean): Subject {
  const base = { ...newSubject('s1', 'Differential equations'), journey: journey() }
  const changed = changeMain(base, {
    entries: [{ ...localEntry(steps), topicId: 'first-order', work: { ...blankWork } }],
    current: 0,
  })
  const mod = {
    id: 'm1',
    kind: 'activity' as const,
    open,
    title: 'Steps',
    createdAt: 1,
    origin: 'local' as const,
    refs: [],
    notes: [],
    tool: steps,
    work: blankWork,
    frame: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
  }
  return { ...changed, bank: [confirmed(Date.now() - 86_400_000)], workspace: { modules: [mod], focused: open ? 'm1' : undefined } }
}

function room(data: Subject) {
  const preview = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
    save: vi.fn(async (_data: Subject, revision: number) => revision + 1),
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview,
    teach: vi.fn(async () => {
      throw Error('The teacher must not be contacted.')
    }),
    cancel: vi.fn(async () => {}),
  }
  const view = render(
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
  return { preview, unmount: view.unmount }
}

test('a rejected TodayCard import is caught by the bar boundary without taking the room down', async () => {
  const user = userEvent.setup()
  const { preview, unmount } = room(subject(true))
  const alert = await screen.findByRole('alert')
  expect(within(alert).getByText('This panel couldn’t open. Your work is saved.')).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toBeVisible()
  await user.click(within(alert).getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByLabelText('Ask the teacher')).toBeVisible()
  expect(preview).not.toHaveBeenCalled()
  unmount()
})

test('a rejected TodayCard import is caught by the full-card boundary without taking the room down', async () => {
  const { preview, unmount } = room(subject(false))
  const alert = await screen.findByRole('alert')
  expect(within(alert).getByText('This panel couldn’t open. Your work is saved.')).toBeVisible()
  expect(screen.getByLabelText('Ask the teacher')).toBeVisible()
  expect(preview).not.toHaveBeenCalled()
  unmount()
})
