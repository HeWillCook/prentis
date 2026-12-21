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
  withWorkspace,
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
  source: { kind: 'teacher', label: 'From the teacher' },
  status: 'unverified',
  by: 'teacher',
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
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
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

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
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

  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  expect(within(await screen.findByRole('region', { name: 'From your bank' })).getByText(countedLine)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
  await user.type(screen.getByLabelText('Final answer'), '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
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
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).getByText(countedLine)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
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
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  expect(within(await screen.findByRole('region', { name: 'From your bank' })).getByText(countedLine)).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
  const [first] = screen.getAllByLabelText(/^Final answer · /)
  await user.type(first!, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()

  // The same question finds its card already in the thread, and reading it again must not
  // count for the checkpoint that is now open.
  await user.click(screen.getByRole('button', { name: 'Chat log' }))
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()
  const held = await flush()
  expect(held?.pendingHelp?.reference ?? false).toBe(false)
  expect(held?.pendingHelp?.block).toBeUndefined()

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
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
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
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

  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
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

  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()

  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
})

test('/f mse, then Search the Bank, opens the Bank module already searching, without contacting the teacher', async () => {
  const user = userEvent.setup()
  const { flush, teach, preview } = room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  // Let the lazy Today card take its opening focus before the learner starts typing.
  await screen.findByRole('region', { name: 'Today' })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')

  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('mse')
  expect(search).toHaveFocus()
  const module = search.closest('[data-tile-id]') as HTMLElement
  expect(within(module).getByRole('article', { name: 'MSE' })).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()

  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
  expect(data?.workspace?.modules.some((m) => m.kind === 'reference' && m.bankModule)).toBe(true)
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

function expandEntry(module: HTMLElement, name: string) {
  const article = within(module).getByRole('article', { name })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toBeTruthy()
  return toggle
}

test('/f with no read records nothing even while a checkpoint is open', async () => {
  const user = userEvent.setup()
  const { flush, teach, preview } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('mse')
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = within(module).getByRole('article', { name: 'MSE' })
  expect(article).toBeVisible()
  expect(article.querySelector('button.bank-module-toggle')!).toHaveAttribute('aria-expanded', 'false')
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()

  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
})

test('/f then expanding a confirmed entry records reference help once for that block', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const toggle = expandEntry(module, 'MSE')
  await user.click(toggle)
  expect(module.querySelector('.eq-annotated .eq-term')).toBeTruthy()
  expect(within(module).getByText('residual degrees of freedom')).toBeVisible()

  let data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))
  expect(data?.pendingHelp?.thread).toBe(data?.active)
  expect(data?.pendingHelp?.board).toBe(0)
  expect(data?.evidence).toBeUndefined()

  // Reading it again in the same block is still that one reference, never a second kind of help.
  await user.click(toggle)
  await user.click(toggle)
  data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))
})

test('a second lookup in the same Beat is still recorded after the Bank module took focus', async () => {
  if (twoChecks.kind !== 'beat') throw new Error('This fixture must be a Beat.')
  const user = userEvent.setup()
  const second: BankEntry = bankEntry.parse({
    ...confirmed,
    id: 'b-residual',
    title: 'Residual',
    body: 'residual = observed - fitted',
  })
  const { flush } = room(subjectWithBeat(twoChecks, [confirmed, second]))
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveFocus()
  const module = search.closest('[data-tile-id]') as HTMLElement
  // Bank module now has focus, not the Beat; expanding a confirmed entry still belongs
  // to the Beat's open checkpoint.
  await user.click(expandEntry(module, 'MSE'))
  let data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))

  // Settle the first checkpoint to spend that reference, then read again on the next one.
  const [first] = screen.getAllByLabelText(/^Final answer · /)
  await user.type(first!, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  data = await flush()
  expect(data?.pendingHelp?.reference ?? false).toBe(false)

  await user.type(screen.getByLabelText('Ask the teacher'), '/f residual{ArrowUp}{Enter}')
  const residualSearch = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const residualModule = residualSearch.closest('[data-tile-id]') as HTMLElement
  await user.click(expandEntry(residualModule, 'Residual'))
  data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 1))
})

