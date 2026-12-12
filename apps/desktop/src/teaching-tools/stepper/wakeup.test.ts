import { expect, test } from 'vitest'
import { inspectTrace, verify } from './wakeup'

test('two reads can still miss completion', () => {
  const result = verify({ observer: ['read', 'read', 'register', 'wait'], buffered: false })
  expect(result.orderCount).toBe(15)
  expect(result.missed).toContainEqual(['read', 'read', 'set', 'signal', 'register', 'wait'])
  expect(result.safe).toBe(false)
  const repair = verify({ observer: ['register', 'read', 'wait'], buffered: false })
  expect(repair.orderCount).toBe(10)
  expect(repair.missed).toEqual([])
  expect(repair.safe).toBe(true)
})

test('a delivered signal lasts until wait; a true read skips waiting', () => {
  expect(inspectTrace(['read', 'register', 'set', 'signal', 'wait'], false).blocked).toBe(false)
  expect(inspectTrace(['set', 'signal', 'read', 'register', 'wait'], false).skipped).toBe(true)
  const observer = ['read', 'register', 'wait'] as const
  expect(verify({ observer, buffered: false }).safe).toBe(false)
  expect(verify({ observer, buffered: true }).safe).toBe(true)
})

test('buffered signals wait for registration before notifying a worker', () => {
  expect(inspectTrace(['read', 'set', 'signal'], true).delivered).toBe(false)
  expect(inspectTrace(['read', 'set', 'signal', 'register'], true).delivered).toBe(true)
  expect(inspectTrace(['set', 'signal', 'read', 'register'], true).delivered).toBe(false)
})

test('only well-formed bounded problems are graded', () => {
  const reads = ['read', 'read', 'read', 'read'] as const
  expect(verify({ observer: [...reads, 'register', 'wait'], buffered: false }).orderCount).toBe(28)
  expect(() => verify({ observer: [...reads, 'read', 'register', 'wait'], buffered: false })).toThrow()
  expect(() => verify({ observer: ['register', 'register', 'wait'], buffered: false })).toThrow()
  expect(() => verify({ observer: ['wait', 'register', 'read'], buffered: false })).toThrow()
})
