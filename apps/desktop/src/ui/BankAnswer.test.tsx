import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi, type MockedFunction } from 'vitest'
import { newSubject } from '../app'
import type { BankEntry } from '../contracts'
import { teacherModels, type StudioPort, type Subject } from '../contracts'
import { StudyRoom } from './StudyRoom'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
// The room reads the platform on every keystroke to choose ⌘ or Control.
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const mse: BankEntry = {
  id: 'b1',
  kind: 'formula',
  title: 'MSE',
  body: 'MSE = SSE / (n - p)',
  symbols: [{ symbol: 'n', meaning: 'number of observations' }],
  appliesWhen: 'the model fits p parameters',
  source: { kind: 'upload', label: 'p.41 of Lecture 6', uploadId: 'u1', page: 41 },
  status: 'confirmed',
  by: 'learner',
  createdAt: 0,
  updatedAt: 0,
}

function room(data: Subject, preview: MockedFunction<StudioPort['preview']>) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teach = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: vi.fn(async () => []),
    load: vi.fn(async () => ({ data, revision: 0 })),
    save: saved,
    findMaterials: vi.fn(async () => []),
    readMaterial: vi.fn(async () => []),
    setup: vi.fn(async () => 'ready' as const),
    preview,
    teach,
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
  return { saved, teach, preview }
}

function banking() {
  return { ...newSubject('s1', 'Differential equations'), bank: [mse] }
}

const question = "what's the formula for MSE"

test('a lookup is answered from the bank with no teacher request and no evidence', async () => {
  const user = userEvent.setup()
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const { saved, teach } = room(banking(), teacher)
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')

  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByText('From your bank · p.41 of Lecture 6')).toBeVisible()
  expect(within(card).getByText('MSE')).toBeVisible()
  expect(within(card).getByText('MSE = SSE / (n - p)')).toBeVisible()
  expect(within(card).getByText('number of observations')).toBeVisible()
  expect(within(card).getByText(/the model fits p parameters/)).toBeVisible()
  expect(within(card).getByText('Answered from your bank. Nothing was sent.')).toBeVisible()
  // The question stays in the thread exactly as it was asked.
  expect(screen.getByText(question)).toBeVisible()

  expect(teacher).not.toHaveBeenCalled()
  expect(teach).not.toHaveBeenCalled()
  await waitFor(() => expect(saved).toHaveBeenCalled())
  const data = saved.mock.calls.at(-1)![0]
  expect(data.evidence).toBeUndefined()
  expect(data.pendingHelp).toBeUndefined()
  const thread = data.threads[0]!
  expect(thread.draft).toBe('')
  const answer = thread.entries.at(-1)!
  expect(answer.origin).toBe('local')
  expect(answer.question).toBe(question)
  expect(answer.text).toBe(mse.body)
  // It is a question, not an attempt: no step is checked.
  expect(answer.checkIn).toBeUndefined()
  expect(answer.boardAt).toBeUndefined()
})

test('Ask the teacher instead sends the original question once and drops the local card', async () => {
  const user = userEvent.setup()
  const teacher = vi.fn(async () => {
    throw Error('Stop here: the question was sent.')
  })
  const { saved, teach } = room(banking(), teacher)
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  const card = await screen.findByRole('region', { name: 'From your bank' })
  await user.click(within(card).getByRole('button', { name: 'Ask the teacher instead' }))

  await waitFor(() => expect(teacher).toHaveBeenCalledTimes(1))
  expect(teach).not.toHaveBeenCalled()
  // The original text reaches the teacher unchanged, in the draft the host sends.
  await waitFor(() => expect(saved.mock.calls.at(-1)![0].threads[0]!.draft).toBe(question))
  expect(screen.queryByRole('region', { name: 'From your bank' })).toBeNull()
})

test('a why question goes to the teacher even when the bank holds the fact', async () => {
  const user = userEvent.setup()
  const teacher = vi.fn(async () => {
    throw Error('Stop here: the question was sent.')
  })
  room(banking(), teacher)
  await user.type(screen.getByLabelText('Ask the teacher'), 'why is MSE divided by n - p{Enter}')
  await waitFor(() => expect(teacher).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('region', { name: 'From your bank' })).toBeNull()
})

test('an unconfirmed entry never answers the composer', async () => {
  const user = userEvent.setup()
  const teacher = vi.fn(async () => {
    throw Error('Stop here: the question was sent.')
  })
  room({ ...newSubject('s1', 'Differential equations'), bank: [{ ...mse, status: 'unverified' }] }, teacher)
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await waitFor(() => expect(teacher).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('region', { name: 'From your bank' })).toBeNull()
})
