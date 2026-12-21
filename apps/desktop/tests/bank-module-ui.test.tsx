import { readFileSync } from 'node:fs'
import { useRef, useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, expect, test, vi } from 'vitest'
import { addModule, createActivityModule, minimizeModule, newSubject, openBankModule } from '../src/app'
import {
  activity,
  bankEntry,
  type BankEntry,
  type StudioPort,
  type Subject,
} from '../src/contracts'
import { StudyRoom } from '../src/ui/StudyRoom'
import { BankModule } from '../src/ui/BankModule'
import { SheetPanel } from '../src/ui/SheetPanel'
import { VisualBankLab } from '../src/ui/VisualBankLab'
import { exampleBank } from '../src/ui/exampleBank'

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

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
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
  await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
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
  expect(data!.bank?.every((b) => b.status === 'confirmed')).toBe(true)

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
  await user.type(screen.getByLabelText('Ask the teacher'), '/f interval{ArrowUp}{Enter}')

  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = search.closest('[data-tile-id]') as HTMLElement
  expect(module).toBeTruthy()
  const article = within(module).getByRole('article', { name: 'Confidence intervals' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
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

  await user.type(screen.getByLabelText('Ask the teacher'), '/f deepneedle{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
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
  await user.type(screen.getByLabelText('Ask the teacher'), '/f x̄{ArrowUp}{Enter}')
  const again = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const moduleAgain = again.closest('[data-tile-id]') as HTMLElement
  await waitFor(() => expect(within(moduleAgain).getByRole('article', { name: /Sample mean/ })).toBeVisible())
})

test('/f term opens the Bank module with the query applied and results visible, without contacting the teacher', async () => {
  const user = userEvent.setup()
  const { flush, teach } = room({
    ...newSubject('stats-1', 'Statistics'),
    bank: [entry({ id: 'b1', title: 'MSE formula', body: 'MSE = SSE / (n - p)', status: 'confirmed' })],
  })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  expect(search).toHaveValue('mse')
  const module = search.closest('[data-tile-id]') as HTMLElement
  expect(within(module).getByRole('article', { name: /MSE formula/ })).toBeVisible()
  expect(teach).not.toHaveBeenCalled()
  const data = await flush()
  expect(data?.workspace?.modules.some((m) => m.kind === 'reference' && m.bankModule)).toBe(true)
})

test('a banked table also renders as a real table in the Library bank view', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody })],
  }
  room(data)
  await user.click(screen.getByRole('button', { name: 'Library' }))
  await user.click(await screen.findByRole('button', { name: 'Bank' }))
  await user.click(screen.getByRole('button', { name: 'Manage entries' }))
  const module = await screen.findByRole('region', { name: 'Bank' }, { timeout: 3000 })
  const table = await within(module).findByRole('table')
  expect(within(table).getByText('Confidence (CI)')).toBeVisible()
})

