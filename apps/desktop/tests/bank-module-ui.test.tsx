import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { addModule, createActivityModule, newSubject } from '../src/app'
import {
  activity,
  bankEntry,
  type BankEntry,
  type StudioPort,
  type Subject,
} from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'

const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform')
Object.defineProperty(window.navigator, 'platform', { configurable: true, get: () => 'MacIntel' })
afterAll(() => {
  if (platform) Object.defineProperty(window.navigator, 'platform', platform)
  else delete (window.navigator as unknown as Record<string, unknown>).platform
})

const tableBody = [
  '| Interval | Target | Formula | As n → ∞ |',
  '| --- | --- | --- | --- |',
  '| Confidence (CI) | Population mean $\\mu$ | $\\bar x \\pm t_{\\alpha/2,n-1}\\frac{s}{\\sqrt n}$ | Width $\\to 0$ |',
].join('\n')

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return bankEntry.parse({
    id: 'e1',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'unverified',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  })
}

const twoBlockBeat = activity.parse({
  kind: 'beat',
  version: 1,
  title: 'Confidence intervals',
  archetype: 'fluency',
  stages: [
    {
      id: 's1',
      label: 'Keep two facts',
      blocks: [
        { kind: 'formula', id: 'f1', title: 'Standard error', latex: 'SE = \\frac{s}{\\sqrt n}' },
        { kind: 'formula', id: 'f2', title: 'Margin of error', latex: 'E = t \\cdot SE' },
        { kind: 'table', id: 't1', title: 'Interval table', columns: ['Interval', 'Target'], rows: [{ cells: ['CI', 'Mean'] }] },
      ],
    },
  ],
})

function room(data: Subject) {
  let lastSaved: Subject | undefined
  let revision = 1
  const saves = new Map<string, () => Promise<number | null>>()
  const teach = vi.fn(async () => {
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
    preview: teach,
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
    async flush() {
      await saves.get(data.id)?.()
      return lastSaved
    },
  }
}

function beatSubject(tool: typeof twoBlockBeat = twoBlockBeat): Subject {
  let data = addModule(
    newSubject('stats-1', 'Statistics'),
    createActivityModule('beat-1', tool, 10, [], 'agent', undefined, 0, { role: 'primary' }),
  )
  const intro = data.threads[0]!.entries[0]!
  data = {
    ...data,
    threads: data.threads.map((thread) =>
      thread.id === data.active
        ? { ...thread, entries: [{ ...intro, tool, work: { ...intro.work, beat: { stage: 0 } } }] }
        : thread,
    ),
  }
  return data
}

function bankButton(name: string) {
  return screen.getAllByRole('button').find((button) => button.getAttribute('aria-label') === name)
}

test('adding entries yields one Bank module containing both, and adding more keeps that one module', async () => {
  const user = userEvent.setup()
  const { flush } = room(beatSubject())

  await user.click(screen.getByRole('button', { name: 'Add to bank: Standard error' }))
  await screen.findByRole('searchbox', { name: 'Search the bank' })
  await user.click(screen.getByRole('button', { name: 'Add to bank: Interval table' }))
  await waitFor(async () => {
    const saved = await flush()
    expect(saved?.bank).toHaveLength(2)
  })

  const data = await flush()
  const workspace = data!.workspace!
  const bankModules = workspace.modules.filter((m) => m.kind === 'reference' && m.bankModule)
  expect(bankModules).toHaveLength(1)
  expect(workspace.modules.filter((m) => m.kind === 'reference' && !m.bankModule && m.id.startsWith('pin-'))).toHaveLength(0)
  expect(data!.bank?.map((b) => b.title)).toEqual(['Standard error', 'Interval table'])
  expect(data!.bank?.every((b) => b.pinned)).toBe(true)

  const module = document.querySelector('[data-tile-id="' + bankModules[0]!.id + '"]') as HTMLElement
  expect(module).toBeTruthy()
  expect(within(module).getByText('Standard error')).toBeVisible()
  expect(within(module).getByText('Interval table')).toBeVisible()

  // Adding the third entry reuses the same Bank module instead of spawning another.
  await user.click(screen.getByRole('button', { name: 'Add to bank: Margin of error' }))
  await waitFor(async () => {
    const saved = await flush()
    expect(saved!.bank).toHaveLength(3)
  })
  const after = await flush()
  expect(after!.workspace!.modules.filter((m) => m.kind === 'reference' && m.bankModule)).toHaveLength(1)
  expect(after!.workspace!.modules.some((m) => m.title === 'Margin of error' && m.kind === 'reference')).toBe(false)
})

test('a banked GFM table renders as a real table in the Bank module', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody })],
  }
  room(data)
  await user.type(screen.getByLabelText('Ask the teacher'), '/f interval{Enter}')

  const module = (await screen.findByRole('searchbox', { name: 'Search the bank' })).closest('[data-tile-id]') as HTMLElement
  expect(module).toBeTruthy()
  const table = await within(module).findByRole('table')
  expect(within(table).getByRole('columnheader', { name: /Interval/ })).toBeVisible()
  expect(within(table).getByText('Confidence (CI)')).toBeVisible()
  expect(within(table).getByText(/Population mean/)).toBeVisible()
})