test('searching without expanding records nothing', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/f *{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  await user.type(search, 'mse')
  const module = search.closest('[data-tile-id]') as HTMLElement
  await waitFor(() => expect(within(module).getByRole('article', { name: 'MSE' })).toBeVisible())
  expect(within(module).getByRole('article', { name: 'MSE' }).querySelector('button.bank-module-toggle')!).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
})

test('expanding an unconfirmed entry records nothing', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/f *{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  await waitFor(() => expect(within(module).getByRole('article', { name: 'MSE rule of thumb' })).toBeVisible())
  await user.click(expandEntry(module, 'MSE rule of thumb'))
  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
})

test('an unconfirmed entry is not presented as a lookup answer during an attempt', async () => {
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/f rule{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  expect(within(module).queryByRole('article', { name: 'MSE rule of thumb' })).not.toBeInTheDocument()
  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
})

test('an entry on the exam parity sheet does not record reference help when expanded', async () => {
  const user = userEvent.setup()
  const base = subjectWithBeat()
  const { flush } = room({ ...base, sheet: { entryIds: ['b-mse'], updatedAt: 1 } })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  await user.click(expandEntry(module, 'MSE'))
  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
})

test('an exam parity sheet entry answered locally does not record reference help', async () => {
  const user = userEvent.setup()
  const base = subjectWithBeat()
  const { flush } = room({ ...base, sheet: { entryIds: ['b-mse'], updatedAt: 1 } })
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  expect(within(card).queryByText(countedLine)).toBeNull()
  const held = await flush()
  expect(held?.pendingHelp).toBeUndefined()
})

test('a reference read again on a fresh variant counts for the fresh submission', async () => {
  const user = userEvent.setup()
  const freshBeat = activity.parse({
    kind: 'beat',
    version: 1,
    title: 'Mean squared error fresh try',
    archetype: 'fluency',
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
            variants: [
              {
                prompt: 'Compute the MSE for SSE = 84 and n - p = 4.',
                answerExpr: '21',
                why: 'MSE = SSE / (n - p) = 84 / 4 = 21.',
              },
            ],
          },
        ],
      },
    ],
  })
  const { flush } = room(subjectWithBeat(freshBeat))
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  let search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  let module = search.closest('[data-tile-id]') as HTMLElement
  await user.click(expandEntry(module, 'MSE'))
  let data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))

  const answer = await screen.findByLabelText('Final answer')
  await user.type(answer, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  data = await flush()
  expect(data?.pendingHelp).toBeUndefined()

  await user.click(screen.getAllByRole('button', { name: /Try a fresh one unaided/i })[0]!)
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  module = search.closest('[data-tile-id]') as HTMLElement
  const toggle = expandEntry(module, 'MSE')
  await user.click(toggle)
  await user.click(toggle)
  data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))

  const freshAnswer = await screen.findByLabelText('Final answer')
  await user.type(freshAnswer, '21{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  data = await flush()
  const record = data?.evidence?.at(-1)
  expect(record?.result).toBe('match')
  expect(record?.help.reference).toBe(true)
})

test('with two open Beats a Bank read lands only on the Beat the Bank was opened from', async () => {
  const user = userEvent.setup()
  const otherBeat = activity.parse({
    ...mseBeat,
    title: 'Residuals by hand',
    stages: [
      {
        id: 'solve',
        label: 'Solve on paper',
        blocks: [
          {
            kind: 'checkpoint',
            id: 'cp1',
            prompt: secondPrompt,
            answerExpr: '0.6',
            why: 'Residual = observed − fitted = 10 − 9.4.',
          },
        ],
      },
    ],
  })
  let data = newSubject('stats-1', 'Statistics')
  data = addModule(data, createActivityModule('beat-a', mseBeat, 10, [], 'agent', undefined, 0, { role: 'primary' }))
  data = withWorkspace(data, (ws) => ({
    ...ws,
    modules: [
      ...ws.modules,
      createActivityModule('beat-b', otherBeat, 11, [], 'agent', undefined, 1, { role: 'primary' }),
    ],
    focused: 'beat-a',
  }))
  const intro = data.threads[0]!.entries[0]!
  data = {
    ...data,
    bank: [confirmed, unconfirmed],
    threads: data.threads.map((thread) =>
      thread.id === data.active
        ? {
            ...thread,
            entries: [
              { ...intro, tool: mseBeat, work: { ...blankWork, beat: { stage: 0 } } },
              { ...intro, tool: otherBeat, work: { ...blankWork, beat: { stage: 0 } } },
            ],
          }
        : thread,
    ),
  }
  const { flush } = room(data)
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  await user.click(expandEntry(module, 'MSE'))
  const saved = await flush()
  expect(saved?.pendingHelp?.reference).toBe(true)
  expect(saved?.pendingHelp?.board).toBe(0)
})

