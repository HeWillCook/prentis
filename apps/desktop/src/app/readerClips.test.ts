import { expect, test } from 'vitest'
import { subject, type Subject } from '../contracts'
import { migrateLearnerBankEntries, usableBankEntries } from './bank'
import { learnerBrief } from './brief'
import { lessonShare } from './lessonShare'
import type { Clock } from './memory'
import { bankReaderSelection, removeReaderClip, saveReaderClip } from './readerClips'
import { localEntry, newSubject } from './studio'

let sequence = 0
const at = (now = 1000): Clock => ({ now, day: '2026-12-15', id: () => `clip-${++sequence}` })

function base(): Subject {
  return {
    ...newSubject('s1', 'Reading'),
    sources: [{ id: 'src-1', name: 'Lecture 6.pdf', count: 4, gaps: 0 }],
  }
}

function activeSitting(data: Subject): Subject {
  return subject.parse({
    ...data,
    sitting: {
      id: 'sit-1',
      startedAt: 10,
      day: '2026-12-15',
      status: 'active',
      timing: { mode: 'untimed' },
      clockVisible: false,
      itemIds: ['item-1'],
    },
  })
}

const passage = 'The integral of a derivative is the original function up to a constant.'

// Saving

test('saves a highlight with the injected id and time', () => {
  const start = base()
  const result = saveReaderClip(start, 'src-1', 2, '  A highlighted passage.  ', at(42))
  expect(result.reason).toBeUndefined()
  expect(result.data).not.toBe(start)
  expect('clips' in start).toBe(false)
  expect(result.data.clips).toEqual([
    {
      id: expect.stringMatching(/^clip-/),
      sourceId: 'src-1',
      page: 2,
      text: 'A highlighted passage.',
      kind: 'highlight',
      createdAt: 42,
    },
  ])
  expect(subject.safeParse(result.data).success).toBe(true)
})

test('a new highlight takes the topic of the lesson in front of the learner', () => {
  const start = base()
  const lesson = { ...start, topics: ['Sampling'], threads: [{ ...start.threads[0]!, entries: [{ ...localEntry(), topicId: 'Sampling' }], current: 0 }] }
  expect(saveReaderClip(lesson, 'src-1', 1, 'A passage.', at()).data.clips![0]!.topic).toBe('Sampling')
  const unknown = { ...lesson, topics: [], threads: [{ ...lesson.threads[0]!, entries: [{ ...localEntry(), topicId: 'not-a-topic' }] }] }
  expect(saveReaderClip(unknown, 'src-1', 1, 'A passage.', at()).data.clips![0]!.topic).toBeUndefined()
})

test('requires a registered source and validates page, text and clock strictly', () => {
  const start = base()
  const refused = [
    () => saveReaderClip(start, 'missing', 1, 'Text', at()),
    () => saveReaderClip(start, '', 1, 'Text', at()),
    () => saveReaderClip(start, 'src-1', 0, 'Text', at()),
    () => saveReaderClip(start, 'src-1', 1.5, 'Text', at()),
    () => saveReaderClip(start, 'src-1', 5, 'Text', at()),
    () => saveReaderClip(start, 'src-1', 1, '', at()),
    () => saveReaderClip(start, 'src-1', 1, '   \n ', at()),
    () => saveReaderClip(start, 'src-1', 1, 'x'.repeat(2001), at()),
    () => saveReaderClip(start, 'src-1', 1, 'Text', { ...at(), now: -1 }),
    () => saveReaderClip(start, 'src-1', 1, 'Text', { ...at(), id: () => 'bad id' }),
  ]
  for (const attempt of refused) {
    const result = attempt()
    expect(result.reason).toBeTruthy()
    expect(result.data).toBe(start)
  }
  expect(subject.safeParse(start).success).toBe(true)
})

test('refuses a duplicate highlight and keeps other pages separate', () => {
  const first = saveReaderClip(base(), 'src-1', 2, 'Same passage', at())
  const duplicate = saveReaderClip(first.data, 'src-1', 2, '  Same   passage ', at())
  expect(duplicate.reason).toMatch(/already/)
  expect(duplicate.data).toBe(first.data)
  expect(first.data.clips).toHaveLength(1)
  const otherPage = saveReaderClip(first.data, 'src-1', 3, 'Same passage', at())
  expect(otherPage.reason).toBeUndefined()
  expect(otherPage.data.clips).toHaveLength(2)
})

test('caps reader clips at 200', () => {
  const full: Subject = {
    ...base(),
    clips: Array.from({ length: 200 }, (_, index) => ({
      id: `c-${index}`,
      sourceId: 'src-1',
      page: 1,
      text: `Passage ${index}`,
      kind: 'highlight' as const,
      createdAt: index,
    })),
  }
  expect(subject.safeParse(full).success).toBe(true)
  const refused = saveReaderClip(full, 'src-1', 1, 'One more', at())
  expect(refused.reason).toMatch(/200/)
  expect(refused.data).toBe(full)
  const room = { ...full, clips: full.clips!.slice(0, 199) }
  const saved = saveReaderClip(room, 'src-1', 1, 'One more', at())
  expect(saved.reason).toBeUndefined()
  expect(saved.data.clips).toHaveLength(200)
})

// Removing

