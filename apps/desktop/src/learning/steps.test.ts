import { expect, test } from 'vitest'
import type { EvidenceRecord } from '../contracts'
import { isStuck, stepProgress, taskHash } from './steps'

const day = 86_400_000
const none = { hint: 0, walkthrough: false, visual: false, revealed: false }
let n = 0
function record(patch: Partial<EvidenceRecord>): EvidenceRecord {
  return {
    id: 'e' + n++,
    thread: 't',
    at: 0,
    day: '2026-12-12',
    topicId: 'sampling',
    board: 1,
    step: 0,
    task: '0000000000000001',
    result: 'match',
    keyed: true,
    help: none,
    ...patch,
  }
}

test('a clean keyed match is independent', () => {
  expect(stepProgress([record({})], 1).get('sampling')?.level).toBe('independent')
})

test('a hint-level-2 match is with help', () => {
  expect(stepProgress([record({ help: { ...none, hint: 2 } })], 1).get('sampling')?.level).toBe('with help')
})

test('a reveal on the same task blocks independence on a later clean match', () => {
  const records = [record({ result: 'revealed', at: 0 }), record({ at: 5 })]
  expect(stepProgress(records, 10).get('sampling')?.level).toBe('with help')
  const other = [record({ result: 'revealed', at: 0 }), record({ at: 5, task: '0000000000000002' })]
  expect(stepProgress(other, 10).get('sampling')?.level).toBe('independent')
})

test('an unkeyed continue without help is reviewed', () => {
  expect(stepProgress([record({ result: 'continue', keyed: false })], 1).get('sampling')?.level).toBe('reviewed')
})

test('records in the future are ignored and empty topics are not checked', () => {
  expect(stepProgress([record({ at: 50 })], 1).get('sampling')).toBeUndefined()
  expect(stepProgress([record({ result: 'mismatch' })], 1).get('sampling')?.level).toBe('not checked')
})

test('same-day second independent result is not retention, next-day different-task result is', () => {
  const first = record({ at: 0 })
  const sameDay = record({ at: 1000, task: '0000000000000002' })
  expect(stepProgress([first, sameDay], 2000).get('sampling')?.retention).toBe(false)
  const nextDay = record({ at: day + 1, day: '2026-12-13', task: '0000000000000002' })
  expect(stepProgress([first, nextDay], 2 * day).get('sampling')?.retention).toBe(true)
  const sameTask = record({ at: day + 1, day: '2026-12-13' })
  expect(stepProgress([first, sameTask], 2 * day).get('sampling')?.retention).toBe(false)
})

test('three misses with hint and walkthrough are stuck; three misses with only hints are not; a match resets', () => {
  const at = { thread: 't', board: 1, step: 0 }
  const miss = (help: Partial<EvidenceRecord['help']>) => record({ result: 'mismatch', help: { ...none, ...help } })
  const varied = [miss({ hint: 1 }), miss({ walkthrough: true }), miss({})]
  expect(isStuck(varied, at)).toBe(true)
  expect(isStuck([miss({ hint: 1 }), miss({ hint: 2 }), miss({ hint: 3 })], at)).toBe(false)
  expect(isStuck([...varied, record({})], at)).toBe(false)
  expect(isStuck(varied, { ...at, step: 1 })).toBe(false)
})

test('taskHash is stable and 16 hex chars', () => {
  expect(taskHash('a')).toBe(taskHash('a'))
  expect(taskHash('a')).toMatch(/^[0-9a-f]{16}$/)
  expect(taskHash('a')).not.toBe(taskHash('b'))
})
