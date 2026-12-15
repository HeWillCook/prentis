import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import {
  addModule,
  beatTaskKey,
  createActivityModule,
  evidenceTaskId,
  learnerBrief,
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
  source: { kind: 'teacher', label: 'From the teacher' },
  status: 'unverified',
  by: 'teacher',
})

function subjectWithBeat(tool: Activity = mseBeat, bank: BankEntry[] = [confirmed, unconfirmed]): Subject {
  let data = newSubject('stats-1', 'Statistics')
  data = addModule(data, createActivityModule('beat-1', tool, 10, [], 'agent', undefined, 0))
  // The board entry is the one that carries the Beat the tile answers, as a lesson turn leaves it.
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

function room(data: Subject, overrides: Partial<StudioPort> = {}) {
  let lastSaved: Subject | undefined
  let revision = 1
  const saves = new Map<string, () => Promise<number | null>>()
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
    preview: async () => {
      throw new Error('The teacher must not be contacted.')
    },
    teach: async () => {
      throw new Error('The teacher must not be contacted.')
    },
    cancel: async () => {},
    ...overrides,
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
  expect(within(card).getByText('Reading this counts as with reference, not independent.')).toBeInTheDocument()
  // Reading starts at the card's title, and the answer field names the card while it is open.
  expect(within(card).getByRole('heading', { name: 'MSE' })).toHaveFocus()
  expect(answer).toHaveAttribute('aria-controls', card.id)
  expect(answer).toHaveAttribute('aria-describedby', card.id)
  expect(answer).toHaveValue('4')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument())
  expect(answer).toHaveFocus()
  expect(answer).not.toHaveAttribute('aria-describedby')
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
  expect(screen.getByText('With reference')).toBeInTheDocument()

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

test('an entry on the exam parity sheet looked up beside the answer does not count as help', async () => {
  const user = userEvent.setup()
  const { flush } = room({ ...subjectWithBeat(), sheet: { entryIds: ['b-mse'], updatedAt: 1 } })
  const answer = screen.getByLabelText('Final answer')
  const card = await lookUpMse(user, answer)
  expect(within(card).getByText("Already checked: this lookup doesn't count.")).toBeInTheDocument()
  await user.type(answer, '42{Enter}')
  expect(screen.getByText('Unaided')).toBeInTheDocument()
  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence?.at(-1)?.help.reference ?? false).toBe(false)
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

async function lookUpMse(user: ReturnType<typeof userEvent.setup>, field: HTMLElement) {
  await user.click(field)
  await user.keyboard('{Meta>}k{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.type(within(dialog).getByRole('combobox'), 'MSE')
  await user.click(within(dialog).getByRole('option', { name: /^MSE/ }))
  return screen.findByRole('complementary', { name: 'Bank · MSE' })
}

test('a lookup counts only on the checkpoint whose answer field read it', async () => {
  if (twoChecks.kind !== 'beat') throw new Error('This fixture must be a Beat.')
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat(twoChecks))
  const [first, second] = screen.getAllByLabelText(/^Final answer · /)
  await lookUpMse(user, first!)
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

test('opening the lookup and pressing Escape without choosing leaves the attempt independent', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  const answer = screen.getByLabelText('Final answer')
  await user.click(answer)
  await user.keyboard('{Meta>}k{/Meta}')
  await screen.findByRole('dialog', { name: 'Look up in your bank' })
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await user.type(answer, '42{Enter}')
  expect(screen.getByText('Unaided')).toBeInTheDocument()
  const data = await flush()
  expect(data?.evidence?.at(-1)?.help.reference ?? false).toBe(false)
})

test('a lookup in an already-checked answer records nothing and the card says so', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  const answer = screen.getByLabelText('Final answer')
  await user.type(answer, '42{Enter}')
  expect(screen.getByText('Unaided')).toBeInTheDocument()
  const card = await lookUpMse(user, answer)
  expect(within(card).getByText("Already checked: this lookup doesn't count.")).toBeInTheDocument()
  const data = await flush()
  expect(data?.evidence).toHaveLength(1)
  expect(data?.evidence?.[0]?.help.reference ?? false).toBe(false)
})

test('a lookup in a practice copy records nothing and the card says so', async () => {
  const user = userEvent.setup()
  let data = newSubject('stats-1', 'Statistics')
  data = addModule(
    data,
    createActivityModule('beat-practice', mseBeat, 10, [], 'agent', undefined, undefined, { role: 'detour' }),
  )
  const { flush } = room({ ...data, bank: [confirmed] })
  const answer = screen.getByLabelText('Final answer')
  const card = await lookUpMse(user, answer)
  expect(within(card).getByText("Already checked: this lookup doesn't count.")).toBeInTheDocument()
  await user.type(answer, '42{Enter}')
  const saved = await flush()
  expect(saved?.evidence ?? []).toHaveLength(0)
})

test('with nothing confirmed the bank scope says so and still reaches everything', async () => {
  const user = userEvent.setup()
  room(subjectWithBeat(mseBeat, [unconfirmed]))
  const answer = screen.getByLabelText('Final answer')
  await user.click(answer)
  await user.keyboard('{Meta>}k{/Meta}')
  const dialog = await screen.findByRole('dialog', { name: 'Look up in your bank' })
  expect(within(dialog).getByText('Nothing kept in your bank yet.')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('option', { name: /Search everything instead/i }))
  expect(await screen.findByRole('dialog', { name: 'Commands' })).toBeVisible()
})

test('keeping an expanded suggestion during an open checkpoint records the read as reference', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat(mseBeat, [unconfirmed]))
  const composer = screen.getByLabelText('Ask the teacher')
  await user.type(composer, '/f {Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE rule of thumb' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect((await flush())?.pendingHelp).toBeUndefined()
  await user.click(within(article).getByRole('button', { name: 'Keep' }))
  await waitFor(async () => {
    const data = await flush()
    expect(data?.pendingHelp).toMatchObject({ reference: true, block: '0:0' })
  })
})

test('Escape closes the lookup card while a reply runs and never cancels the request', async () => {
  const user = userEvent.setup()
  const cancel = vi.fn(async () => {})
  const teach = vi.fn(() => new Promise<string>(() => {}))
  room(subjectWithBeat(), { preview: async () => 'approved', teach, cancel })
  const card = await lookUpMse(user, screen.getByLabelText('Final answer'))
  expect(card).toBeInTheDocument()
  const ask = screen.getByLabelText('Ask the teacher')
  await user.click(ask)
  await user.type(ask, 'What next?{Enter}')
  await waitFor(() => expect(teach).toHaveBeenCalledOnce())
  expect(await screen.findByRole('button', { name: 'Stop' })).toBeInTheDocument()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('complementary')).not.toBeInTheDocument())
  expect(cancel).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
})