test('search finds deep body text, ranks title hits first, and supports arrow, Enter and Escape keys', async () => {
  const user = userEvent.setup()
  const filler = 'ordinary notes that fill the opening of this entry. '.repeat(20)
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [
      entry({
        id: 'deep',
        title: 'Confidence interval',
        body: filler + 'The deepneedle appears only near the very end of this long body.',
        createdAt: 1,
      }),
      entry({
        id: 'title-hit',
        title: 'Deepneedle reference',
        body: 'A short body about something else.',
        createdAt: 2,
      }),
      entry({
        id: 'accent',
        title: 'Sample mean',
        body: '$\\bar{x}$ is the sample mean of the observations.',
        createdAt: 3,
      }),
    ],
  }
  room(data)

  await user.type(screen.getByLabelText('Ask the teacher'), '/f deepneedle{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('deepneedle')
  expect(search).toHaveFocus()
  const module = search.closest('[data-tile-id]') as HTMLElement
  const articles = within(module).getAllByRole('article')
  // Title hit ranks first; deep body hit is still found.
  expect(articles[0]).toHaveAccessibleName(/Deepneedle reference/)
  expect(articles[1]).toHaveAccessibleName(/Confidence interval/)

  // ↓ moves to the deep body result, Enter expands it and shows the body word.
  await user.keyboard('{ArrowDown}{Enter}')
  expect(within(module).getByText(/deepneedle appears only near the very end/)).toBeVisible()
  expect(within(module).getAllByText(/deepneedle/i).some((node) => node.tagName === 'MARK')).toBe(true)

  // Esc first clears the query, and a second Esc closes the module.
  await user.keyboard('{Escape}')
  expect(search).toHaveValue('')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull())

  // LaTeX \bar{x} meets the typed x̄.
  await user.type(screen.getByLabelText('Ask the teacher'), '/f x̄{Enter}')
  const again = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const moduleAgain = again.closest('[data-tile-id]') as HTMLElement
  await waitFor(() => expect(within(moduleAgain).getByRole('article', { name: /Sample mean/ })).toBeVisible())
})

test('/f term opens the Bank module with the query applied and results visible, without contacting the teacher', async () => {
  const user = userEvent.setup()
  const { flush, teach } = room({
    ...newSubject('stats-1', 'Statistics'),
    bank: [entry({ id: 'b1', title: 'MSE formula', body: 'MSE = SSE / (n - p)', status: 'confirmed' })],
  })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('mse')
  const module = search.closest('[data-tile-id]') as HTMLElement
  expect(within(module).getByRole('article', { name: /MSE formula/ })).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
  const data = await flush()
  expect(data?.workspace?.modules.some((m) => m.kind === 'reference' && m.bankModule)).toBe(true)
})

test('a banked table also renders as a real table in the Artifacts bank view', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody })],
  }
  room(data)
  await user.click(screen.getByRole('button', { name: 'Artifacts' }))
  await user.click(screen.getByRole('button', { name: /^Bank/ }))
  const module = await screen.findByRole('region', { name: 'Bank' })
  const table = await within(module).findByRole('table')
  expect(within(table).getByText('Confidence (CI)')).toBeVisible()
})
