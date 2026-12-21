import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { useRef, useState } from 'react'
import type { BankEntry } from '../src/contracts'
import { BankModule } from '../src/ui/BankModule'
import { newSubject } from '../src/app'
import type { Subject } from '../src/contracts'
import { useBankState } from '../src/ui/useBankState'
import { BankSuggestionOffer, type SuggestionRow } from '../src/ui/BankSuggestionOffer'

type RowState = 'suggested' | 'kept' | 'removed' | 'dismissed'

function Harness({ initial }: { initial: { id: string; title: string }[] }) {
  const [states, setStates] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(initial.map((row) => [row.id, 'suggested' as RowState])),
  )
  const [keptAt, setKeptAt] = useState<Record<string, number>>({})
  const bank: BankEntry[] = initial.flatMap((row) => {
    const state = states[row.id]!
    if (state === 'removed' || state === 'dismissed') return []
    return [
      {
        id: row.id,
        kind: 'formula',
        title: row.title,
        body: 'x = 1',
        source: { kind: 'teacher', label: 'From the teacher' },
        status: state === 'kept' ? ('confirmed' as const) : ('unverified' as const),
        by: 'teacher',
        createdAt: 1,
        updatedAt: 1,
      },
    ]
  })
  const dismissed = new Set(initial.filter((row) => states[row.id] === 'dismissed').map((row) => row.id))
  const reveal = vi.fn()
  const revealMore = vi.fn()
  const say = vi.fn()
  return (
    <BankSuggestionOffer
      rows={initial}
      bank={bank}
      dismissed={dismissed}
      undoInfo={(id) =>
        states[id] === 'kept' ? { token: 'token-' + id, kind: 'keep', at: keptAt[id] ?? Date.now() } : undefined
      }
      keep={(id) => {
        setStates((current) => ({ ...current, [id]: 'kept' }))
        setKeptAt((current) => ({ ...current, [id]: Date.now() }))
        return undefined
      }}
      undo={(token) => {
        const id = token.replace('token-', '')
        if (states[id] !== 'kept') return 'That bank change is no longer the latest for this entry, so it cannot be undone.'
        setStates((current) => ({ ...current, [id]: 'suggested' }))
        return undefined
      }}
      dismiss={(id) => setStates((current) => ({ ...current, [id]: 'dismissed' }))}
      say={say}
      reveal={reveal}
      revealMore={revealMore}
    />
  )
}

afterEach(() => vi.useRealTimers())

test('two staggered keeps each keep their own Undo and expire on their own clocks', () => {
  vi.useFakeTimers()
  render(
    <Harness
      initial={[
        { id: 'a', title: 'Alpha' },
        { id: 'b', title: 'Beta' },
      ]}
    />,
  )
  fireEvent.click(screen.getAllByRole('button', { name: 'Keep' })[0]!)
  const keptLabels = () => [...document.querySelectorAll('.bank-suggestion-state')].map((node) => node.textContent)
  expect(keptLabels()).toEqual(['Kept '])
  // Four seconds later, keep the second row while the first Undo is still inside its window.
  act(() => vi.advanceTimersByTime(4000))
  fireEvent.click(screen.getAllByRole('button', { name: 'Keep' })[0]!)
  expect(keptLabels()).toEqual(['Kept ', 'Kept '])
  const undoIn = (id: string) =>
    document.querySelector<HTMLElement>('[data-offer-id="' + id + '"]')?.querySelector('.bank-undo-btn') ?? null
  expect(undoIn('a')).not.toBeNull()
  expect(undoIn('b')).not.toBeNull()

  // Six seconds later the first keep hits ten seconds: only its Undo expires; the second stays.
  act(() => vi.advanceTimersByTime(6000))
  expect(undoIn('a')).toBeNull()
  expect(undoIn('b')).not.toBeNull()
  expect(keptLabels()).toEqual(['Kept ', 'Kept '])

  // Four seconds after that the second Undo expires too, and both facts stay kept.
  act(() => vi.advanceTimersByTime(4000))
  expect(undoIn('b')).toBeNull()
  expect(screen.queryAllByRole('button', { name: 'Undo' })).toHaveLength(0)
  expect(keptLabels()).toEqual(['Kept ', 'Kept '])
})

