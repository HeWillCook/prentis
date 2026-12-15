import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi, type MockedFunction } from 'vitest'
import { changeMain, localEntry, newSubject } from '../app'
import type { BankEntry, Entry, Share } from '../contracts'
import { activity, blankWork, teacherModels, type StudioPort, type Subject } from '../contracts'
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

function room(
  data: Subject,
  preview: MockedFunction<StudioPort['preview']>,
  reply: () => Promise<string> = async () => {
    throw Error('The teacher must not be contacted.')
  },
) {
  const saved = vi.fn(async (_data: Subject, revision: number) => revision + 1)
  const teach = vi.fn(reply)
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

// A confirmed answer as the app writes it: the id finds the live entry later, and the
// snapshot keeps the words the learner actually saw.
function answerEntry(over: Partial<Entry> = {}): Entry {
  return {
    origin: 'local',
    question,
    text: 'The version I confirmed.',
    work: blankWork,
    refs: [],
    bankId: mse.id,
    bankAnswer: { title: 'MSE (as asked)', body: 'The version I confirmed.', source: mse.source },
    ...over,
  }
}

function answered(bank: BankEntry[], over: Partial<Entry> = {}) {
  const base = changeMain(newSubject('s1', 'Differential equations'), {
    entries: [answerEntry(over)],
    current: 0,
  })
  return { ...base, bank }
}

test('a lookup is answered from the bank with no teacher request and no evidence', async () => {
  const user = userEvent.setup()
  const teacher = vi.fn(async () => {
    throw Error('The teacher must not be contacted.')
  })
  const { saved, teach } = room(banking(), teacher)
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')

  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByText('From your bank · p.41 of Lecture 6')).toBeVisible()
  expect(within(card).getByRole('heading', { name: 'MSE' })).toBeVisible()
  expect(within(card).getByText('MSE = SSE / (n - p)')).toBeVisible()
  expect(within(card).getByText('number of observations')).toBeVisible()
  expect(within(card).getByText(/the model fits p parameters/)).toBeVisible()
  expect(within(card).getByText('Answered from your bank. Nothing was sent.')).toBeVisible()
  // The question stays in the thread exactly as it was asked.
  expect(screen.getByText(question)).toBeVisible()
  // The arrival is announced through a live region that exists before the card does.
  expect(screen.getByText('Answered from your bank: MSE. Nothing was sent.')).toHaveAttribute(
    'aria-live',
    'polite',
  )

  expect(teacher).not.toHaveBeenCalled()
  expect(teach).not.toHaveBeenCalled()
  await waitFor(() => expect(saved).toHaveBeenCalled())
  const data = saved.mock.calls.at(-1)![0]
  expect(data.evidence).toBeUndefined()
  expect(data.pendingHelp).toBeUndefined()
  const thread = data.threads[0]!
  expect(thread.draft).toBe('')
  // The learner keeps the board they were on: a lookup does not move them.
  expect(thread.current).toBe(0)
  const answer = thread.entries.at(-1)!
  expect(answer.origin).toBe('local')
  expect(answer.question).toBe(question)
  expect(answer.text).toBe(mse.body)
  // The entry keeps both the id and the words it showed, so it can survive an edit.
  expect(answer.bankId).toBe(mse.id)
  expect(answer.bankAnswer).toEqual({ title: mse.title, body: mse.body, source: mse.source })
  // It is a question, not an attempt: no step is checked.
  expect(answer.checkIn).toBeUndefined()
  expect(answer.boardAt).toBeUndefined()
})

test('Ask the teacher instead sends the original question once and drops the local card', async () => {
  const user = userEvent.setup()
  const preview = vi.fn(async (share: Share) => share.focus)
  const { saved, teach } = room(banking(), preview, async () => JSON.stringify({ text: 'Here it is.' }))
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  const card = await screen.findByRole('region', { name: 'From your bank' })
  await user.click(within(card).getByRole('button', { name: 'Ask the teacher instead' }))

  await waitFor(() => expect(teach).toHaveBeenCalledTimes(1))
  expect(preview).toHaveBeenCalledTimes(1)
  // The original text reaches the teacher unchanged, in the draft the host sends.
  expect(saved.mock.calls.some(([data]) => data.threads[0]!.draft === question)).toBe(true)
  // The question survives as the one the teacher answered, and the card steps aside.
  await waitFor(() => expect(screen.queryByRole('region', { name: 'From your bank' })).toBeNull())
  expect(screen.getAllByText(question)).toHaveLength(1)
})

