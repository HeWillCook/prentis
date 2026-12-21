import { expect, test } from 'vitest'
import { annotateReaderClip, migrateReaderClips, newSubject, noteTopics, saveReaderClip } from '../src/app'
import type { Clock } from '../src/app/memory'
import { subject, type Subject } from '../src/contracts'

let sequence = 0
const at = (now: number): Clock => ({ now, day: '2026-12-17', id: () => `id-${++sequence}` })

function sitting(data: Subject): Subject {
  return subject.parse({
    ...data,
    sitting: {
      id: 'sit-1',
      startedAt: 10,
      day: '2026-12-17',
      status: 'active',
      timing: { mode: 'untimed' },
      clockVisible: false,
      itemIds: ['item-1'],
    },
  })
}

function withClip(): { data: Subject; id: string } {
  const start = {
    ...newSubject('s1', 'Reading'),
    sources: [{ id: 'src-1', name: 'Lecture 6.pdf', count: 4, gaps: 0 }],
  }
  const saved = saveReaderClip(start, 'src-1', 2, 'The standard error shrinks with n.', at(10))
  return { data: saved.data, id: saved.data.clips![0]!.id }
}

test('a highlight takes a note and a topic, trimmed, and empty values remove them', () => {
  const { data, id } = withClip()
  const result = annotateReaderClip(data, id, { note: '  Ties to the CLT lecture.  ', topic: '  Standard   error ' })
  expect(result.reason).toBeUndefined()
  expect(result.data.clips![0]).toMatchObject({ note: 'Ties to the CLT lecture.', topic: 'Standard error' })
  expect(subject.safeParse(result.data).success).toBe(true)
  expect(noteTopics(result.data)).toEqual(['Standard error'])
  const cleared = annotateReaderClip(result.data, id, { note: '   ', topic: '' }).data
  expect(cleared.clips![0]).not.toHaveProperty('note')
  expect(cleared.clips![0]).not.toHaveProperty('topic')
  expect(noteTopics(cleared)).toEqual([])
})

test('older quotes, cards and tags open as highlights without losing what the learner wrote', () => {
  const { data } = withClip()
  const old = subject.parse({
    ...data,
    clips: [
      ...data.clips!,
      { id: 'q', sourceId: 'src-1', page: 1, text: 'A quote.', kind: 'quote', createdAt: 1, tags: ['exam', 'clt'] },
      { id: 'c', sourceId: 'src-1', page: 3, text: 'A card.', kind: 'card', createdAt: 2, note: 'Mine', tags: ['exam'] },
    ],
  })
  const migrated = migrateReaderClips(old)
  expect(migrated.clips!.map((clip) => clip.kind)).toEqual(['highlight', 'highlight', 'highlight'])
  expect(migrated.clips![1]).toEqual({ id: 'q', sourceId: 'src-1', page: 1, text: 'A quote.', kind: 'highlight', createdAt: 1, note: 'Tags: exam, clt' })
  expect(migrated.clips![2]!.note).toBe('Mine\nTags: exam')
  expect(migrated.clips!.some((clip) => 'tags' in clip)).toBe(false)
  expect(subject.safeParse(migrated).success).toBe(true)
  // Nothing to change returns the same object, so opening a subject causes no save.
  expect(migrateReaderClips(migrated)).toBe(migrated)
  expect(migrateReaderClips(data)).toBe(data)
})

test('notes are refused during a sitting and for a clip that is gone', () => {
  const { data, id } = withClip()
  expect(annotateReaderClip(sitting(data), id, { note: 'x' }).reason).toMatch(/sitting/i)
  expect(annotateReaderClip(data, 'missing', { note: 'x' }).reason).toMatch(/no longer saved/i)
})

test('a profile note may not repeat a highlight note into another subject', async () => {
  const { acceptProfileText } = await import('../src/app/profile')
  const { data, id } = withClip()
  const noted = annotateReaderClip(data, id, { note: 'reminds me of my grandmother explaining averages' }).data
  expect(acceptProfileText('prefers stories that remind me of my grandmother explaining averages', noted)).toBe(false)
  expect(acceptProfileText('prefers short worked examples before practice', noted)).toBe(true)
})