test('Open in Bank reveals the looked-up entry in the desk Bank module, expanded and focused', async () => {
  const user = userEvent.setup()
  room(subjectWithBeat())
  const answer = screen.getByLabelText('Final answer')
  const card = await lookUpMse(user, answer)
  await user.click(within(card).getByRole('button', { name: 'Open in Bank' }))
  await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Bank · MSE' })).not.toBeInTheDocument())
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())

  // The reveal was consumed once: remounting the desk must not expand or focus it again.
  await user.click(screen.getByRole('button', { name: 'Hide workbench' }))
  await user.click(await screen.findByRole('button', { name: 'Show workbench' }))
  const again = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const againModule = again.closest('[data-tile-id]') as HTMLElement
  const againToggle = within(againModule)
    .getByRole('article', { name: 'MSE' })
    .querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(againToggle).toHaveAttribute('aria-expanded', 'false')
  expect(againToggle).not.toHaveFocus()
})

test('an unsaved pre-ticked sheet never exempts a lookup from reference help and writes nothing', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/sheet {Enter}')
  const dialog = await screen.findByRole('dialog', { name: 'Exam sheet' })
  expect(within(dialog).getByRole('checkbox', { name: 'MSE' })).toBeChecked()
  await user.click(within(dialog).getAllByRole('button', { name: 'Close' }).at(-1)!)
  const untouched = await flush()
  expect(untouched?.sheet).toBeUndefined()

  const answer = screen.getByLabelText('Final answer')
  const card = await lookUpMse(user, answer)
  expect(within(card).getByText('Reading this counts as with reference, not independent.')).toBeVisible()
  await user.type(answer, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  const data = await flush()
  expect(data?.sheet).toBeUndefined()
})
