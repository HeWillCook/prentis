import { expect, test } from 'vitest'
import { newSubject } from './studio'
import { setPacks } from './packs'
import type { Clock } from './memory'
import type { Subject } from '../contracts'

const clock: Clock = { now: 1_766_000_000_000, day: '2026-12-13', id: () => 'change-1' }

test('saves the packs a learner chose and Undo restores the previous list', () => {
  const before: Subject = { ...newSubject('s1', 'Diff Eq'), packs: ['chemistry'] }
  const { data, saved } = setPacks(before, ['math-stats', 'chemistry'], clock)
  expect(data.packs).toEqual(['math-stats', 'chemistry'])
  expect(saved?.kind).toBe('packs')
  expect(saved?.label).toBe('Packs chosen')
  const undone = saved!.undo!(data)
  expect(undone.packs).toEqual(['chemistry'])
})

test('Undo restores a legacy subject to not chosen, not to an empty list', () => {
  const before = newSubject('s1', 'Diff Eq')
  expect(before.packs).toBeUndefined()
  const { data, saved } = setPacks(before, ['computing'], clock)
  expect(data.packs).toEqual(['computing'])
  const undone = saved!.undo!(data)
  // Callers merge the result, so the field must be explicitly undefined rather than omitted.
  expect('packs' in undone).toBe(true)
  expect(undone.packs).toBeUndefined()
})

test('an explicit empty list is a choice, not the legacy state', () => {
  const { data, saved } = setPacks(newSubject('s1', 'Diff Eq'), [], clock)
  expect(data.packs).toEqual([])
  expect(saved?.label).toBe('Packs: core only')
})

test('saving the same state is not a change and records nothing', () => {
  const before: Subject = { ...newSubject('s1', 'Diff Eq'), packs: ['math-stats'] }
  const result = setPacks(before, ['math-stats'], clock)
  expect(result.data.packs).toEqual(['math-stats'])
  expect(result.saved).toBeUndefined()
  const legacy = setPacks(newSubject('s2', 'Spanish'), undefined, clock)
  expect(legacy.saved).toBeUndefined()
  expect(legacy.data.packs).toBeUndefined()
})

test('going back to every tool is its own change, named honestly', () => {
  const before: Subject = { ...newSubject('s1', 'Diff Eq'), packs: ['chemistry'] }
  const { data, saved } = setPacks(before, undefined, clock)
  expect(data.packs).toBeUndefined()
  expect(saved?.label).toBe('Packs: every tool')
  expect(saved!.undo!(data).packs).toEqual(['chemistry'])
})

test('Undo back to absent survives a JSON round trip without a packs key', () => {
  const { data, saved } = setPacks(newSubject('s1', 'Diff Eq'), ['computing'], clock)
  const undone = saved!.undo!(data)
  const stored = JSON.parse(JSON.stringify(undone)) as Subject
  expect('packs' in stored).toBe(false)
  expect(stored.packs).toBeUndefined()
})

test('a list is stored once, in the order the checklist shows', () => {
  const { data } = setPacks(newSubject('s1', 'Spanish'), ['writing', 'languages', 'writing'], clock)
  expect(data.packs).toEqual(['writing', 'languages'])
})