test('Ask the teacher instead does nothing while a reply is streaming', async () => {
  const user = userEvent.setup()
  const preview = vi.fn(() => new Promise<string>(() => {}))
  const { teach } = room(banking(), preview)
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  const card = await screen.findByRole('region', { name: 'From your bank' })

  await user.type(screen.getByLabelText('Ask the teacher'), 'why is MSE divided by n - p{Enter}')
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(1))

  const button = within(card).getByRole('button', { name: 'Ask the teacher instead' })
  expect(button).toBeDisabled()
  await user.click(button)

  // The streaming turn is the only request: the card and its question are untouched.
  expect(preview).toHaveBeenCalledTimes(1)
  expect(teach).not.toHaveBeenCalled()
  expect(screen.getByRole('region', { name: 'From your bank' })).toBeVisible()
  expect(screen.getByText(question)).toBeVisible()
})

const shadow = activity.parse({
  kind: 'canvas',
  version: 1,
  title: 'Where does the shadow end?',
  control: { label: 'Hour', min: 1, max: 4, start: 1, step: 1 },
  blocks: [{ kind: 'pulse', area: 4 }],
})

test('a local answer keeps the learner’s board in view and in the next turn', async () => {
  const user = userEvent.setup()
  const preview = vi.fn(async (share: Share) => share.focus)
  const board = changeMain(newSubject('s1', 'Differential equations'), {
    entries: [localEntry(shadow)],
    current: 0,
  })
  const { saved } = room({ ...board, bank: [mse] }, preview)

  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  // The lookup never reached the teacher, and the board is still the one on screen.
  expect(preview).not.toHaveBeenCalled()
  expect(screen.getByRole('article', { name: 'Where does the shadow end?' })).toBeVisible()
  await waitFor(() => expect(saved).toHaveBeenCalled())
  const kept = saved.mock.calls.at(-1)![0].threads[0]!
  expect(kept.current).toBe(0)
  expect(kept.entries.at(-1)?.bankId).toBe(mse.id)

  await user.type(screen.getByLabelText('Ask the teacher'), 'why is MSE divided by n - p{Enter}')
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(1))
  expect(preview.mock.calls[0]![0].focus).toContain('Where does the shadow end?')
})

test('a card follows the live entry while it is still confirmed', async () => {
  const edited: BankEntry = {
    ...mse,
    title: 'Mean squared error',
    body: 'MSE = SSE / (n - p), written out',
  }
  room(answered([edited]), vi.fn(async () => 'approved'))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByRole('heading', { name: 'Mean squared error' })).toBeVisible()
  expect(within(card).getByText('MSE = SSE / (n - p), written out')).toBeVisible()
  expect(within(card).queryByText(/no longer in your bank/)).toBeNull()
})

test('a card keeps the answer it gave once the entry is removed', async () => {
  room(answered([]), vi.fn(async () => 'approved'))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByRole('heading', { name: 'MSE (as asked)' })).toBeVisible()
  expect(within(card).getByText('The version I confirmed.')).toBeVisible()
  expect(within(card).getByText('From your bank · p.41 of Lecture 6')).toBeVisible()
  expect(within(card).getByText('(no longer in your bank)')).toBeVisible()
  expect(within(card).getByText('Answered from your bank. Nothing was sent.')).toBeVisible()
  expect(within(card).getByRole('button', { name: 'Ask the teacher instead' })).toBeVisible()
})

test('the same lookup twice keeps one card', async () => {
  const user = userEvent.setup()
  const { saved, teach } = room(banking(), vi.fn(async () => 'approved'))
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await screen.findByRole('region', { name: 'From your bank' })
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await waitFor(() => expect(screen.getAllByRole('region', { name: 'From your bank' })).toHaveLength(1))
  // The card already there takes the focus instead of a second copy appearing.
  await waitFor(() => expect(document.activeElement?.getAttribute('data-bank-id')).toBe(mse.id))
  expect(teach).not.toHaveBeenCalled()
  await waitFor(() => expect(saved).toHaveBeenCalled())
  const entries = saved.mock.calls.at(-1)![0].threads[0]!.entries
  expect(entries.filter((entry) => entry.bankAnswer)).toHaveLength(1)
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

test('an answer card opens its live entry in the Bank module, expanded and focused', async () => {
  const user = userEvent.setup()
  room(answered([mse]), vi.fn(async () => 'approved'))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  await user.click(within(card).getByRole('button', { name: 'Open in Bank' }))
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())
})

test('an unconfirmed entry never answers the composer', async () => {
  const user = userEvent.setup()
  const teacher = vi.fn(async () => {
    throw Error('Stop here: the question was sent.')
  })
  room(
    {
      ...newSubject('s1', 'Differential equations'),
      bank: [{ ...mse, status: 'unverified', by: 'teacher', source: { kind: 'teacher', label: 'From the teacher' } }],
    },
    teacher,
  )
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await waitFor(() => expect(teacher).toHaveBeenCalledTimes(1))
  expect(screen.queryByRole('region', { name: 'From your bank' })).toBeNull()
})
