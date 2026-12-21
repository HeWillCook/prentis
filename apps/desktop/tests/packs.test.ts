import { expect, test } from 'vitest'
import antigravity from '../src-tauri/src/antigravity.rs?raw'
import projections from '../src-tauri/src/subjects.rs?raw'
import { packId, packLabels, subject } from '../src/contracts'
import { lessonContext } from '../src/app/guidance'
import { newSubject } from '../src/app/studio'

test('every pack id has one plain label and nothing else does', () => {
  const ids = packId.options
  expect(ids).toHaveLength(13)
  expect(Object.keys(packLabels).sort()).toEqual([...ids].sort())
  for (const id of ids) expect(packLabels[id].trim()).not.toBe('')
})

test('the host selects prompt sections from the same ids, in the same order', () => {
  // PROMPT_PACKS is hand-kept next to the prompt sections it selects. Read the
  // host's list as text so a new pack id cannot land on one side only.
  const block = antigravity.match(/const PROMPT_PACKS: \[&str; \d+\] = \[([\s\S]*?)\];/)?.[1]
  expect(block).toBeTruthy()
  const ids = block!.match(/"[^"]+"/g)?.map((id) => id.slice(1, -1))
  const scoped = projections.match(/const INTERVIEW_PACK: &str = "([^"]+)";/)?.[1]
  expect(scoped).toBeTruthy()
  expect([...(ids ?? []), scoped]).toEqual(packId.options)
})

test('a subject saved before packs existed parses unchanged', () => {
  const old = newSubject('one', 'Diff Eq', 'Pass the midterm', '2026-12-19')
  expect('packs' in old).toBe(false)
  expect(subject.parse(old)).toMatchObject({ id: 'one', topics: [] })
  expect(subject.parse({ ...old, packs: undefined }).packs).toBeUndefined()
})

test('a subject keeps a short list of distinct packs', () => {
  const data = newSubject('one', 'Spanish class')
  expect(subject.parse({ ...data, packs: ['languages', 'writing'] }).packs).toEqual([
    'languages',
    'writing',
  ])
  expect(subject.parse({ ...data, packs: [] }).packs).toEqual([])
  // A duplicate would ask for the same prompt section twice.
  expect(subject.safeParse({ ...data, packs: ['languages', 'languages'] }).success).toBe(false)
  // Unknown ids and more than the known packs are never stored.
  expect(subject.safeParse({ ...data, packs: ['astrology'] }).success).toBe(false)
  expect(subject.safeParse({ ...data, packs: [...packId.options, 'music'] }).success).toBe(false)
})

test('the teacher turn carries the subject’s packs, including an empty list', () => {
  // Absent packs is a subject that predates them: the host sends every section.
  const plain = newSubject('one', 'Diff Eq')
  expect(lessonContext(plain, 1)).not.toHaveProperty('packs')
  // An empty list is a decision: this subject needs no pack, so the host trims
  // every pack section and sends core only.
  expect(lessonContext({ ...plain, packs: [] }, 1).packs).toEqual([])
  const packed = { ...plain, packs: ['math-stats' as const] }
  expect(lessonContext(packed, 1).packs).toEqual(['math-stats'])
})