test('/f clears on Escape and closes on the next, and a later ⌘K opens with an empty box', async () => {
  const user = userEvent.setup()
  room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('mse')

  await user.keyboard('{Escape}')
  expect(search).toHaveValue('')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull())
  await user.keyboard('{Meta>}k{/Meta}')
  const all = await screen.findByRole('dialog', { name: 'Commands' })
  expect(within(all).getByRole('combobox')).toHaveValue('')
})

test('/f while a reply is pending: an entry waits, but the Bank row still opens the Bank locally', async () => {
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

  await user.keyboard('{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('mse')
  expect(screen.queryByRole('region', { name: 'From your bank' })).toBeNull()
})

test('/f mse opens the Bank module with the highlighted entry expanded and focused', async () => {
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
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('')
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())
  expect(article.textContent).toContain('MSE=SSE/(n−p)')
  expect(screen.getByLabelText('Ask the teacher')).toHaveValue('')
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()

  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
})

test('/f from the message box reveals a kept entry and counts as reference help while a checkpoint is open', async () => {
  const user = userEvent.setup()
  const { flush, teach } = room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), '/f MSE SSE{Enter}')

  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'true'))
  await waitFor(() => expect(toggle).toHaveFocus())
  expect(within(article).getByText('residual degrees of freedom')).toBeVisible()
  expect(teach).not.toHaveBeenCalled()

  await waitFor(async () => {
    const data = await flush()
    expect(data?.pendingHelp?.reference).toBe(true)
    expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))
  })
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

test('/f with no confirmed match opens the Bank module searching, entries to confirm included', async () => {
  const user = userEvent.setup()
  const { teach } = room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  await screen.findByRole('region', { name: 'Today' })
  const box = screen.getByLabelText('Ask the teacher')
  await user.type(box, '/f no-such-entry')
  const list = screen.getByRole('listbox', { name: 'Bank matches' })
  expect(within(list).getAllByRole('option')).toHaveLength(1)
  expect(within(list).getByRole('option', { name: /Search the Bank for “no-such-entry”/ })).toBeVisible()
  await user.keyboard('{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('no-such-entry')
  expect(teach).not.toHaveBeenCalled()
})

test('typing /f and a space lists the newest confirmed entries before any query', async () => {
  const user = userEvent.setup()
  room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  await screen.findByRole('region', { name: 'Today' })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f ')
  const list = screen.getByRole('listbox', { name: 'Bank matches' })
  expect(within(list).getByRole('option', { name: /^MSE/ })).toBeVisible()
  expect(within(list).queryByText('MSE rule of thumb')).toBeNull()
  expect(within(list).getByRole('option', { name: /Open the Bank/ })).toBeVisible()
})

test('opening a confirmed Bank entry from Library during an open checkpoint records reference help once', async () => {
  const user = userEvent.setup()
  const { flush, teach, preview } = room(subjectWithBeat())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }))
  const row = await screen.findByRole('button', { name: 'Open MSE in Library' })
  await user.click(row)
  expect(row).toHaveAttribute('aria-expanded', 'true')
  expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull()
  const inline = document.querySelector<HTMLElement>('[data-bank-entry-id="b-mse"] .library-bank-detail')!
  await user.click(within(inline).getByRole('button', { name: 'Open on desk' }))
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  await waitFor(() =>
    expect(within(module).getByRole('article', { name: 'MSE' }).querySelector('button.bank-module-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    ),
  )
  await user.type(await screen.findByLabelText('Final answer'), '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  const data = await flush()
  expect(data?.evidence?.at(-1)?.help.reference).toBe(true)
  expect(data?.pendingHelp).toBeUndefined()
  expect(teach).not.toHaveBeenCalled()
  expect(preview).not.toHaveBeenCalled()
})

test('opening a confirmed Bank entry from Library outside a checkpoint records nothing', async () => {
  const user = userEvent.setup()
  const { flush, teach } = room(checkedBeat())
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }))
  await user.click(await screen.findByRole('button', { name: 'Open MSE in Library' }))
  expect(screen.getByRole('heading', { name: 'Library' })).toBeVisible()
  const data = await flush()
  expect(data?.pendingHelp).toBeUndefined()
  expect(data?.evidence).toBeUndefined()
  expect(teach).not.toHaveBeenCalled()
})

