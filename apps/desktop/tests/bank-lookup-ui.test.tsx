import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import {
  addModule,
  createActivityModule,
  learnerBrief,
  newSubject,
} from '../src/app'
import { activity, bankEntry, type BankEntry, type StudioPort, type Subject } from '../src/contracts'
import { rollupEvidence, stepProgress } from '../src/learning'
import { StudyRoom } from '../src/ui/StudyRoom'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
// The room reads the platform on every keystroke to choose ⌘ or Control.
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const mseBeat = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Mean squared error by hand',
  archetype: 'fluency',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: 'Compute the MSE for SSE = 84 and n - p = 2.',
          answerExpr: '42',
          why: 'MSE = SSE / (n - p) = 84 / 2.',
        },
      ],
    },
  ],
})

const confirmed: BankEntry = bankEntry.parse({
  id: 'b-mse',
  kind: 'formula',
  title: 'MSE',
  body: 'MSE = SSE / (n - p)',
  symbols: [{ symbol: 'n - p', meaning: 'residual degrees of freedom' }],
  appliesWhen: 'Fitting a regression with p predictors',
  source: { kind: 'upload', label: 'Lecture 9 p.4', uploadId: 'u1', page: 4 },
  status: 'confirmed',
  by: 'learner',
  createdAt: 1,
  updatedAt: 1,
})

const unconfirmed: BankEntry = bankEntry.parse({
  ...confirmed,
  id: 'b-mse-rule',
  title: 'MSE rule of thumb',
  body: 'The MSE usually lands under 5 here.',
  status: 'unverified',
})

function subjectWithBeat(): Subject {
  let data = newSubject('stats-1', 'Statistics')
  data = addModule(data, createActivityModule('beat-1', mseBeat, 10, [], 'agent', undefined, 0))
  return { ...data, bank: [confirmed, unconfirmed] }
}

function room(data: Subject) {
  let lastSaved: Subject | undefined
  let revision = 1
  const saves = new Map<string, () => Promise<number | null>>()
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data, revision: 0 }),
    save: async (next) => {
      lastSaved = next
      return ++revision
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview: async () => {
      throw new Error('The teacher must not be contacted.')
    },
    teach: async () => {
      throw new Error('The teacher must not be contacted.')
    },
    cancel: async () => {},
  }
  render(
    <StudyRoom
      port={port}
      saves={saves}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data, revision: 0 }}
      model="gemini-4-neon-medium"
      install="local"
      setup={() => {}}
      home={() => {}}
    />,
  )
  return {
    async flush() {
      await saves.get(data.id)?.()
      return lastSaved
    },
  }
}

async function openLookup(user: ReturnType<typeof userEvent.setup>) {
  const answer = screen.getByLabelText('Final answer')
  await user.click(answer)
  await user.keyboard('{Meta>}k{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  return { answer: answer as HTMLTextAreaElement, dialog }
}

test('⌘K in an answer field looks up in the bank and only offers confirmed entries', async () => {
  const user = userEvent.setup()
  room(subjectWithBeat())
  const { answer, dialog } = await openLookup(user)
  const box = within(dialog).getByRole('combobox')
  await user.type(box, 'MSE')
  expect(within(dialog).getByText('MSE')).toBeInTheDocument()
  expect(within(dialog).queryByText('MSE rule of thumb')).not.toBeInTheDocument()
  expect(within(dialog).getByText(/Lecture 9 p\.4/)).toBeInTheDocument()
  // The escape hatch is still there, and it widens the same palette instead of opening a new one.
  await user.clear(box)
  await user.click(within(dialog).getByRole('option', { name: /Search everything instead/i }))
  const commands = screen.getByRole('dialog', { name: 'Commands' })
  expect(within(commands).getByText('Subject settings and packs')).toBeInTheDocument()
  expect(answer).toHaveValue('')
})

test('⌘K anywhere else is still the command palette', async () => {
  const user = userEvent.setup()
  room(subjectWithBeat())
  await user.click(screen.getByLabelText('Ask the teacher'))
  await user.keyboard('{Meta>}k{/Meta}')
  expect(await screen.findByRole('dialog', { name: 'Commands' })).toBeVisible()
  expect(screen.queryByRole('dialog', { name: 'Look up in your bank' })).not.toBeInTheDocument()
})

test('the entry is read beside the answer and never typed into it; Escape returns focus', async () => {
  const user = userEvent.setup()
  room(subjectWithBeat())
  const answer = screen.getByLabelText('Final answer')
  await user.click(answer)
  await user.type(answer, '4')
  await user.keyboard('{Meta>}k{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.type(within(dialog).getByRole('combobox'), 'MSE')
  await user.click(within(dialog).getByRole('option', { name: /^MSE/ }))
  const card = await screen.findByRole('complementary', { name: 'Bank · MSE' })
  expect(within(card).getByText('MSE = SSE / (n - p)')).toBeInTheDocument()
  expect(within(card).getByText('residual degrees of freedom')).toBeInTheDocument()
  expect(within(card).getByText(/Fitting a regression with p predictors/)).toBeInTheDocument()
  expect(within(card).getByText('Lecture 9 p.4')).toBeInTheDocument()
  expect(within(card).getByText('Looked up: counts as with reference.')).toBeInTheDocument()
  expect(answer).toHaveValue('4')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument())
  expect(answer).toHaveFocus()
  expect(answer).toHaveValue('4')
})

test('a lookup then a correct answer is recorded with reference, not independent', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  const { answer, dialog } = await openLookup(user)
  await user.type(within(dialog).getByRole('combobox'), 'MSE')
  await user.click(within(dialog).getByRole('option', { name: /^MSE/ }))
  await screen.findByRole('complementary', { name: 'Bank · MSE' })
  await user.type(answer, '42{Enter}')
  expect(screen.getByText('With help')).toBeInTheDocument()

  // Saving forces the recorded evidence to appear.
  const data = await flush()
  const record = data?.evidence?.at(-1)
  expect(record?.result).toBe('match')
  expect(record?.help.reference).toBe(true)
  expect(stepProgress(data!.evidence!, record!.at).get('')?.level).toBe('with help')
  const rollup = rollupEvidence(data!.evidence!, record!.at)
  expect(rollup.topics['']?.level).toBe('with help')
  const brief = JSON.parse(learnerBrief(data!, undefined, record!.at + 1, '2999-01-01', 'lesson'))
  expect(brief.recent.at(-1).help).toContain('reference')
  expect(brief.lastDay.assisted).toBeGreaterThan(0)
})

test('an answer with no lookup stays independent', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  const answer = screen.getByLabelText('Final answer')
  await user.type(answer, '42{Enter}')
  expect(screen.getByText('Unaided')).toBeInTheDocument()
  const data = await flush()
  const record = data?.evidence?.at(-1)
  expect(record?.result).toBe('match')
  expect(record?.help.reference ?? false).toBe(false)
  expect(stepProgress(data!.evidence!, record!.at).get('')?.level).toBe('independent')
})
