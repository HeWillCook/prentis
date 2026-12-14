import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import {
  addModule,
  beatBlockKey,
  beatTaskKey,
  createActivityModule,
  createReferenceModule,
  evidenceTaskId,
  focusModule,
  newSubject,
} from '../src/app'
import {
  activity,
  bankEntry,
  blankWork,
  type Activity,
  type BankEntry,
  type StudioPort,
  type Subject,
} from '../src/contracts'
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

const firstPrompt = 'Compute the MSE for SSE = 84 and n - p = 2.'
const secondPrompt = 'Compute the residual for a fitted value of 9.4 and an observed 10.'

const twoChecks = activity.parse({
  ...mseBeat,
  title: 'MSE and residuals by hand',
  stages: [
    {
      id: 'solve',
      label: 'Solve on paper',
      blocks: [
        {
          kind: 'checkpoint',
          id: 'cp1',
          prompt: firstPrompt,
          answerExpr: '42',
          why: 'MSE = SSE / (n - p) = 84 / 2.',
        },
        {
          kind: 'checkpoint',
          id: 'cp2',
          prompt: secondPrompt,
          answerExpr: '0.6',
          why: 'Residual = observed − fitted = 10 − 9.4.',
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

const question = "what's the formula for MSE"
const countedLine = 'You have a question open, so this counts as with reference for it.'

// A lesson Beat sits on the board and on the desk, as a lesson turn leaves it.
function subjectWithBeat(
  tool: Activity = mseBeat,
  bank: BankEntry[] = [confirmed, unconfirmed],
  meta?: { role?: 'primary' | 'detour' },
): Subject {
  let data = newSubject('stats-1', 'Statistics')
  data = addModule(data, createActivityModule('beat-1', tool, 10, [], 'agent', undefined, 0, meta))
  const intro = data.threads[0]!.entries[0]!
  data = {
    ...data,
    threads: data.threads.map((thread) =>
      thread.id === data.active
        ? { ...thread, entries: [{ ...intro, tool, work: { ...blankWork, beat: { stage: 0 } } }] }
        : thread,
    ),
  }
  return { ...data, bank }
}

// The same Beat with its one checkpoint already checked.
function checkedBeat(): Subject {
  const data = subjectWithBeat()
  return {
    ...data,
    workspace: {
      ...data.workspace!,
      modules: data.workspace!.modules.map((m) =>
        m.kind === 'activity' ? { ...m, work: { ...m.work, beat: { stage: 0, completed: { '0:0': 'clean' } } } } : m,
      ),
    },
  }
}

function room(data: Subject, opts: { pendingTeacher?: boolean } = {}) {
  let lastSaved: Subject | undefined
  let revision = 1
  const saves = new Map<string, () => Promise<number | null>>()
  const hold = <T,>(): Promise<T> => new Promise<T>(() => {})
  const teach = vi.fn(async () => {
    if (opts.pendingTeacher) return hold<string>()
    throw new Error('The teacher must not be contacted.')
  })
  const preview = vi.fn(async () => {
    if (opts.pendingTeacher) return hold<string>()
    throw new Error('The teacher must not be contacted.')
  })
  const port: StudioPort = {
    list: async () => [],
    load: async () => ({ data, revision: 1 }),
    save: async (next) => {
      lastSaved = next
      return ++revision
    },
    findMaterials: async () => [],
    readMaterial: async () => [],
    setup: async () => 'ready' as const,
    preview,
    teach,
    cancel: async () => {},
  }
  render(
    <StudyRoom
      port={port}
      saves={saves}
      working={() => {}}
      visible
      notify={() => {}}
      initial={{ data, revision: 1 }}
      model="gemini-4-neon-medium"
      install="local"
      setup={() => {}}
      home={() => {}}
    />,
  )
  return {
    teach,
    preview,
    async flush() {
      await saves.get(data.id)?.()
      return lastSaved
    },
  }
}

test('a local answer during an open checkpoint counts as with reference for it', async () => {
  const user = userEvent.setup()
  const { flush, teach, preview } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')

  // The card waits in the thread; the learner opens the chat log to read it.
  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByText(countedLine)).toBeVisible()
  expect(within(card).getByText('Answered from your bank. Nothing was sent.')).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()

  // The answer is not evidence by itself: it marks the attempt the checkpoint will record.
  const marked = await flush()
  expect(marked?.evidence).toBeUndefined()
  expect(marked?.pendingHelp?.reference).toBe(true)
  expect(marked?.pendingHelp?.block).toBe(beatBlockKey(0, 0))
  expect(marked?.pendingHelp?.thread).toBe(marked?.active)
  expect(marked?.pendingHelp?.board).toBe(0)

  await user.click(screen.getByRole('button', { name: 'Show workbench' }))
  await user.type(screen.getByLabelText('Final answer'), '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  const data = await flush()
  const record = data?.evidence?.at(-1)
  expect(record?.result).toBe('match')
  expect(record?.help.reference).toBe(true)
})

test('the counted line disappears once the checkpoint is settled', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')

  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  expect(within(await screen.findByRole('region', { name: 'From your bank' })).getByText(countedLine)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Show workbench' }))
  await user.type(screen.getByLabelText('Final answer'), '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Hide workbench' }))
  const card = screen.getByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()
  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
})

test('a local answer leaves a later checkpoint in the same Beat independent', async () => {
  if (twoChecks.kind !== 'beat') throw new Error('This fixture must be a Beat.')
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat(twoChecks))
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByText(countedLine)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Show workbench' }))
  const [first, second] = screen.getAllByLabelText(/^Final answer · /)
  await user.type(first!, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  await user.type(second!, '0.6{Enter}')
  expect(screen.getByText('Unaided')).toBeInTheDocument()

  const data = await flush()
  const records = data?.evidence ?? []
  const firstTask = evidenceTaskId(beatTaskKey(twoChecks, 0, 0, firstPrompt))
  const secondTask = evidenceTaskId(beatTaskKey(twoChecks, 0, 1, secondPrompt))
  expect(records.find((record) => record.task === firstTask)?.help.reference).toBe(true)
  expect(records.find((record) => record.task === secondTask)?.help.reference ?? false).toBe(false)
})

test('re-asking the same question after a checkpoint is checked does not arm the next one', async () => {
  if (twoChecks.kind !== 'beat') throw new Error('This fixture must be a Beat.')
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat(twoChecks))
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  expect(within(await screen.findByRole('region', { name: 'From your bank' })).getByText(countedLine)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Show workbench' }))
  const [first] = screen.getAllByLabelText(/^Final answer · /)
  await user.type(first!, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()

  // The same question finds its card already in the thread, and reading it again must not
  // count for the checkpoint that is now open.
  await user.click(screen.getByRole('button', { name: 'Hide workbench' }))
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()
  const held = await flush()
  expect(held?.pendingHelp?.reference ?? false).toBe(false)
  expect(held?.pendingHelp?.block).toBeUndefined()

  await user.click(screen.getByRole('button', { name: 'Show workbench' }))
  const second = screen.getAllByLabelText(/^Final answer · /)[1]!
  await user.type(second, '0.6{Enter}')
  expect(screen.getByText('Unaided')).toBeInTheDocument()
})

test('a local answer with a non-Beat card focused records nothing, even with a Beat on the board', async () => {
  const user = userEvent.setup()
  let data = subjectWithBeat()
  data = addModule(
    data,
    createReferenceModule('ref-1', { title: 'Reference', sections: [{ id: 's1', body: 'MSE = SSE / (n - p)' }] }, 11),
  )
  // The reference card is focused, so the composer's question is not the Beat's attempt.
  data = focusModule(data, 'ref-1')
  const { flush } = room(data)

  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()

  const saved = await flush()
  expect(saved?.pendingHelp).toBeUndefined()
  expect(saved?.evidence).toBeUndefined()
})

test('a local answer with no open checkpoint records nothing and the card does not claim it did', async () => {
  const user = userEvent.setup()
  const { flush, teach } = room(checkedBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')

  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()
  expect(within(card).getByText('Answered from your bank. Nothing was sent.')).toBeVisible()
  expect(teach).not.toHaveBeenCalled()

  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
})

test('a local answer in a practice copy records nothing and the card does not claim it did', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat(mseBeat, [confirmed], { role: 'detour' }))
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')

  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()

  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
})

test('/f mse lists confirmed bank matches and Enter answers with the highlighted entry in the thread', async () => {
  const user = userEvent.setup()
  const { flush, teach, preview } = room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  // Let the lazy Today card take its opening focus before the learner starts typing.
  await screen.findByRole('region', { name: 'Today' })
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f mse')

  const matches = await screen.findByRole('listbox', { name: 'Bank matches' })
  expect(within(matches).getByRole('option', { name: /^MSE/ })).toBeVisible()
  expect(within(matches).queryByText('MSE rule of thumb')).not.toBeInTheDocument()

  await user.keyboard('{Enter}')
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByText('MSE = SSE / (n - p)')).toBeVisible()
  expect(box).toHaveValue('')
  // No Beat was open, so the answer is a card, not a reference on an attempt.
  expect(within(card).queryByText(countedLine)).toBeNull()
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()

  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
})

test('opening /f from ⌘K keeps the answer field', async () => {
  const user = userEvent.setup()
  const { flush, teach } = room(subjectWithBeat())
  const answer = screen.getByLabelText('Final answer')
  await user.click(answer)
  // ⌘K already opens the bank here; widening the same panel and choosing /f must keep the field.
  await user.keyboard('{Meta>}k{/Meta}')
  const bank = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.click(within(bank).getByRole('option', { name: /Search everything instead/i }))
  const all = await screen.findByRole('dialog', { name: 'Commands' })
  await user.click(within(all).getByRole('option', { name: /Find in your bank/ }))

  const find = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.type(within(find).getByRole('combobox'), 'MSE')
  await user.click(within(find).getByRole('option', { name: /^MSE/ }))
  const card = await screen.findByRole('complementary', { name: 'Bank · MSE' })
  expect(card).toBeVisible()
  expect(answer).toHaveValue('')
  expect(teach).not.toHaveBeenCalled()

  await user.type(answer, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  const data = await flush()
  expect(data?.evidence?.at(-1)?.help.reference).toBe(true)
})

test('/f from the message box answers with a card that counts while a checkpoint is open', async () => {
  const user = userEvent.setup()
  const { flush, teach } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/f MSE SSE{Enter}')

  await user.click(await screen.findByRole('button', { name: 'Hide workbench' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByText(countedLine)).toBeVisible()
  expect(screen.getAllByText('MSE SSE')[0]).toBeVisible()
  expect(teach).not.toHaveBeenCalled()

  const data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))
})

test('/f suggestions close on Escape and a later ⌘K opens with an empty box', async () => {
  const user = userEvent.setup()
  room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  await screen.findByRole('region', { name: 'Today' })
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f mse')
  expect(screen.getByRole('listbox', { name: 'Bank matches' })).toBeVisible()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox', { name: 'Bank matches' })).toBeNull()
  expect(box).toHaveValue('/f mse')
  await user.keyboard('{Meta>}k{/Meta}')
  const all = await screen.findByRole('dialog', { name: 'Commands' })
  expect(within(all).getByRole('combobox')).toHaveValue('')
})

test('/f with no match opens the bank palette searching, Escape closes it, and a later ⌘K starts empty', async () => {
  const user = userEvent.setup()
  room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  await screen.findByRole('region', { name: 'Today' })
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f no-such-entry')
  expect(screen.queryByRole('listbox', { name: 'Bank matches' })).toBeNull()
  await user.keyboard('{Enter}')
  const bank = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  expect(within(bank).getByRole('combobox')).toHaveValue('no-such-entry')

  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Look up in your bank' })).toBeNull())
  await user.keyboard('{Meta>}k{/Meta}')
  const all = await screen.findByRole('dialog', { name: 'Commands' })
  expect(within(all).getByRole('combobox')).toHaveValue('')
})

test('choosing a /f entry while a reply is pending leaves no card, keeps the draft and shows the reason', async () => {
  const user = userEvent.setup()
  room(subjectWithBeat(), { pendingTeacher: true })
  await user.type(screen.getByLabelText('Ask the teacher'), 'Explain why the residual is small here.{Enter}')
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f mse')
  const matches = screen.getByRole('listbox', { name: 'Bank matches' })
  const option = within(matches).getByRole('option', { name: /^MSE/ })
  expect(option).toHaveAttribute('aria-disabled', 'true')
  expect(within(option).getByText('Wait for the current reply to finish.')).toBeVisible()
  await user.keyboard('{Enter}')

  expect(screen.queryByRole('region', { name: 'From your bank' })).toBeNull()
  expect(box).toHaveValue('/f mse')
})