test('a reveal is consumed once, so remounting the desk does not re-read it on the next checkpoint', async () => {
  if (twoChecks.kind !== 'beat') throw new Error('This fixture must be a Beat.')
  const user = userEvent.setup()
  const { flush } = room(subjectWithBeat(twoChecks))
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  await waitFor(() =>
    expect(within(module).getByRole('article', { name: 'MSE' }).querySelector('button.bank-module-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    ),
  )
  let data = await flush()
  expect(data?.pendingHelp?.reference).toBe(true)
  expect(data?.pendingHelp?.block).toBe(beatBlockKey(0, 0))

  // Settle checkpoint 1, then leave and return to the desk: the same reveal must not be
  // replayed as a fresh read on checkpoint 2.
  const [first] = screen.getAllByLabelText(/^Final answer · /)
  await user.type(first!, '42{Enter}')
  expect(screen.getByText('With reference')).toBeInTheDocument()
  data = await flush()
  expect(data?.pendingHelp?.reference ?? false).toBe(false)

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  const remountedSearch = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const remountedModule = remountedSearch.closest('[data-tile-id]') as HTMLElement
  const remountedToggle = within(remountedModule)
    .getByRole('article', { name: 'MSE' })
    .querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(remountedToggle).toHaveAttribute('aria-expanded', 'false')
  expect(remountedToggle).not.toHaveFocus()
  data = await flush()
  expect(data?.pendingHelp?.reference ?? false).toBe(false)
  expect(data?.pendingHelp?.block).toBeUndefined()

  const second = screen.getAllByLabelText(/^Final answer · /)[1]!
  await user.type(second, '0.6{Enter}')
  expect(screen.getByText('Unaided')).toBeInTheDocument()
})

test('/f search reveal is consumed once, so remounting the desk does not re-search or steal focus', async () => {
  const user = userEvent.setup()
  room({ ...newSubject('stats-1', 'Statistics'), bank: [confirmed, unconfirmed] })
  await screen.findByRole('region', { name: 'Today' })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f zzzz{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('zzzz')
  await waitFor(() => expect(search).toHaveFocus())

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  const again = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(again).toHaveValue('')
  expect(again).not.toHaveFocus()
})

test('an answer card’s Open in Bank reveal is consumed once across a desk remount', async () => {
  const user = userEvent.setup()
  room(subjectWithBeat())
  await user.type(screen.getByLabelText('Ask the teacher'), question + '{Enter}')
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  const card = await screen.findByRole('region', { name: 'From your bank' })
  await user.click(within(card).getByRole('button', { name: 'Open in Bank' }))
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())

  await user.click(screen.getByRole('button', { name: 'Chat log' }))
  await user.click(await screen.findByRole('button', { name: 'Chat log' }))
  const again = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const againModule = again.closest('[data-tile-id]') as HTMLElement
  const againToggle = within(againModule)
    .getByRole('article', { name: 'MSE' })
    .querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(againToggle).toHaveAttribute('aria-expanded', 'false')
  expect(againToggle).not.toHaveFocus()
})
