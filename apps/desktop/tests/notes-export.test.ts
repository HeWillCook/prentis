import { expect, test } from 'vitest'
import { localEntry, newSubject, notesExport } from '../src/app'
import { subject, type ReaderClip, type Subject } from '../src/contracts'

// Invented notes only: highlights from two files and one note on a lesson.
function notes(): Subject {
  const clips: ReaderClip[] = [
    { id: 'c1', sourceId: 'b', page: 4, text: 'Later page highlight.', kind: 'highlight', createdAt: 30, topic: 'Sampling' },
    {
      id: 'c2',
      sourceId: 'a',
      page: 2,
      text: 'Line one\nLine two',
      kind: 'highlight',
      createdAt: 20,
      note: 'Why it matters',
      topic: 'Sampling',
    },
    { id: 'c3', sourceId: 'b', page: 1, text: 'No topic here.', kind: 'highlight', createdAt: 40 },
  ]
  const base = newSubject('notes-export', 'Invented reading')
  const lesson = {
    ...localEntry({ kind: 'cards', title: 'SE recall', cards: [{ ask: 'What shrinks SE?', why: 'More data.' }] }),
    topicId: 'Spread',
    annotation: 'Ask about the square-root law.',
  }
  return {
    ...base,
    topics: ['Sampling', 'Spread'],
    sources: [
      { id: 'a', name: 'Alpha notes.md', count: 3, gaps: 0 },
      { id: 'b', name: 'Beta slides.pdf', count: 5, gaps: 0 },
    ],
    threads: [{ ...base.threads[0]!, entries: [lesson], current: 0 }],
    clips,
  }
}

test('Markdown groups highlights and lesson notes by topic, with no topic last', () => {
  const result = notesExport(notes())
  expect(result.reason).toBeUndefined()
  expect(result.count).toBe(4)
  expect(result.text).toBe(
    [
      '# Notes · Invented reading',
      '## Sampling',
      '**Alpha notes.md, p. 2**\n\n> Line one\n> Line two\n\nWhy it matters',
      '**Beta slides.pdf, p. 4**\n\n> Later page highlight.',
      '## Spread',
      '**Lesson: SE recall**\n\nAsk about the square-root law.',
      '## No topic',
      '**Beta slides.pdf, p. 1**\n\n> No topic here.',
    ].join('\n\n') + '\n',
  )
})

test('a topic exports only that topic, as the Notes filter shows it', () => {
  const result = notesExport(notes(), 'Spread')
  expect(result.count).toBe(1)
  expect(result.text).toContain('Ask about the square-root law.')
  expect(result.text).not.toContain('Later page highlight.')
})

test('nothing to export gives empty text, not an error', () => {
  expect(notesExport(newSubject('empty', 'Empty'))).toEqual({ text: '', count: 0 })
  expect(notesExport(notes(), 'Not a topic')).toEqual({ text: '', count: 0 })
})

test('export refuses during an active sitting and returns no note text', () => {
  const live = subject.parse({
    ...notes(),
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
  const result = notesExport(live)
  expect(result.reason).toMatch(/sitting/)
  expect(result.text).toBe('')
  expect(result.count).toBe(0)
})

test('export never changes the subject', () => {
  const data = notes()
  const before = JSON.stringify(data)
  notesExport(data)
  expect(JSON.stringify(data)).toBe(before)
})