test('Not now hands focus to the next suggestion, and an expired Undo to its own row', () => {
  vi.useFakeTimers()
  render(
    <Harness
      initial={[
        { id: 'a', title: 'Alpha' },
        { id: 'b', title: 'Beta' },
      ]}
    />,
  )
  const firstNotNow = screen.getAllByRole('button', { name: 'Not now' })[0]!
  firstNotNow.focus()
  fireEvent.click(firstNotNow)
  expect(screen.queryByText('Alpha')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Beta' })).toHaveFocus()

  fireEvent.click(screen.getAllByRole('button', { name: 'Keep' })[0]!)
  const undo = screen.getByRole('button', { name: 'Undo' })
  expect(undo).toHaveFocus()
  act(() => vi.advanceTimersByTime(10_000))
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  // The row keeps its own title control, so focus lands there rather than on the body.
  expect(screen.getByRole('button', { name: 'Beta' })).toHaveFocus()
})

test('a row kept or removed elsewhere says so and offers no Keep button', () => {
  const rows: SuggestionRow[] = [
    { id: 'a', title: 'Alpha' },
    { id: 'b', title: 'Beta' },
  ]
  const bank: BankEntry[] = [
    {
      id: 'a',
      kind: 'formula',
      title: 'Alpha',
      body: 'x = 1',
      source: { kind: 'teacher', label: 'From the teacher' },
      status: 'confirmed',
      by: 'teacher',
      createdAt: 1,
      updatedAt: 1,
    },
  ]
  render(
    <BankSuggestionOffer
      rows={rows}
      bank={bank}
      dismissed={new Set()}
      undoInfo={() => undefined}
      keep={() => undefined}
      undo={() => undefined}
      dismiss={() => {}}
      say={() => {}}
      reveal={() => {}}
      revealMore={() => {}}
    />,
  )
  expect(screen.getByText(/Kept/)).toBeVisible()
  expect(screen.getByText(/Removed/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Keep' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('+N more counts every remaining suggestion and opens the Bank’s whole Suggested group', () => {
  const rows: SuggestionRow[] = Array.from({ length: 5 }, (_, index) => ({
    id: 's' + index,
    title: 'Suggestion ' + (index + 1),
  }))
  const entries: BankEntry[] = rows.map((row) => ({
    id: row.id,
    kind: 'formula',
    title: row.title,
    body: 'x = 1',
    source: { kind: 'teacher', label: 'From the teacher' },
    status: 'unverified',
    by: 'teacher',
    createdAt: 1,
    updatedAt: 1,
  }))
  function Harness() {
    const [bank, setBank] = useState(false)
    return (
      <>
        {!bank && (
          <BankSuggestionOffer
            rows={rows}
            bank={entries}
            dismissed={new Set()}
            undoInfo={() => undefined}
            keep={() => undefined}
            undo={() => undefined}
            dismiss={() => {}}
            say={() => {}}
            reveal={() => {}}
            revealMore={() => setBank(true)}
          />
        )}
        {bank && <BankModule entries={entries} onClose={() => {}} />}
      </>
    )
  }
  render(<Harness />)
  expect(screen.getAllByRole('listitem')).toHaveLength(3)
  const more = screen.getByRole('button', { name: '+2 more in the Bank' })
  fireEvent.click(more)
  const suggested = screen.getByRole('region', { name: 'Suggested — keep or remove' })
  expect(within(suggested).getAllByRole('article')).toHaveLength(5)
})

test('a kept row hides Undo when the offer has no undo handler', () => {
  const row = { id: 'a', title: 'Alpha' }
  const bank: BankEntry[] = [
    {
      id: 'a',
      kind: 'formula',
      title: 'Alpha',
      body: 'x = 1',
      source: { kind: 'teacher', label: 'From the teacher' },
      status: 'confirmed',
      by: 'teacher',
      createdAt: 1,
      updatedAt: 1,
    },
  ]
  render(
    <BankSuggestionOffer
      rows={[row]}
      bank={bank}
      dismissed={new Set()}
      undoInfo={() => ({ token: 'token-a', kind: 'keep', at: Date.now() })}
      keep={() => undefined}
      dismiss={() => {}}
      say={() => {}}
      reveal={() => {}}
      revealMore={() => {}}
    />,
  )
  expect(screen.getByText(/Kept/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

test('two routes back to back share one nonce: +N more after /f opens Suggested', () => {
  const rows: SuggestionRow[] = Array.from({ length: 5 }, (_, index) => ({
    id: 's' + index,
    title: 'Suggestion ' + (index + 1),
  }))
  const entries: BankEntry[] = rows.map((row) => ({
    id: row.id,
    kind: 'formula',
    title: row.title,
    body: 'x = ' + row.id,
    source: { kind: 'teacher', label: 'From the teacher' },
    status: 'unverified',
    by: 'teacher',
    createdAt: 1,
    updatedAt: 1,
  }))
  function Live() {
    const [data, setData] = useState<Subject>(() => ({ ...newSubject('s', 'Stats'), bank: entries }))
    const live = useRef(data)
    const update = (next: Subject) => {
      live.current = next
      setData(next)
    }
    const bank = useBankState({
      data,
      live: () => live.current,
      edit: update,
      go: () => {},
      showTiles: () => {},
      setTileArrivals: () => {},
      showHistory: () => {},
      record: (next, change) => {
        update(next)
        return () => {
          const refusal = change.refusal?.(live.current)
          if (refusal) return refusal
          update(change.undo(live.current))
          return undefined
        }
      },
      pushChip: () => {},
      say: () => {},
      noteOrigin: () => {},
      reveal: () => {},
    })
    return (
      <>
        <button type="button" onClick={() => bank.openBankSearch('zzzz')}>
          /f zzzz
        </button>
        <BankSuggestionOffer
          rows={rows}
          bank={data.bank ?? []}
          dismissed={new Set()}
          undoInfo={bank.info}
          keep={bank.confirm}
          undo={bank.undo}
          dismiss={() => {}}
          say={() => {}}
          reveal={bank.openBank}
          revealMore={() => bank.openBank()}
        />
        <BankModule
          entries={data.bank ?? []}
          request={bank.request}
          highlight={bank.highlight}
          onRevealHandled={bank.onRevealHandled}
          onClose={() => {}}
        />
      </>
    )
  }
  render(<Live />)
  fireEvent.click(screen.getByRole('button', { name: '/f zzzz' }))
  const search = screen.getByRole('searchbox', { name: 'Search the bank' })
  expect(search).toHaveValue('zzzz')
  fireEvent.click(screen.getByRole('button', { name: '+2 more in the Bank' }))
  expect(screen.getByRole('searchbox', { name: 'Search the bank' })).toHaveValue('')
  const suggested = screen.getByRole('region', { name: 'Suggested — keep or remove' })
  expect(within(suggested).getAllByRole('article')).toHaveLength(5)
})