test('removes one clip, refuses a missing one and restores absence for the last', () => {
  const one = saveReaderClip(base(), 'src-1', 1, 'First', at()).data
  const two = saveReaderClip(one, 'src-1', 2, 'Second', at()).data
  const removed = removeReaderClip(two, two.clips![0]!.id)
  expect(removed.reason).toBeUndefined()
  expect(removed.data.clips?.map((clip) => clip.text)).toEqual(['Second'])
  expect(two.clips).toHaveLength(2)
  const missing = removeReaderClip(removed.data, 'no-such-clip')
  expect(missing.reason).toBeTruthy()
  expect(missing.data).toBe(removed.data)
  const empty = removeReaderClip(removed.data, removed.data.clips![0]!.id)
  expect(empty.reason).toBeUndefined()
  expect(empty.data.clips).toBeUndefined()
  expect(subject.safeParse(empty.data).success).toBe(true)
})

// Sitting and isolation

test('reader clip changes and bank selections refuse during an active sitting', () => {
  const live = activeSitting({ ...base(), clips: [{ id: 'c-1', sourceId: 'src-1', page: 1, text: 'Kept', kind: 'highlight', createdAt: 1 }] })
  for (const result of [
    saveReaderClip(live, 'src-1', 1, passage, at()),
    removeReaderClip(live, 'c-1'),
    bankReaderSelection(live, 'src-1', 1, passage, at()),
  ]) {
    expect(result.reason).toMatch(/sitting/)
    expect(result.data).toBe(live)
  }
})

test('saving and removing clips never writes evidence or bank entries, and the passage reaches the teacher only as a note', () => {
  const saved = saveReaderClip(base(), 'src-1', 2, 'PRIVATE_CLIP_PASSAGE', at(25))
  expect(saved.reason).toBeUndefined()
  expect(saved.data.evidence).toBeUndefined()
  expect(saved.data.bank).toBeUndefined()
  expect(saved.data.workspace).toBeUndefined()
  // The teacher sees highlights as the learner's notes (ADR 0014), never as visible work.
  const context = lessonShare(saved.data, 1)
  expect(context.learnerNotes?.highlights?.[0]?.passage).toBe('PRIVATE_CLIP_PASSAGE')
  expect(context.focus).not.toContain('PRIVATE_CLIP_PASSAGE')
  expect(learnerBrief(saved.data, undefined, 1000, '2026-12-15', 'lesson')).not.toContain('PRIVATE_CLIP_PASSAGE')
  const removed = removeReaderClip(saved.data, saved.data.clips![0]!.id)
  expect(removed.data.evidence).toBeUndefined()
  expect(removed.data.bank).toBeUndefined()
})

// Bank verification queue

test('banking a reader selection proposes an untrusted entry with source and page attribution', () => {
  const start = base()
  const result = bankReaderSelection(start, 'src-1', 2, `  ${passage}  `, at(77))
  expect(result.reason).toBeUndefined()
  expect(result.data).not.toBe(start)
  expect(result.data.clips).toBeUndefined()
  const entries = result.data.bank ?? []
  expect(entries).toHaveLength(1)
  const entry = entries[0]!
  expect(entry).toMatchObject({
    kind: 'definition',
    title: passage.slice(0, 120),
    body: passage,
    source: { kind: 'upload', label: 'Lecture 6.pdf', uploadId: 'src-1', page: 2 },
    status: 'unverified',
    by: 'teacher',
    createdAt: 77,
    updatedAt: 77,
  })
  expect(entry.pinned).toBeUndefined()
  // Untrusted page content stays in the verify queue: no checker or hint may read it,
  // and the legacy learner-entry migration must not quietly confirm it.
  expect(usableBankEntries(entries)).toEqual([])
  expect(migrateLearnerBankEntries(result.data).bank?.[0]?.status).toBe('unverified')
  expect(subject.safeParse(result.data).success).toBe(true)
  expect(result.data.evidence).toBeUndefined()
  expect(JSON.stringify(lessonShare(result.data, 1))).not.toContain('integral of a derivative')
  expect(learnerBrief(result.data, undefined, 1000, '2026-12-15', 'lesson')).not.toContain('integral of a derivative')
})

test('banking the same selection twice is refused by the bank instead of duplicated', () => {
  const first = bankReaderSelection(base(), 'src-1', 1, passage, at(10))
  expect(first.reason).toBeUndefined()
  const again = bankReaderSelection(first.data, 'src-1', 1, passage, at(11))
  expect(again.reason).toBeTruthy()
  expect(again.data).toBe(first.data)
  expect(again.data.bank).toHaveLength(1)
})

test('banking a reader selection requires a source and strict selection text', () => {
  const start = base()
  for (const attempt of [
    () => bankReaderSelection(start, 'missing', 1, passage, at()),
    () => bankReaderSelection(start, 'src-1', 0, passage, at()),
    () => bankReaderSelection(start, 'src-1', 5, passage, at()),
    () => bankReaderSelection(start, 'src-1', 1, '   ', at()),
    () => bankReaderSelection(start, 'src-1', 1, 'x'.repeat(2001), at()),
  ]) {
    const result = attempt()
    expect(result.reason).toBeTruthy()
    expect(result.data).toBe(start)
    expect(result.data.bank).toBeUndefined()
  }
})

test('a long source name still produces a bounded attribution label', () => {
  const long = {
    ...base(),
    sources: [{ id: 'src-1', name: 'N'.repeat(300), count: 4, gaps: 0 }],
  }
  const result = bankReaderSelection(subject.parse(long), 'src-1', 1, passage, at())
  expect(result.reason).toBeUndefined()
  const source = result.data.bank![0]!.source
  expect(source.kind).toBe('upload')
  if (source.kind === 'upload') expect(source.label).toHaveLength(200)
})
