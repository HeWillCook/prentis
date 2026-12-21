import { expect, test } from 'vitest'
import { acceptProfileText, learnerBrief, learnerNotesForTeacher, lessonShare, localEntry, newSubject, shareNote } from '../src/app'
import { maxLearnerNotesBytes, subject, type Subject } from '../src/contracts'

// Synthetic notes only: no real course text.
function noted(): Subject {
  const base = newSubject('notes', 'Statistics')
  const lesson = {
    ...localEntry({ kind: 'cards', title: 'Standard error recall', cards: [{ ask: 'What shrinks the standard error?', why: 'A larger sample.' }] }),
    topicId: 'Spread',
    annotation: 'LESSON_NOTE I think SD and SE are the same thing.',
  }
  return subject.parse({
    ...base,
    topics: ['Sampling', 'Spread'],
    sources: [{ id: 'src', name: 'Sampling notes.md', count: 3, gaps: 0 }],
    threads: [{ ...base.threads[0]!, entries: [lesson], current: 0 }],
    clips: [
      { id: 'a', sourceId: 'src', page: 1, text: 'SHARED_PASSAGE The sample mean divides by n.', kind: 'highlight', createdAt: 1, topic: 'Sampling' },
      { id: 'b', sourceId: 'src', page: 2, text: 'Quadrupling n halves the error.', kind: 'highlight', createdAt: 2, topic: 'Spread', note: 'SHARED_NOTE why the square root?' },
      { id: 'c', sourceId: 'src', page: 3, text: 'KEPT_BACK passage.', kind: 'highlight', createdAt: 3, note: 'KEPT_BACK note', private: true },
    ],
  })
}

function sitting(data: Subject): Subject {
  return subject.parse({
    ...data,
    sitting: { id: 'sit', startedAt: 10, day: '2026-12-19', status: 'active', timing: { mode: 'untimed' }, clockVisible: false, itemIds: ['item'] },
  })
}

test('the teacher gets shared highlights and lesson notes in their own field, never in the brief', () => {
  const data = noted()
  const context = lessonShare(data, 1)
  expect(context.learnerNotes?.highlights).toEqual(
    expect.arrayContaining([
      { source: 'Sampling notes.md', page: 1, passage: 'SHARED_PASSAGE The sample mean divides by n.', topic: 'Sampling' },
      { source: 'Sampling notes.md', page: 2, passage: 'Quadrupling n halves the error.', note: 'SHARED_NOTE why the square root?', topic: 'Spread' },
    ]),
  )
  expect(context.learnerNotes?.lessonNotes).toEqual([
    { lesson: 'Standard error recall', topic: 'Spread', note: 'LESSON_NOTE I think SD and SE are the same thing.' },
  ])
  expect(context.focus).not.toContain('SHARED_')
  expect(learnerBrief(data, undefined, 1000, '2026-12-19', 'lesson')).not.toMatch(/SHARED_|LESSON_NOTE/)
})

test('a note the learner keeps back never reaches the teacher', () => {
  const data = noted()
  expect(JSON.stringify(lessonShare(data, 1))).not.toContain('KEPT_BACK')
  const lessonKept = shareNote(data, { ti: 0, index: 0 }, false).data
  expect(lessonKept.threads[0]!.entries[0]!.annotationPrivate).toBe(true)
  expect(subject.safeParse(lessonKept).success).toBe(true)
  expect(JSON.stringify(lessonShare(lessonKept, 1))).not.toContain('LESSON_NOTE')
  const allKept = ['a', 'b'].reduce((next, clipId) => shareNote(next, { clipId }, false).data, lessonKept)
  expect(lessonShare(allKept, 1)).not.toHaveProperty('learnerNotes')
  // Sharing again restores it, with no leftover flag.
  const back = shareNote(allKept, { clipId: 'a' }, true).data
  expect(back.clips!.find((clip) => clip.id === 'a')).not.toHaveProperty('private')
  expect(lessonShare(back, 1).learnerNotes?.highlights?.[0]?.passage).toContain('SHARED_PASSAGE')
})

test('a highlight from a file the learner removed is not sent', () => {
  const data = noted()
  const removed = subject.parse({ ...data, sources: [] })
  const sent = JSON.stringify(learnerNotesForTeacher(removed) ?? {})
  expect(sent).not.toMatch(/SHARED_PASSAGE|SHARED_NOTE|KEPT_BACK/)
  // The lesson note does not come from a file, so it still goes.
  expect(sent).toContain('LESSON_NOTE')
})

test('nothing is sent during a sitting, and sharing cannot change then', () => {
  const live = sitting(noted())
  expect(learnerNotesForTeacher(live)).toBeUndefined()
  expect(lessonShare(live, 1)).not.toHaveProperty('learnerNotes')
  expect(shareNote(live, { clipId: 'a' }, false).reason).toMatch(/sitting/i)
  expect(shareNote(noted(), { clipId: 'gone' }, false).reason).toMatch(/no longer saved/i)
  expect(shareNote(noted(), { ti: 0, index: 9 }, false).reason).toMatch(/no longer saved/i)
})

test('notes on the current lesson topic come first, then the newest', () => {
  const data = noted()
  // The active thread's current entry is on Spread.
  const sent = learnerNotesForTeacher(data)!
  expect(sent.highlights!.map((h) => h.page)).toEqual([2, 1])
})

test('many long notes stay under the byte ceiling, in three-byte characters too, and say how many were left out', () => {
  const base = noted()
  const clips = Array.from({ length: 200 }, (_, i) => ({
    id: `x${i}`,
    sourceId: 'src',
    page: 1,
    text: '常'.repeat(2000),
    kind: 'highlight' as const,
    createdAt: 10 + i,
    note: '误'.repeat(1000),
  }))
  const data = subject.parse({ ...base, clips })
  const sent = learnerNotesForTeacher(data)!
  expect(new TextEncoder().encode(JSON.stringify(sent)).length).toBeLessThanOrEqual(maxLearnerNotesBytes)
  expect(sent.highlights!.length).toBeGreaterThan(0)
  expect(sent.highlights![0]!.passage.length).toBeLessThanOrEqual(300)
  expect(sent.highlights![0]!.note!.length).toBeLessThanOrEqual(500)
  expect(sent.notSent).toBe(200 + 1 - sent.highlights!.length - (sent.lessonNotes?.length ?? 0))
  // The newest highlight goes first when none is on the current topic.
  expect(sent.highlights![0]!.passage.startsWith('常')).toBe(true)
})

test('a profile note may not repeat a lesson note into another subject', () => {
  expect(acceptProfileText('learner thinks SD and SE are the same thing', noted())).toBe(false)
  expect(acceptProfileText('prefers short worked examples first', noted())).toBe(true)
})
