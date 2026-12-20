import { useRef, useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { newSubject } from '../src/app'
import { bankEntry, type BankEntry, type Subject } from '../src/contracts'
import { bankUndoMs, maxBankUndoOperations, useBankState } from '../src/ui/useBankState'

afterEach(() => vi.useRealTimers())

function entry(id: string, over: Partial<BankEntry> = {}): BankEntry {
  return bankEntry.parse({
    id,
    kind: 'formula',
    title: 'Fact ' + id,
    body: 'x = 1',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'unverified',
    by: 'teacher',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  })
}

function setup(initial: Subject) {
  const changes: { label: string; undo: (live: Subject) => Subject }[] = []
  let external: (next: Subject) => void = () => {}
  const hook = renderHook(() => {
    const [data, setData] = useState(initial)
    const live = useRef(initial)
    const update = (next: Subject) => {
      live.current = next
      setData(next)
    }
    external = update
    const room = {
      data,
      live: () => live.current,
      edit: update,
      go: () => {},
      showTiles: () => {},
      setTileArrivals: () => {},
      showHistory: () => {},
      record: (next: Subject, change: { label: string; undo: (live: Subject) => Subject }) => {
        changes.push(change)
        update(next)
        return () => {
          const refusal = (change as { refusal?: (live: Subject) => string | undefined }).refusal?.(live.current)
          if (refusal) return refusal
          update(change.undo(live.current))
          return undefined
        }
      },
      pushChip: () => {},
      say: () => {},
      noteOrigin: () => {},
      reveal: () => {},
    }
    return useBankState(room)
  })
  return { hook, changes, external: (next: Subject) => external(next) }
}

test('an operation drops once its Undo window ends', () => {
  vi.useFakeTimers()
  const data: Subject = { ...newSubject('s', 'Stats'), bank: [entry('a')] }
  const { hook } = setup(data)
  act(() => {
    hook.result.current.confirm('a')
  })
  const token = hook.result.current.undoToken!('a')
  expect(token).toBeTruthy()
  expect(hook.result.current.info('a')).toMatchObject({ token, kind: 'keep' })
  act(() => vi.advanceTimersByTime(bankUndoMs))
  expect(hook.result.current.info('a')).toBeUndefined()
  expect(hook.result.current.undo!(token!)).toMatch(/no longer the latest/)
})

test('a change drops once its entry is gone from the bank', () => {
  const data: Subject = { ...newSubject('s', 'Stats'), bank: [entry('a')] }
  const { hook, external } = setup(data)
  act(() => {
    hook.result.current.confirm('a')
  })
  expect(hook.result.current.info('a')).toBeTruthy()
  act(() => external({ ...data, bank: [] }))
  expect(hook.result.current.info('a')).toBeUndefined()
})

test('the undo map stays bounded under a burst of changes', () => {
  const bank = Array.from({ length: maxBankUndoOperations + 5 }, (_, i) => entry('e' + i))
  const data: Subject = { ...newSubject('s', 'Stats'), bank }
  const { hook } = setup(data)
  act(() => {
    for (const item of bank) hook.result.current.confirm(item.id)
  })
  expect(hook.result.current.info('e0')).toBeUndefined()
  expect(hook.result.current.info('e' + (bank.length - 1))).toBeTruthy()
})

test('History can restore one named removal after the inline Undo has expired', () => {
  vi.useFakeTimers()
  const data = { ...newSubject('s', 'Stats'), bank: [entry('a'), entry('b')] }
  const { hook, changes } = setup(data)
  act(() => { hook.result.current.remove('a'); hook.result.current.remove('b') })
  act(() => vi.advanceTimersByTime(bankUndoMs + 1))
  const first = changes[0] as typeof changes[number] & {refusal?: (data: Subject) => string | undefined}
  const live = { ...data, bank: [] }
  expect(first.refusal?.(live)).toBeUndefined()
  act(() => { expect(first.undo(live).bank).toEqual([data.bank[0]]) })
})