test('the Bank module debounces search input by about 120 ms', () => {
  vi.useFakeTimers()
  try {
    const entries = [
      entry({ id: 'b1', title: 'MSE', body: 'MSE = SSE / (n - p)', status: 'confirmed' }),
      entry({ id: 'b2', title: 'Other', body: 'y = x + 1', status: 'confirmed' }),
    ]
    render(<BankModule entries={entries} onClose={() => {}} />)
    const search = screen.getByRole('searchbox', { name: 'Search the bank' })
    expect(screen.getByRole('article', { name: 'Other' })).toBeInTheDocument()
    fireEvent.change(search, { target: { value: 'mse' } })
    expect(search).toHaveValue('mse')
    expect(screen.getByRole('article', { name: 'Other' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(119))
    expect(screen.getByRole('article', { name: 'Other' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByRole('article', { name: 'Other' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'MSE' })).toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

test('suggestions sit in a separate Suggested group above kept entries, and kept entries carry no badge', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [
      entry({ id: 'b-confirmed', title: 'MSE', body: 'MSE = SSE / (n - p)', status: 'confirmed' }),
      entry({
        id: 'b-unconfirmed',
        title: 'MSE rule of thumb',
        body: 'MSE usually lands under 5.',
        source: { kind: 'teacher', label: 'From the teacher' },
        status: 'unverified',
        by: 'teacher',
      }),
    ],
  }
  room(data)
  await user.type(screen.getByLabelText('Ask the teacher'), '/f *{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const group = await within(module).findByRole('region', { name: 'Suggested — keep or remove' })
  expect(within(group).getByRole('article', { name: 'MSE rule of thumb' })).toBeVisible()
  expect(within(group).queryByRole('article', { name: 'MSE' })).not.toBeInTheDocument()
  const kept = within(module).getByRole('article', { name: 'MSE' })
  expect(kept).toBeVisible()
  expect(within(kept).queryByText('Confirmed')).not.toBeInTheDocument()
  expect(within(kept).queryByText('Suggested')).not.toBeInTheDocument()
  expect(group.compareDocumentPosition(kept) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('suggestions stay reachable when 200 kept entries fill the first page', () => {
  const confirmed = Array.from({ length: 201 }, (_, i) =>
    entry({ id: 'c' + i, title: 'Confirmed ' + i, body: 'x' + i + ' = ' + i, status: 'confirmed', createdAt: i + 2 }),
  )
  const unconfirmed = entry({
    id: 'u1',
    title: 'Waiting',
    body: 'y = 1',
    status: 'unverified',
    by: 'teacher',
    createdAt: 1,
  })
  render(<BankModule entries={[...confirmed, unconfirmed]} onClose={() => {}} />)
  const group = screen.getByRole('region', { name: 'Suggested — keep or remove' })
  expect(within(group).getByRole('article', { name: 'Waiting' })).toBeVisible()
})

test('Add to bank clears any stale Bank search, scrolls the new entry into view and highlights it', async () => {
  const user = userEvent.setup()
  const scroll = vi.fn()
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = scroll
  try {
    const { flush } = room(beatSubject())
    await user.type(screen.getByLabelText('Ask the teacher'), '/f zzzz{ArrowUp}{Enter}')
    const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
    expect(search).toHaveValue('zzzz')
    await user.click(screen.getByRole('button', { name: 'Add to bank: Standard error' }))
    await waitFor(async () => expect((await flush())?.bank).toHaveLength(1))
    const module = search.closest('[data-tile-id]') as HTMLElement
    await waitFor(() => expect(within(module).getByRole('searchbox', { name: 'Search the bank' })).toHaveValue(''))
    const article = await within(module).findByRole('article', { name: 'Standard error' })
    expect(article).toBeVisible()
    await waitFor(() => expect(article.className).toContain('is-flash'))
    expect(scroll).toHaveBeenCalled()
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})

test('highlighting and snippets use the bank normalization and source labels', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [
      entry({ id: 'b-greek', title: 'Significance level', body: 'The level $\\alpha$ and α are chosen before the test.', status: 'confirmed' }),
      entry({ id: 'b-bar', title: 'Sample mean', body: '$\\Bar{x}$ is the mean.', status: 'confirmed' }),
      entry({
        id: 'b-source',
        title: 'Line equation',
        body: 'y = m x + b',
        source: { kind: 'upload', label: 'Lecture 9 p.4', uploadId: 'u1', page: 4 },
        status: 'confirmed',
      }),
    ],
  }
  room(data)
  await user.type(screen.getByLabelText('Ask the teacher'), '/f alpha{ArrowUp}{Enter}')
  let search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  let module = search.closest('[data-tile-id]') as HTMLElement
  const greek = await within(module).findByRole('article', { name: 'Significance level' })
  expect(within(greek).getAllByText((_, node) => node?.tagName === 'MARK' && node.textContent === '\\alpha').length).toBeGreaterThan(0)
  expect(within(greek).getAllByText((_, node) => node?.tagName === 'MARK' && node.textContent === 'α').length).toBeGreaterThan(0)
  await user.click(greek.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)

  await user.type(screen.getByLabelText('Ask the teacher'), '/f \\bar x{ArrowUp}{Enter}')
  search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  module = search.closest('[data-tile-id]') as HTMLElement
  const bar = await within(module).findByRole('article', { name: 'Sample mean' })
  await user.click(bar.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  await waitFor(() =>
    expect(within(module).getAllByText((_, node) => node?.tagName === 'MARK' && node.textContent === '\\Bar{x}').length).toBeGreaterThan(0),
  )

  await user.type(screen.getByLabelText('Ask the teacher'), '/f lecture{ArrowUp}{Enter}')
  search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  module = search.closest('[data-tile-id]') as HTMLElement
  const sourceArticle = await within(module).findByRole('article', { name: 'Line equation' })
  expect(sourceArticle.querySelector('.bank-module-snippet')?.textContent).toContain('Lecture 9 p.4')
  expect(within(sourceArticle).getAllByText((_, node) => node?.tagName === 'MARK' && /lecture/i.test(node.textContent ?? '')).length).toBeGreaterThan(0)
})

test('Escape closing the Bank module returns focus to the Beat control that opened it', async () => {
  const user = userEvent.setup()
  const { flush } = room(beatSubject())
  const add = screen.getByRole('button', { name: 'Add to bank: Standard error' })
  await user.click(add)
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  await user.click(search)
  await waitFor(async () => expect((await flush())?.bank).toHaveLength(1))
  await user.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull())
  await waitFor(() => expect(add).toHaveFocus())
})

test('Escape closing the Bank module returns focus to the composer that opened it', async () => {
  const user = userEvent.setup()
  room(beatSubject())
  const composer = screen.getByLabelText('Ask the teacher')
  await user.type(composer, '/f mse{ArrowUp}{Enter}')
  await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  await user.keyboard('{Escape}{Escape}')
  await waitFor(() => expect(screen.queryByRole('searchbox', { name: 'Search the bank' })).toBeNull())
  expect(composer).toHaveFocus()
})


test('every entry has a visible Remove action, and a suggestion has Keep next to it', async () => {
  const user = userEvent.setup()
  const onRemove = vi.fn(() => undefined)
  const onConfirm = vi.fn(() => undefined)
  render(
    <BankModule
      entries={[
        entry({ id: 'b-kept', title: 'MSE', body: 'MSE = SSE / (n - p)', status: 'confirmed' }),
        entry({
          id: 'b-suggested',
          title: 'MSE rule of thumb',
          body: 'MSE usually lands under 5.',
          source: { kind: 'teacher', label: 'From the teacher' },
          status: 'unverified',
          by: 'teacher',
        }),
      ]}
      onClose={() => {}}
      onRemove={onRemove}
      onConfirm={onConfirm}
    />,
  )
  const kept = screen.getByRole('article', { name: 'MSE' })
  expect(within(kept).getByRole('button', { name: 'Remove' })).toBeVisible()
  expect(within(kept).queryByRole('button', { name: 'Keep' })).not.toBeInTheDocument()
  expect(within(kept).queryByText('Confirmed')).not.toBeInTheDocument()
  const suggested = screen.getByRole('article', { name: 'MSE rule of thumb' })
  expect(within(suggested).getByText('Suggested')).toBeVisible()
  expect(within(suggested).getByRole('button', { name: 'Keep' })).toBeVisible()
  expect(within(suggested).getByRole('button', { name: 'Remove' })).toBeVisible()
  await user.click(within(suggested).getByRole('button', { name: 'Keep' }))
  expect(onConfirm).toHaveBeenCalledWith('b-suggested')
  await user.click(within(kept).getByRole('button', { name: 'Remove' }))
  expect(onRemove).toHaveBeenCalledWith('b-kept')
})

test('removing an entry from the Desk Bank saves, announces Undo in History and Undo puts it back', async () => {
  const user = userEvent.setup()
  const data: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [entry({ id: 'b1', title: 'MSE', body: 'MSE = SSE / (n - p)', status: 'confirmed' })],
  }
  const { flush, teach } = room(data)
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = within(module).getByRole('article', { name: 'MSE' })
  await user.click(within(article).getByRole('button', { name: 'Remove' }))
  await waitFor(async () => expect((await flush())?.bank).toBeUndefined())
  expect(screen.getByText('Bank entry removed. Undo is in History.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Chat log' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(async () => expect((await flush())?.bank).toHaveLength(1))
  expect(teach).not.toHaveBeenCalled()
})

test('keeping a suggestion from the Desk Bank saves it as confirmed with Undo in History', async () => {
  const user = userEvent.setup()
  const old = entry({
    id: 'b-suggested',
    title: 'MSE rule of thumb',
    body: 'MSE usually lands under 5.',
    source: { kind: 'teacher', label: 'From the teacher' },
    status: 'unverified',
    by: 'teacher',
    updatedAt: 3,
  })
  const { flush, teach } = room({ ...newSubject('stats-1', 'Statistics'), bank: [old] })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f mse{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'MSE rule of thumb' })
  await user.click(within(article).getByRole('button', { name: 'Keep' }))
  await waitFor(async () => {
    const saved = await flush()
    expect(saved?.bank?.[0]).toMatchObject({ status: 'confirmed', updatedAt: expect.any(Number) })
  })
  expect(screen.getByText('Bank entry kept. Undo is in History.')).toBeVisible()
  await waitFor(() => expect(within(module).queryByRole('button', { name: 'Keep' })).not.toBeInTheDocument())
  expect(module.querySelector('.bank-inline-undo')?.textContent).toContain('Kept MSE rule of thumb')
  expect(within(module).getByRole('button', { name: 'Undo' })).toHaveFocus()
  expect(teach).not.toHaveBeenCalled()
})

test('a learner entry saved unverified before adds were kept opens confirmed, with its timestamp intact', async () => {
  const user = userEvent.setup()
  const legacy = entry({
    id: 'legacy',
    title: 'Legacy entry',
    body: 'y = x + 1',
    status: 'unverified',
    by: 'learner',
    createdAt: 1,
    updatedAt: 2,
  })
  const teacherSuggestion = entry({
    id: 'suggested',
    title: 'Teacher suggestion',
    body: 'y = x + 2',
    status: 'unverified',
    by: 'teacher',
    source: { kind: 'teacher', label: 'From the teacher' },
    createdAt: 1,
    updatedAt: 3,
  })
  const { flush } = room({ ...newSubject('stats-1', 'Statistics'), bank: [legacy, teacherSuggestion] })
  await user.type(screen.getByLabelText('Ask the teacher'), '/f *{ArrowUp}{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' }, { timeout: 3000 })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const kept = await within(module).findByRole('article', { name: 'Legacy entry' })
  expect(kept).toBeVisible()
  const group = within(module).getByRole('region', { name: 'Suggested — keep or remove' })
  expect(within(group).getByRole('article', { name: 'Teacher suggestion' })).toBeVisible()
  expect(within(group).queryByRole('article', { name: 'Legacy entry' })).not.toBeInTheDocument()
  await waitFor(async () => {
    const saved = await flush()
    expect(saved?.bank?.[0]).toMatchObject({ id: 'legacy', status: 'confirmed', updatedAt: 2 })
    expect(saved?.bank?.[1]).toMatchObject({ id: 'suggested', status: 'unverified', updatedAt: 3 })
  })
})

test('expanding a formula shows colour-coded terms with always-visible meanings, math in bullets, and glued em dashes', async () => {
  const user = userEvent.setup()
  const formula = entry({
    id: 'ci',
    kind: 'formula',
    title: 'Confidence interval',
    status: 'confirmed',
    body:
      '$$\\bar x \\pm z_{\\alpha/2}\\frac{s}{\\sqrt n}$$\n\n' +
      '- Use $z_{\\alpha/2}$ when σ is known — otherwise $t$',
    symbols: [
      { symbol: 'z_{\\alpha/2}', meaning: 'critical value' },
      { symbol: 's', meaning: 'sample standard deviation' },
    ],
  })
  render(<BankModule entries={[formula]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Confidence interval' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  const eq = article.querySelector('.eq-annotated')
  expect(eq).toBeTruthy()
  const term = article.querySelector<HTMLElement>('.eq-term[data-part="0"]')!
  expect(term.className).toContain('pigment-mint')
  const legend = within(article).getByRole('list', { name: 'Symbols in this formula' })
  const items = within(legend).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('critical value')
  expect(items[0]!.className).toContain('pigment-mint')
  expect(items[0]!.querySelector('.formula')).toBeTruthy()
  expect(items[0]!.querySelector('.symbol-term')?.textContent).toContain('z')
  expect(items[0]!.querySelector('.symbol-meaning')?.textContent).toContain('critical value')
  expect(items[0]!.textContent).not.toContain('—')
  expect(items[1]).toHaveTextContent('sample standard deviation')
  expect(items[1]!.className).toContain('pigment-gold')
  expect(article.querySelector('.eq-term[data-part="1"]')!.className).toContain('pigment-gold')
  const bullet = article.querySelector('.md-list li')!
  expect(bullet).toBeTruthy()
  expect(bullet.querySelectorAll('.formula')).toHaveLength(2)
  expect(bullet.textContent).toContain('known\u00a0— otherwise')
  // Stored data keeps an ordinary space before the dash.
  expect(formula.body).toContain(' — ')
})

test('a formula entry with prose and inline math, or two display blocks, falls back to MarkdownText without dropping text', async () => {
  const user = userEvent.setup()
  const inline = entry({
    id: 'prose',
    kind: 'formula',
    title: 'Prose formula',
    status: 'confirmed',
    body: 'The critical value is $z_{\\alpha/2}$ when the variance is known — otherwise use $t$.',
    symbols: [{ symbol: 'z_{\\alpha/2}', meaning: 'critical value' }],
  })
  const two = entry({
    id: 'two',
    kind: 'formula',
    title: 'Two displays',
    status: 'confirmed',
    body: '$$a = b$$\n\nFirst caption.\n\n$$c = d$$\n\nA trailing note.',
    symbols: [{ symbol: 'a', meaning: 'first term' }],
  })
  render(<BankModule entries={[inline, two]} onClose={() => {}} />)
  const inlineArticle = screen.getByRole('article', { name: 'Prose formula' })
  await user.click(inlineArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(inlineArticle.querySelector('.eq-annotated')).toBeNull()
  expect(inlineArticle.querySelector('.bank-module-body > .markdown-body')!.querySelectorAll('.formula')).toHaveLength(2)
  expect(inlineArticle.textContent).toContain('The critical value is')
  expect(inlineArticle.textContent).toContain('when the variance is known')
  expect(inlineArticle.textContent).toContain('otherwise use')

  const twoArticle = screen.getByRole('article', { name: 'Two displays' })
  await user.click(twoArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(twoArticle.querySelector('.eq-annotated')).toBeNull()
  expect(twoArticle.querySelector('.bank-module-body > .markdown-body')!.querySelectorAll('.formula')).toHaveLength(2)
  expect(twoArticle.textContent).toContain('First caption.')
  expect(twoArticle.textContent).toContain('A trailing note.')
  expect(twoArticle.textContent).not.toContain('$$')
})

test('a Beat-added formula body keeps its caption and shows the coloured legend instead of duplicate part bullets', async () => {
  const user = userEvent.setup()
  const formula = entry({
    id: 'beat-formula',
    kind: 'formula',
    title: 'Damping relation',
    status: 'confirmed',
    body:
      "$$m y'' + c y' + k y = 0$$\n\n" +
      'Damping relation.\n\n' +
      '- **$c$ (Damping)**: Opposes velocity — Controls decay vs oscillation.',
    symbols: [{ symbol: 'c', meaning: 'Damping', color: 'gold' }],
  })
  render(<BankModule entries={[formula]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Damping relation' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(article.querySelector('.eq-annotated')).toBeTruthy()
  expect(article.textContent).toContain('Damping relation.')
  expect(article.textContent).not.toContain('**$c$')
  const legend = within(article).getByRole('list', { name: 'Symbols in this formula' })
  const items = within(legend).getAllByRole('listitem')
  expect(items).toHaveLength(1)
  expect(items[0]).toHaveTextContent('Damping')
  expect(items[0]).toHaveTextContent('Opposes velocity')
  expect(items[0]).toHaveTextContent('Controls decay vs oscillation.')
  expect(items[0]!.textContent).not.toContain('—')
  const detail = items[0]!.querySelector('.symbol-role')
  expect(detail?.textContent).toBe('Opposes velocity')
  expect(items[0]!.querySelector('.symbol-note')?.textContent).toBe('Controls decay vs oscillation.')
  expect(items[0]!.className).toContain('pigment-gold')
  expect(article.querySelectorAll('.md-list li')).toHaveLength(0)
})

test('formula legend details split role and note from legacy dash separators without showing the dash', async () => {
  const user = userEvent.setup()
  const formula = entry({
    id: 'legacy-detail',
    kind: 'formula',
    title: 'Linear relation',
    status: 'confirmed',
    body:
      '$$y = a x + b$$\n\n' +
      '- **$a$ (Slope)**: rate of change — how steep the line is\n' +
      '- **$b$ (Intercept)**: value at zero – where the line crosses the axis\n' +
      '- **$x$ (Input)**: changing quantity -- the value fed into the rule',
    symbols: [
      { symbol: 'a', meaning: 'Slope', color: 'clay' },
      { symbol: 'b', meaning: 'Intercept', color: 'sky' },
      { symbol: 'x', meaning: 'Input', color: 'violet' },
    ],
  })
  render(<BankModule entries={[formula]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Linear relation' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  const legend = within(article).getByRole('list', { name: 'Symbols in this formula' })
  const items = within(legend).getAllByRole('listitem')
  expect(items).toHaveLength(3)
  expect(items[0]!.querySelector('.symbol-term')?.textContent).toBe('a')
  expect(items[0]!.querySelector('.symbol-meaning')?.textContent).toContain('Slope')
  expect(items[1]!.querySelector('.symbol-term')?.textContent).toBe('b')
  expect(items[1]!.querySelector('.symbol-meaning')?.textContent).toContain('Intercept')
  expect(items[2]!.querySelector('.symbol-term')?.textContent).toBe('x')
  expect(items[2]!.querySelector('.symbol-meaning')?.textContent).toContain('Input')
  for (const item of items) {
    expect(item.querySelector('small')?.textContent).not.toMatch(/[—–]|--/)
  }
  expect(items[0]!.querySelector('.symbol-role')?.textContent).toBe('rate of change')
  expect(items[0]!.querySelector('.symbol-note')?.textContent).toBe('how steep the line is')
  expect(items[1]!.querySelector('.symbol-role')?.textContent).toBe('value at zero')
  expect(items[1]!.querySelector('.symbol-note')?.textContent).toBe('where the line crosses the axis')
  expect(items[2]!.querySelector('.symbol-role')?.textContent).toBe('changing quantity')
  expect(items[2]!.querySelector('.symbol-note')?.textContent).toBe('the value fed into the rule')
})

test('formula legend details drop a leading dash separator and keep a single minus sign', async () => {
  const user = userEvent.setup()
  const formula = entry({
    id: 'leading-dash',
    kind: 'formula',
    title: 'Growth rule',
    status: 'confirmed',
    body:
      '$$y = a n$$\n\n' +
      '- **$a$ (Scale)**: – controls the starting height\n' +
      '- **$n$ (Offset)**: -- count minus one\n' +
      '- **$y$ (Result)**: x - y stays put',
    symbols: [
      { symbol: 'a', meaning: 'Scale', color: 'clay' },
      { symbol: 'n', meaning: 'Offset', color: 'sky' },
      { symbol: 'y', meaning: 'Result', color: 'violet' },
    ],
  })
  render(<BankModule entries={[formula]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Growth rule' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  const items = within(article).getAllByRole('listitem')
  expect(items).toHaveLength(3)
  expect(items[0]!.querySelector('.symbol-role')?.textContent).toBe('controls the starting height')
  expect(items[1]!.querySelector('.symbol-role')?.textContent).toBe('count minus one')
  expect(items[2]!.querySelector('.symbol-role')?.textContent).toBe('x - y stays put')
  for (const item of items) {
    expect(item.querySelector('small')?.textContent).not.toMatch(/[—–]|--/)
  }
})

test('hovering or arrowing a formula term lights its matching legend card, including a tiny symbol below the fraction bar', async () => {
  const user = userEvent.setup()
  const formula = entry({
    id: 'vc-working-ci',
    kind: 'formula',
    title: 'Two-sided 100(1 - α)% CI on μ',
    status: 'confirmed',
    pinned: true,
    body:
      '$$\\bar{x} \\pm t_{\\alpha/2,n-1}\\frac{s}{\\sqrt{n}}$$\n\n' +
      'Use when the population standard deviation is unknown.',
    symbols: [
      { symbol: '\\bar{x}', meaning: 'Sample mean', color: 'sky' },
      { symbol: 't_{\\alpha/2,n-1}', meaning: 'Critical t value with n - 1 degrees of freedom', color: 'clay' },
      { symbol: 's', meaning: 'Sample standard deviation', color: 'gold' },
      { symbol: '\\sqrt{n}', meaning: 'Square root of the sample size', color: 'violet' },
    ],
  })
  render(<BankModule entries={[formula]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Two-sided 100(1 - α)% CI on μ' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  const host = article.querySelector<HTMLElement>('.eq-annotated')!
  const math = article.querySelector<HTMLElement>('.eq-math')!
  const legend = within(article).getByRole('list', { name: 'Symbols in this formula' })
  const cards = within(legend).getAllByRole('listitem')
  const term = (part: number) => article.querySelector<HTMLElement>(`.katex-html .eq-term[data-part="${part}"]`)!
  const boxes = [rect(100, 20, 28, 20), rect(134, 20, 38, 20), rect(184, 10, 6, 10), rect(194, 20, 18, 24)]
  boxes.forEach((box, part) => {
    term(part).getBoundingClientRect = () => box
  })

  fireEvent.pointerMove(math, { clientX: 187, clientY: 15 })
  expect(cards[2]).toHaveClass('is-active', 'active')
  expect(cards.filter((card) => card.classList.contains('is-active'))).toHaveLength(1)
  expect(term(2)).toHaveClass('active')
  expect(article.querySelector('.eq-tip')?.textContent).toContain('Sample standard deviation')

  fireEvent.pointerMove(math, { clientX: 203, clientY: 35 })
  expect(cards[3]).toHaveClass('is-active')
  expect(cards[2]).not.toHaveClass('is-active')
  expect(term(3)).toHaveClass('active')

  fireEvent.pointerMove(math, { clientX: 500, clientY: 300 })
  expect(article.querySelector('.eq-tip')).toBeNull()
  expect(cards.some((card) => card.classList.contains('is-active'))).toBe(false)
  expect(article.querySelector('.eq-term.active')).toBeNull()

  act(() => math.focus())
  expect(cards[0]).toHaveClass('is-active')
  await user.keyboard('{ArrowRight}')
  expect(cards[1]).toHaveClass('is-active')
  expect(cards[0]).not.toHaveClass('is-active')
  await user.keyboard('{ArrowRight}{ArrowRight}')
  expect(cards[3]).toHaveClass('is-active')
  await user.keyboard('{ArrowLeft}')
  expect(cards[2]).toHaveClass('is-active')
  await user.keyboard('{Escape}')
  expect(cards.some((card) => card.classList.contains('is-active'))).toBe(false)

  fireEvent.pointerEnter(cards[3]!)
  expect(term(3)).toHaveClass('active')
  expect(cards[3]).toHaveClass('is-active')
  fireEvent.pointerLeave(cards[3]!)
  expect(term(3)).not.toHaveClass('active')
  expect(host.querySelector('.eq-term.active')).toBeNull()

  fireEvent.pointerLeave(host)
})

test('a full stacked fraction highlights its own legend card from term and card hover', async () => {
  const user = userEvent.setup()
  const fraction = '\\frac{s}{\\sqrt{n}}'
  const formula = entry({
    id: 'stacked-fraction',
    kind: 'formula',
    title: 'Standard error',
    status: 'confirmed',
    body: `$$${fraction}$$`,
    symbols: [{ symbol: fraction, meaning: 'Standard error', color: 'violet' }],
  })
  render(<BankModule entries={[formula]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Standard error' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  const term = article.querySelector<HTMLElement>('.katex-html .eq-term[data-part="0"]')!
  const card = within(article).getByRole('listitem')
  expect(term).toHaveClass('eq-stacked')
  const fullBox = rect(100, 10, 30, 40)
  term.getBoundingClientRect = () => fullBox
  const math = article.querySelector<HTMLElement>('.eq-math')!
  // The bottom of the box is the denominator, which the highlight must still cover.
  fireEvent.pointerMove(math, { clientX: 115, clientY: 46 })
  expect(term).toHaveClass('active')
  expect(card).toHaveClass('is-active')
  fireEvent.pointerLeave(article.querySelector('.eq-annotated')!)
  expect(term).not.toHaveClass('active')
  expect(card).not.toHaveClass('is-active')

  fireEvent.pointerEnter(card)
  expect(term).toHaveClass('active')
  expect(card).toHaveClass('is-active')
  fireEvent.pointerLeave(card)
  expect(term).not.toHaveClass('active')
})

test('formula term highlights keep KaTeX spacing and the Bank keeps one scroll area', () => {
  const read = (file: string) => readFileSync(new URL('../src/ui/' + file, import.meta.url), 'utf8')
  const beat = read('beat.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const bankCss = read('bank-module.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const termStyle = /\.eq-math \.eq-term\s*\{([^}]*)\}/.exec(beat)?.[1] ?? ''
  expect(termStyle).not.toMatch(/(?:^|;)\s*(?:display|min-width|padding-(?:left|right)|margin-(?:left|right))\s*:/)
  expect(beat).toMatch(/\.eq-math \.eq-term\.eq-stacked\s*\{[^}]*display:\s*inline-block/)
  const moduleStyle = [...bankCss.matchAll(/\.bank-module\s*\{([^}]*)\}/g)].map((match) => match[1]).join(';')
  const listStyle = [...bankCss.matchAll(/\.bank-module \.bank-module-list\s*\{([^}]*)\}/g)]
    .map((match) => match[1])
    .join(';')
  expect(moduleStyle).toMatch(/overflow-y:\s*auto/)
  expect(listStyle).toMatch(/overflow:\s*visible/)
})

test('a learner bullet about a symbol keeps all its words, and the plain list stays when the body covers only some symbols', async () => {
  const user = userEvent.setup()
  const edited = entry({
    id: 'edited-formula',
    kind: 'formula',
    title: 'Decay rule',
    status: 'confirmed',
    body: '$$y = a e^{-bt}$$\n\n- $a$ first term — controls the start',
    symbols: [
      { symbol: 'a', meaning: 'first term' },
      { symbol: 'b', meaning: 'decay rate' },
    ],
  })
  render(<BankModule entries={[edited]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Decay rule' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(article.textContent).toContain('controls the start')
  expect(article.textContent).toContain('decay rate')
})

test('a rule keeps its plain symbols list unless the body already lists every symbol', async () => {
  const user = userEvent.setup()
  const symbols = [
    { symbol: 'a', meaning: 'first term' },
    { symbol: 'b', meaning: 'decay rate' },
  ]
  const partly = entry({
    id: 'partly',
    kind: 'rule',
    title: 'Partly listed',
    status: 'confirmed',
    body: 'Shrinks each step.\n\n- $a$ first term, sets the start',
    symbols,
  })
  const fully = entry({
    id: 'fully',
    kind: 'rule',
    title: 'Fully listed',
    status: 'confirmed',
    body: 'Shrinks each step.\n\n- $a$ first term, sets the start\n- $b$ decay rate, sets the speed',
    symbols,
  })
  render(<BankModule entries={[partly, fully]} onClose={() => {}} />)
  const partArticle = screen.getByRole('article', { name: 'Partly listed' })
  await user.click(partArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(partArticle.querySelector('.eq-annotated')).toBeNull()
  expect(partArticle.querySelectorAll('.bank-symbols li')).toHaveLength(2)
  const fullArticle = screen.getByRole('article', { name: 'Fully listed' })
  await user.click(fullArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(fullArticle.querySelector('.bank-symbols')).toBeNull()
  expect(fullArticle.textContent).toContain('sets the speed')
})

test('a formula keeps Beat-chosen symbol colours, while old entries still use the positional order', async () => {
  const user = userEvent.setup()
  const colored = entry({
    id: 'colored',
    kind: 'formula',
    title: 'Coloured choices',
    status: 'confirmed',
    body: '$$a = b$$',
    symbols: [
      { symbol: 'a', meaning: 'first term', color: 'clay' },
      { symbol: 'b', meaning: 'second term', color: 'sky' },
    ],
  })
  const old = entry({
    id: 'old',
    kind: 'formula',
    title: 'Old colours',
    status: 'confirmed',
    body: '$$c = d$$',
    symbols: [
      { symbol: 'c', meaning: 'third term' },
      { symbol: 'd', meaning: 'fourth term' },
    ],
  })
  render(<BankModule entries={[colored, old]} onClose={() => {}} />)
  const coloredArticle = screen.getByRole('article', { name: 'Coloured choices' })
  await user.click(coloredArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(coloredArticle.querySelector('.eq-term[data-part="0"]')!.className).toContain('pigment-clay')
  expect(coloredArticle.querySelector('.eq-term[data-part="1"]')!.className).toContain('pigment-sky')
  const coloredLegend = within(coloredArticle).getByRole('list', { name: 'Symbols in this formula' })
  const coloredItems = within(coloredLegend).getAllByRole('listitem')
  expect(coloredItems[0]!.className).toContain('pigment-clay')
  expect(coloredItems[1]!.className).toContain('pigment-sky')

  const oldArticle = screen.getByRole('article', { name: 'Old colours' })
  await user.click(oldArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(oldArticle.querySelector('.eq-term[data-part="0"]')!.className).toContain('pigment-mint')
  expect(oldArticle.querySelector('.eq-term[data-part="1"]')!.className).toContain('pigment-gold')
})

test('keeping an expanded suggestion reports the kept entry as read; collapsed or refused keeps do not', async () => {
  const user = userEvent.setup()
  const onEntryRead = vi.fn()
  const onConfirm = vi.fn<(id: string) => string | undefined>(() => undefined)
  const suggestion = entry({
    id: 's1',
    title: 'Suggestion',
    body: 'x = y',
    status: 'unverified',
    by: 'teacher',
    source: { kind: 'teacher', label: 'From the teacher' },
  })
  const first = render(
    <BankModule entries={[suggestion]} onClose={() => {}} onConfirm={onConfirm} onEntryRead={onEntryRead} />,
  )
  const article = screen.getByRole('article', { name: 'Suggestion' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(onEntryRead).not.toHaveBeenCalled()
  await user.click(within(article).getByRole('button', { name: 'Keep' }))
  expect(onConfirm).toHaveBeenCalledWith('s1')
  expect(onEntryRead).toHaveBeenCalledWith(expect.objectContaining({ id: 's1', status: 'confirmed' }))
  first.unmount()

  onEntryRead.mockClear()
  onConfirm.mockClear()
  const collapsed = render(
    <BankModule entries={[suggestion]} onClose={() => {}} onConfirm={onConfirm} onEntryRead={onEntryRead} />,
  )
  await user.click(within(screen.getByRole('article', { name: 'Suggestion' })).getByRole('button', { name: 'Keep' }))
  expect(onEntryRead).not.toHaveBeenCalled()
  collapsed.unmount()

  onEntryRead.mockClear()
  onConfirm.mockReturnValueOnce('That entry is already kept.')
  render(
    <BankModule entries={[suggestion]} onClose={() => {}} onConfirm={onConfirm} onEntryRead={onEntryRead} />,
  )
  const refused = screen.getByRole('article', { name: 'Suggestion' })
  await user.click(refused.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  await user.click(within(refused).getByRole('button', { name: 'Keep' }))
  expect(screen.getByRole('alert')).toHaveTextContent('That entry is already kept.')
  expect(onEntryRead).not.toHaveBeenCalled()
})

test('Remove and Keep replace the row in place with an inline Undo that takes focus and restores it', async () => {
  const user = userEvent.setup()
  function Harness({ initial }: { initial: BankEntry[] }) {
    const [entries, setEntries] = useState(initial)
    const prior = useRef(new Map<string, { entry: BankEntry; index: number }>())
    const restore = (id: string) => {
      const saved = prior.current.get(id)
      if (!saved) return 'Nothing to undo.'
      prior.current.delete(id)
      setEntries((current) => {
        const without = current.filter((item) => item.id !== id)
        const next = [...without]
        next.splice(Math.min(saved.index, next.length), 0, saved.entry)
        return next
      })
      return undefined
    }
    return (
      <BankModule
        entries={entries}
        onClose={() => {}}
        onRemove={(id) => {
          const index = entries.findIndex((item) => item.id === id)
          if (index >= 0) prior.current.set(id, { entry: entries[index]!, index })
          setEntries((current) => current.filter((item) => item.id !== id))
          return undefined
        }}
        onConfirm={(id) => {
          const index = entries.findIndex((item) => item.id === id)
          if (index >= 0) prior.current.set(id, { entry: entries[index]!, index })
          setEntries((current) =>
            current.map((item) => (item.id === id ? { ...item, status: 'confirmed' as const, pinned: true } : item)),
          )
          return undefined
        }}
        onUndo={restore}
      />
    )
  }
  const newest = entry({ id: 'newest', title: 'Newest', body: 'x = 3', status: 'confirmed', createdAt: 3 })
  const middle = entry({ id: 'middle', title: 'Middle', body: 'x = 2', status: 'confirmed', createdAt: 2 })
  const oldest = entry({ id: 'oldest', title: 'Oldest', body: 'x = 1', status: 'confirmed', createdAt: 1 })
  render(<Harness initial={[oldest, middle, newest]} />)

  const newestRemove = within(screen.getByRole('article', { name: 'Newest' })).getByRole('button', { name: 'Remove' })
  newestRemove.focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Newest' })).toBeNull())
  const undo = screen.getByRole('button', { name: 'Undo' })
  expect(undo).toHaveFocus()
  expect(screen.getByText(/Removed/).textContent).toContain('Removed Newest')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.getByRole('article', { name: 'Newest' })).toBeVisible())
  expect(screen.getByRole('article', { name: 'Newest' }).querySelector('button.bank-module-toggle')).toHaveFocus()

  // Removing another entry replaces the previous Undo row: there is only ever one inline Undo.
  const oldestRemove = within(screen.getByRole('article', { name: 'Oldest' })).getByRole('button', { name: 'Remove' })
  oldestRemove.focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Oldest' })).toBeNull())
  expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1)
  expect(document.querySelector('.bank-inline-undo')?.textContent).toContain('Removed Oldest')
  const lastRemove = within(screen.getByRole('article', { name: 'Middle' })).getByRole('button', { name: 'Remove' })
  lastRemove.focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Middle' })).toBeNull())
  expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1)
  expect(document.querySelector('.bank-inline-undo')?.textContent).toContain('Removed Middle')
})

test('keeping a suggestion with the keyboard moves focus to its Undo and Undo turns it back into a suggestion', async () => {
  const user = userEvent.setup()
  function Harness({ initial }: { initial: BankEntry[] }) {
    const [entries, setEntries] = useState(initial)
    const prior = useRef(new Map<string, { entry: BankEntry; index: number }>())
    return (
      <BankModule
        entries={entries}
        onClose={() => {}}
        onConfirm={(id) => {
          const index = entries.findIndex((item) => item.id === id)
          if (index >= 0) prior.current.set(id, { entry: entries[index]!, index })
          setEntries((current) =>
            current.map((item) => (item.id === id ? { ...item, status: 'confirmed' as const, pinned: true } : item)),
          )
          return undefined
        }}
        onUndo={(id) => {
          const saved = prior.current.get(id)
          if (!saved) return 'Nothing to undo.'
          prior.current.delete(id)
          setEntries((current) => current.map((item) => (item.id === id ? saved.entry : item)))
          return undefined
        }}
      />
    )
  }
  const first = entry({
    id: 's1',
    title: 'Suggested one',
    body: 'x = 1',
    status: 'unverified',
    by: 'teacher',
    source: { kind: 'teacher', label: 'From the teacher' },
    createdAt: 2,
  })
  const second = entry({
    id: 's2',
    title: 'Suggested two',
    body: 'x = 2',
    status: 'unverified',
    by: 'teacher',
    source: { kind: 'teacher', label: 'From the teacher' },
    createdAt: 1,
  })
  render(<Harness initial={[first, second]} />)
  const keep = within(screen.getByRole('article', { name: 'Suggested one' })).getByRole('button', { name: 'Keep' })
  keep.focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus())
  expect(document.querySelector('.bank-inline-undo')?.textContent).toContain('Kept Suggested one')
  await user.keyboard('{Enter}')
  await waitFor(() => expect(screen.getByRole('article', { name: 'Suggested one' })).toBeVisible())
  expect(within(screen.getByRole('article', { name: 'Suggested one' })).getByRole('button', { name: 'Keep' })).toBeVisible()
})

test('the inline Undo row stays for at least eight seconds after Remove', async () => {
  vi.useFakeTimers()
  try {
    function Harness() {
      const [entries, setEntries] = useState([
        entry({ id: 'gone', title: 'Gone', body: 'x = 1', status: 'confirmed' }),
      ])
      return (
        <BankModule
          entries={entries}
          onClose={() => {}}
          onRemove={(id) => {
            setEntries((current) => current.filter((item) => item.id !== id))
            return undefined
          }}
          onUndo={() => undefined}
        />
      )
    }
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(8000))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  } finally {
    vi.useRealTimers()
  }
})

test('a formula with no symbols renders its body plainly, and symbol notes render bare LaTeX', async () => {
  const user = userEvent.setup()
  const plain = entry({
    id: 'plain',
    kind: 'formula',
    title: 'Plain formula',
    body: '$$x = y + 1$$',
    symbols: undefined,
    status: 'confirmed',
  })
  const notes = entry({
    id: 'notes',
    kind: 'rule',
    title: 'Critical value note',
    body: '- Use $z_{\\alpha/2}$ when σ is known — otherwise $t$',
    symbols: [{ symbol: 'z_{\\alpha/2}', meaning: 'critical value' }],
    status: 'confirmed',
  })
  render(<BankModule entries={[plain, notes]} onClose={() => {}} />)
  const plainArticle = screen.getByRole('article', { name: 'Plain formula' })
  await user.click(plainArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(plainArticle.querySelector('.eq-annotated')).toBeNull()
  expect(plainArticle.querySelector('.formula')).toBeTruthy()
  const noteArticle = screen.getByRole('article', { name: 'Critical value note' })
  await user.click(noteArticle.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  expect(noteArticle.querySelectorAll('.md-list .formula')).toHaveLength(2)
  expect(noteArticle.querySelector('.bank-symbols .formula')).toBeTruthy()
  expect(noteArticle.querySelector('.md-list li')!.textContent).toContain('known\u00a0— otherwise')
})

test('a formula added with Add to bank is in /f at once, newest first, and narrows with the query', async () => {
  const user = userEvent.setup()
  const { flush } = room(beatSubject())
  await user.click(screen.getByRole('button', { name: 'Add to bank: Standard error' }))
  await waitFor(async () => expect((await flush())?.bank?.[0]?.status).toBe('confirmed'))
  await user.click(screen.getByRole('button', { name: 'Add to bank: Margin of error' }))
  await waitFor(async () => expect((await flush())?.bank).toHaveLength(2))
  const composer = screen.getByLabelText('Ask the teacher')
  await user.type(composer, '/f ')
  let list = await screen.findByRole('listbox', { name: 'Bank matches' })
  let options = within(list).getAllByRole('option')
  expect(options[0]).toHaveTextContent('Margin of error')
  expect(options[1]).toHaveTextContent('Standard error')
  expect(options.at(-1)).toHaveTextContent('Open the Bank')
  await user.type(composer, 'standard')
  list = await screen.findByRole('listbox', { name: 'Bank matches' })
  options = within(list).getAllByRole('option')
  expect(within(list).getByRole('option', { name: /Standard error/ })).toBeVisible()
  expect(options).toHaveLength(2)
  expect(options.at(-1)).toHaveTextContent('Search the Bank for “standard”')
})

test('working set groups pinned kept entries after Suggested, with Pin and Unpin on each entry', async () => {
  const user = userEvent.setup()
  function Harness({ initial }: { initial: BankEntry[] }) {
    const [entries, setEntries] = useState(initial)
    return (
      <BankModule
        entries={entries}
        onClose={() => {}}
        onPin={(id, pinned) => {
          setEntries((current) =>
            current.map((item) => {
              if (item.id !== id) return item
              if (pinned) return { ...item, pinned: true }
              const copy = { ...item }
              delete copy.pinned
              return copy
            }),
          )
          return undefined
        }}
        onUndo={() => undefined}
      />
    )
  }
  render(
    <Harness
      initial={[
        entry({ id: 'pinned', title: 'Pinned one', body: 'x = 1', status: 'confirmed', pinned: true, createdAt: 1 }),
        entry({ id: 'loose', title: 'Loose one', body: 'x = 2', status: 'confirmed', createdAt: 3 }),
        entry({
          id: 'suggested',
          title: 'Suggested one',
          body: 'x = 3',
          status: 'unverified',
          by: 'teacher',
          source: { kind: 'teacher', label: 'From the teacher' },
          createdAt: 2,
        }),
      ]}
    />,
  )
  const suggestedRegion = screen.getByRole('region', { name: 'Suggested — keep or remove' })
  const working = screen.getByRole('region', { name: 'Pinned' })
  const pinnedArticle = within(working).getByRole('article', { name: 'Pinned one' })
  const looseArticle = screen.getByRole('article', { name: 'Loose one' })
  expect(suggestedRegion.compareDocumentPosition(working) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(working.compareDocumentPosition(looseArticle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  await user.click(within(looseArticle).getByRole('button', { name: 'Pin' }))
  await waitFor(() =>
    expect(within(screen.getByRole('region', { name: 'Pinned' })).getByRole('article', { name: 'Loose one' })).toBeVisible(),
  )
  const stillPinned = within(screen.getByRole('region', { name: 'Pinned' })).getByRole('article', {
    name: 'Pinned one',
  })
  await user.click(within(stillPinned).getByRole('button', { name: 'Unpin' }))
  await waitFor(() =>
    expect(
      within(screen.getByRole('region', { name: 'Pinned' })).queryByRole('article', { name: 'Pinned one' }),
    ).not.toBeInTheDocument(),
  )
  expect(screen.getByRole('article', { name: 'Pinned one' })).toBeVisible()
})

test('/f on a confirmed entry opens the Bank module expanded and focused even when it was minimized', async () => {
  const user = userEvent.setup()
  const base: Subject = {
    ...newSubject('stats-1', 'Statistics'),
    bank: [entry({ id: 'b-pred', title: 'Prediction interval', body: 'PI = y ± t s', status: 'confirmed' })],
  }
  const opened = openBankModule(base, 5)
  const minimized = minimizeModule(opened.data, opened.moduleId)
  const { flush } = room(minimized)
  await user.type(screen.getByLabelText('Ask the teacher'), '/f pred{Enter}')
  const search = await screen.findByRole('searchbox', { name: 'Search the bank' })
  const module = search.closest('[data-tile-id]') as HTMLElement
  const article = await within(module).findByRole('article', { name: 'Prediction interval' })
  const toggle = article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await waitFor(() => expect(toggle).toHaveFocus())
  expect(search).toHaveValue('')
  const saved = await flush()
  const bankMod = saved?.workspace?.modules.find((item) => item.id === opened.moduleId)
  expect(bankMod).toMatchObject({ open: true })
  expect(bankMod?.minimized).toBeUndefined()
})

test('an inline Undo passes the exact token and succeeds while latest, refuses once superseded', async () => {
  const user = userEvent.setup()
  const seen: string[] = []
  const suggestion = entry({
    id: 's1',
    title: 'Suggested',
    body: 'x = 1',
    status: 'unverified',
    by: 'teacher',
    source: { kind: 'teacher', label: 'From the teacher' },
  })
  function Harness() {
    const [entries, setEntries] = useState([suggestion])
    const latest = useRef('keep-0')
    const keeps = useRef(0)
    return (
      <>
        <BankModule
          entries={entries}
          onClose={() => {}}
          onConfirm={() => {
            latest.current = 'keep-' + ++keeps.current
            setEntries((current) => current.map((item) => ({ ...item, status: 'confirmed' as const, pinned: true })))
            return undefined
          }}
          onUndo={(token) => {
            seen.push(token)
            if (token !== latest.current) {
              return 'That bank change is no longer the latest for this entry, so it cannot be undone.'
            }
            setEntries((current) => current.map((item) => ({ ...item, status: 'unverified' as const })))
            return undefined
          }}
          tokenFor={() => latest.current}
        />
        <button
          type="button"
          onClick={() => {
            latest.current = 'pin-9'
            setEntries((current) => current.map((item) => ({ ...item, status: 'confirmed' as const })))
          }}
        >
          Supersede
        </button>
      </>
    )
  }
  render(<Harness />)
  await user.click(screen.getByRole('button', { name: 'Keep' }))
  expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Keep' })).toBeVisible())
  expect(seen).toEqual(['keep-1'])
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(screen.getByRole('article', { name: 'Suggested' }).querySelector('.bank-status')).not.toBeNull()

  await user.click(screen.getByRole('button', { name: 'Keep' }))
  expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Supersede' }))
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('no longer the latest')
  expect(seen).toEqual(['keep-1', 'keep-2'])
  // The row cleared, and the later change was not undone: the entry is still kept.
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Suggested' })).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByRole('article', { name: 'Suggested' }).querySelector('.bank-status')).toBeNull()
})

test('a cleared Undo row hands focus to the next entry instead of the body', async () => {
  vi.useFakeTimers()
  try {
    function Harness() {
      const [entries, setEntries] = useState([
        entry({ id: 'gone', title: 'Gone', body: 'x = 1', status: 'confirmed', createdAt: 2 }),
        entry({ id: 'next', title: 'Next', body: 'x = 2', status: 'confirmed', createdAt: 1 }),
      ])
      return (
        <BankModule
          entries={entries}
          onClose={() => {}}
          onRemove={(id) => {
            setEntries((current) => current.filter((item) => item.id !== id))
            return undefined
          }}
          onUndo={() => undefined}
          tokenFor={(id) => 'token-' + id}
        />
      )
    }
    render(<Harness />)
    fireEvent.click(within(screen.getByRole('article', { name: 'Gone' })).getByRole('button', { name: 'Remove' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus()
    act(() => vi.advanceTimersByTime(10_000))
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Next' })).getByRole('button', { name: 'Next' })).toHaveFocus()
  } finally {
    vi.useRealTimers()
  }
})

test('a refused Undo clears the row, says why, and keeps focus in the list', async () => {
  const user = userEvent.setup()
  function Harness() {
    const [entries, setEntries] = useState([
      entry({ id: 'gone', title: 'Gone', body: 'x = 1', status: 'confirmed', createdAt: 2 }),
      entry({ id: 'next', title: 'Next', body: 'x = 2', status: 'confirmed', createdAt: 1 }),
    ])
    return (
      <BankModule
        entries={entries}
        onClose={() => {}}
        onRemove={(id) => {
          setEntries((current) => current.filter((item) => item.id !== id))
          return undefined
        }}
        onUndo={() => 'That bank entry is no longer in the bank, so this cannot be undone.'}
        tokenFor={(id) => 'token-' + id}
      />
    )
  }
  render(<Harness />)
  await user.click(within(screen.getByRole('article', { name: 'Gone' })).getByRole('button', { name: 'Remove' }))
  await user.click(screen.getByRole('button', { name: 'Undo' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('cannot be undone')
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(within(screen.getByRole('article', { name: 'Next' })).getByRole('button', { name: 'Next' })).toHaveFocus()
})

test('History undoing the same change clears its inline Undo row', async () => {
  const user = userEvent.setup()
  function Harness() {
    const [entries, setEntries] = useState([
      entry({ id: 'gone', title: 'Gone', body: 'x = 1', status: 'confirmed' }),
    ])
    const [undone, setUndone] = useState<{ token: string; nonce: number }>()
    return (
      <>
        <BankModule
          entries={entries}
          onClose={() => {}}
          onRemove={(id) => {
            setEntries((current) => current.filter((item) => item.id !== id))
            return undefined
          }}
          onUndo={() => {
            setEntries([entry({ id: 'gone', title: 'Gone', body: 'x = 1', status: 'confirmed' })])
            return undefined
          }}
          tokenFor={() => 'token-gone'}
          undone={undone}
        />
        <button type="button" onClick={() => setUndone({ token: 'token-gone', nonce: 1 })}>
          History Undo
        </button>
      </>
    )
  }
  render(<Harness />)
  await user.click(screen.getByRole('button', { name: 'Remove' }))
  expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'History Undo' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument())
})

test('controls whose callbacks are not wired are not rendered, and no row promises an Undo', async () => {
  const user = userEvent.setup()
  const suggestion = entry({ id: 's1', title: 'Suggested', body: 'x = 1', status: 'unverified', by: 'teacher' })
  const bare = render(<BankModule entries={[suggestion]} onClose={() => {}} />)
  expect(screen.queryByRole('button', { name: 'Keep' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Pin' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  bare.unmount()

  render(
    <BankModule
      entries={[entry({ id: 'kept', title: 'Kept', body: 'x = 2', status: 'confirmed' })]}
      onClose={() => {}}
      onRemove={() => undefined}
    />,
  )
  await user.click(screen.getByRole('button', { name: 'Remove' }))
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('a reveal makes its own entry active and scrolls it, never the first entry first', async () => {
  const scrolls: string[] = []
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolls.push(this.getAttribute('data-bank-entry-id') ?? this.id)
  }
  try {
    const first = entry({ id: 'first', title: 'First', body: 'x = 1', status: 'confirmed', createdAt: 2 })
    const second = entry({ id: 'second', title: 'Second', body: 'x = 2', status: 'confirmed', createdAt: 1 })
    const view = render(<BankModule entries={[first, second]} onClose={() => {}} />)
    await waitFor(() => expect(scrolls).toContain('first'))
    scrolls.length = 0
    view.rerender(
      <BankModule entries={[first, second]} onClose={() => {}} highlight={{ entryId: 'second', nonce: 1 }} />,
    )
    await waitFor(() => expect(scrolls).toEqual(['second']))
    expect(screen.getByRole('article', { name: 'Second' }).className).toContain('is-active')
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})


test('a reveal clears the search before computing its active entry', async () => {
  const older = entry({ id: 'older', title: 'Older', body: 'x = 1', status: 'confirmed', createdAt: 1 })
  const newer = entry({ id: 'newer', title: 'Newer', body: 'x = 2', status: 'confirmed', createdAt: 2 })
  const view = render(
    <BankModule entries={[older, newer]} onClose={() => {}} request={{ query: 'newer', nonce: 1 }} />,
  )
  expect(screen.getByRole('article', { name: 'Newer' }).className).toContain('is-active')
  view.rerender(
    <BankModule entries={[older, newer]} onClose={() => {}} highlight={{ entryId: 'older', nonce: 2 }} />,
  )
  await waitFor(() => expect(screen.getByRole('article', { name: 'Older' }).className).toContain('is-active'))
  expect(screen.getByRole('article', { name: 'Newer' }).className).not.toContain('is-active')
})

test('a fresh mount with a non-first highlight scrolls only the revealed entry, never the first', async () => {
  const scrolls: string[] = []
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolls.push(this.getAttribute('data-bank-entry-id') ?? this.id)
  }
  try {
    const first = entry({ id: 'first', title: 'First', body: 'x = 1', status: 'confirmed', createdAt: 2 })
    const second = entry({ id: 'second', title: 'Second', body: 'x = 2', status: 'confirmed', createdAt: 1 })
    render(
      <BankModule
        entries={[first, second]}
        onClose={() => {}}
        highlight={{ entryId: 'second', nonce: 1, focus: true }}
      />,
    )
    await waitFor(() => expect(scrolls).toEqual(['second']))
    expect(screen.getByRole('article', { name: 'Second' }).className).toContain('is-active')
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})

test('after revealing the first entry, ArrowDown scrolls the next row', async () => {
  const scrolls: string[] = []
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolls.push(this.getAttribute('data-bank-entry-id') ?? this.id)
  }
  try {
    const first = entry({ id: 'first', title: 'First', body: 'x = 1', status: 'confirmed', createdAt: 2 })
    const second = entry({ id: 'second', title: 'Second', body: 'x = 2', status: 'confirmed', createdAt: 1 })
    render(
      <BankModule
        entries={[first, second]}
        onClose={() => {}}
        highlight={{ entryId: 'first', nonce: 1 }}
      />,
    )
    await waitFor(() => expect(scrolls).toContain('first'))
    expect(screen.getByRole('article', { name: 'First' }).className).toContain('is-active')
    scrolls.length = 0
    const search = screen.getByRole('searchbox', { name: 'Search the bank' })
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    await waitFor(() => expect(scrolls).toContain('second'))
    expect(screen.getByRole('article', { name: 'Second' }).className).toContain('is-active')
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})
test('a plain symbol list is a pigment-outlined term-over-meaning card with a readable separator', async () => {
  const user = userEvent.setup()
  const note = entry({
    id: 'plain-symbols',
    kind: 'rule',
    title: 'Spread',
    body: 'The spread is written with the population symbol.',
    status: 'confirmed',
    symbols: [{ symbol: 'σ', meaning: 'population standard deviation' }],
  })
  render(<BankModule entries={[note]} onClose={() => {}} />)
  const article = screen.getByRole('article', { name: 'Spread' })
  await user.click(article.querySelector<HTMLButtonElement>('button.bank-module-toggle')!)
  const card = article.querySelector<HTMLElement>('.bank-symbols .symbol-card')!
  expect(card.className).toContain('pigment-mint')
  expect(card.querySelector('.symbol-term')?.textContent).toBe('σ')
  expect(card.textContent).toMatch(/σ\s*:\s*population standard deviation/)
})

test('the exam sheet can embed inline as a page section without taking focus from the page', () => {
  const outside = document.createElement('button')
  document.body.appendChild(outside)
  outside.focus()
  try {
    const data: Subject = {
      ...newSubject('stats-sheet', 'Statistics'),
      bank: [entry({ id: 'a', title: 'Integrating factor', status: 'confirmed', body: '\\mu(x) = e^{\\int P(x)\\,dx}' })],
    }
    render(<SheetPanel inline data={data} close={() => {}} save={() => undefined} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Exam sheet' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Exam sheet' })).toBeVisible()
    expect(screen.getByRole('searchbox', { name: 'Search kept entries' })).not.toHaveFocus()
    expect(outside).toHaveFocus()
  } finally {
    outside.remove()
  }
})

test('the desk Bank opens recall and sheet building without slash commands', async () => {
  const user = userEvent.setup()
  const sheet = vi.fn()
  render(<BankModule entries={[entry({status: 'confirmed'})]} onClose={vi.fn()}
    onSheet={sheet} drill={{record: vi.fn(), finish: vi.fn()}} />)
  await user.click(screen.getByRole('button', {name: 'Build exam sheet'}))
  expect(sheet).toHaveBeenCalledOnce()
  await user.click(screen.getByRole('button', {name: 'Start recall drill'}))
  expect(await screen.findByRole('heading', {name: 'Recall drill'})).toBeVisible()
})

test('keeping the seeded vc-suggested-se keeps Undo visible above its regrouped entry and restores it', async () => {
  const user = userEvent.setup()
  const seed = exampleBank
  const seeded = seed.find((item) => item.id === 'vc-suggested-se')!
  expect(seeded.title).toBe('Standard error of the mean')
  render(<VisualBankLab lab={{ kind: 'bank', mode: 'suggested' }} />)

  const suggested = screen.getByRole('region', { name: 'Suggested — keep or remove' })
  const article = within(suggested).getByRole('article', { name: 'Standard error of the mean' })
  await user.click(within(article).getByRole('button', { name: 'Keep' }))

  // The entry regroups into kept entries, but the immediate Undo stays at the top of the Bank.
  await waitFor(() =>
    expect(
      within(screen.getByRole('region', { name: 'Suggested — keep or remove' })).queryByRole('article', {
        name: 'Standard error of the mean',
      }),
    ).not.toBeInTheDocument(),
  )
  const moved = screen.getByRole('article', { name: 'Standard error of the mean' })
  expect(moved).toBeVisible()
  expect(within(moved).queryByText('Suggested')).not.toBeInTheDocument()
  const undo = screen.getByRole('button', { name: 'Undo' })
  expect(undo).toBeVisible()
  expect(undo).toHaveFocus()
  expect(undo.closest('.bank-module-undo')).not.toBeNull()
  expect(undo.closest('[data-bank-entry-id]')).toBeNull()
  expect(undo.closest('.bank-module-suggested, .bank-module-working')).toBeNull()
  expect(screen.getByText(/Kept/).closest('.bank-inline-undo')?.textContent).toContain(
    'Kept Standard error of the mean',
  )

  await user.click(undo)
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument())
  const restored = within(screen.getByRole('region', { name: 'Suggested — keep or remove' })).getByRole(
    'article',
    { name: 'Standard error of the mean' },
  )
  expect(within(restored).getByRole('button', { name: 'Keep' })).toBeVisible()
  expect(within(restored).getByText('Suggested')).toBeVisible()
})

test('the visual Bank lab exposes History beside the Bank and its Undo clears the inline feedback', async () => {
  const user = userEvent.setup()
  render(<VisualBankLab lab={{ kind: 'bank', mode: 'suggested' }} />)
  const article = screen.getByRole('article', { name: 'Standard error of the mean' })
  await user.click(within(article).getByRole('button', { name: 'Keep' }))

  const historyButton = screen.getByRole('button', { name: 'History' })
  expect(historyButton).toBeVisible()
  await user.click(historyButton)
  const history = screen.getByRole('region', { name: 'History' })
  expect(history).toHaveTextContent('Bank entry kept · Standard error of the mean')
  expect(history).toHaveTextContent('Undo works until you close this subject.')
  await user.click(within(history).getByRole('button', { name: 'Undo change' }))

  await waitFor(() =>
    expect(within(screen.getByRole('region', { name: 'Suggested — keep or remove' })).getByRole('article', {
      name: 'Standard error of the mean',
    })).toBeVisible(),
  )
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  expect(screen.queryByText(/Bank entry kept/)).not.toBeInTheDocument()
})

test('a Bank module with History access offers it in the toolbar and keeps the Undo line named', async () => {
  const user = userEvent.setup()
  const onHistory = vi.fn()
  const suggestion = entry({ id: 's1', title: 'Suggested', body: 'x = 1', status: 'unverified', by: 'teacher' })
  render(
    <BankModule
      entries={[suggestion]}
      onClose={() => {}}
      onConfirm={() => undefined}
      onUndo={() => undefined}
      tokenFor={() => 'token-s1'}
      onHistory={onHistory}
    />,
  )
  await user.click(screen.getByRole('button', { name: 'Keep' }))
  await user.click(screen.getByRole('button', { name: 'History' }))
  expect(onHistory).toHaveBeenCalledOnce()
})
