import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { localEntry, newSubject } from '../app'
import type { ReaderClip, SittingRun, Subject } from '../contracts'
import { ReaderClips } from './ReaderClips'

afterEach(() => vi.unstubAllGlobals())

// Invented notes only.
const sources = [
  { id: 'source-a', name: 'Lecture notes', disk: { path: 'Lecture notes.pdf', size: 1200, stamp: '1' } },
  { id: 'source-b', name: 'Methods handout', disk: { path: 'Methods handout.pdf', size: 900, stamp: '2' } },
]

function clip(over: Partial<ReaderClip> & Pick<ReaderClip, 'id' | 'text'>): ReaderClip {
  return { sourceId: 'source-a', page: 1, createdAt: 1, kind: 'highlight', ...over }
}

function subjectWithNotes(): Subject {
  const base = newSubject('synthetic-reader', 'Synthetic subject')
  const lesson = {
    ...localEntry({ kind: 'cards', title: 'Spread recall', cards: [{ ask: 'What is spread?', why: 'How far values sit apart.' }] }),
    topicId: 'Spread',
    annotation: 'A synthetic lesson note.',
  }
  return {
    ...base,
    topics: ['Sampling', 'Spread'],
    sources,
    threads: [{ ...base.threads[0]!, entries: [lesson], current: 0 }],
    clips: [
      clip({ id: 'highlight-a', page: 2, text: 'A synthetic highlighted passage.', createdAt: 10, topic: 'Sampling' }),
      clip({ id: 'highlight-b', sourceId: 'source-b', page: 5, text: 'A synthetic second line.', createdAt: 20, note: 'My reason.' }),
      clip({ id: 'highlight-c', page: 7, text: 'A synthetic later passage.', createdAt: 30, topic: 'Spread' }),
    ],
  }
}

function activeSitting(): SittingRun {
  return {
    id: 'sitting-1',
    startedAt: 1,
    day: '2026-12-15',
    status: 'active',
    timing: { mode: 'untimed' },
    clockVisible: false,
    itemIds: ['item-1'],
  }
}

function Notes({ start, page, sourceId, focusClipId }: { start: Subject; page?: number; sourceId?: string; focusClipId?: string }) {
  const [data, setData] = useState(start)
  const write = (ti: number, index: number, text: string) =>
    setData((current) => ({
      ...current,
      threads: current.threads.map((t, j) =>
        j !== ti ? t : { ...t, entries: t.entries.map((e, k) => (k === index ? { ...e, annotation: text || undefined } : e)) },
      ),
    }))
  return (
    <>
      <ReaderClips
        data={data}
        edit={setData}
        sourceId={sourceId}
        page={page}
        focusClipId={focusClipId}
        lessons={sourceId === undefined ? { open: vi.fn(), write } : undefined}
      />
      <output data-testid="clips">{JSON.stringify(data.clips ?? [])}</output>
    </>
  )
}
const savedClips = () => JSON.parse(screen.getByTestId('clips').textContent ?? '[]') as ReaderClip[]

test('under a file, only that file’s highlights on that page show, compactly', () => {
  render(<ReaderClips data={subjectWithNotes()} edit={vi.fn()} sourceId="source-a" page={2} />)
  const section = screen.getByRole('region', { name: 'Notes on this page' })
  expect(within(section).getByText('A synthetic highlighted passage.')).toBeVisible()
  expect(within(section).queryByText('A synthetic later passage.')).not.toBeInTheDocument()
  expect(within(section).queryByText('A synthetic second line.')).not.toBeInTheDocument()
  expect(within(section).queryByText('A synthetic lesson note.')).not.toBeInTheDocument()
  expect(within(section).queryByRole('button', { name: 'Export notes' })).not.toBeInTheDocument()
})

test('the full list holds highlights and lesson notes together, grouped by topic', () => {
  render(<Notes start={subjectWithNotes()} />)
  const notes = screen.getByRole('region', { name: 'Notes' })
  expect(within(notes).getByText('4 notes')).toBeVisible()
  const spread = within(notes).getByRole('group', { name: 'Spread' })
  expect(within(spread).getByText('A synthetic later passage.')).toBeVisible()
  expect(within(spread).getByText('A synthetic lesson note.')).toBeVisible()
  const none = within(notes).getByRole('group', { name: 'No topic' })
  expect(within(none).getByText('A synthetic second line.')).toBeVisible()
  expect(within(none).getByText('My reason.')).toBeVisible()
})

test('the topic filter narrows highlights and lesson notes alike', async () => {
  const user = userEvent.setup()
  render(<Notes start={subjectWithNotes()} />)
  const filter = screen.getByRole('group', { name: 'Topic' })
  await user.click(within(filter).getByRole('button', { name: 'Sampling' }))
  expect(screen.getByText('A synthetic highlighted passage.')).toBeVisible()
  expect(screen.queryByText('A synthetic lesson note.')).not.toBeInTheDocument()
  expect(screen.queryByText('A synthetic second line.')).not.toBeInTheDocument()
  await user.click(within(filter).getByRole('button', { name: 'All' }))
  expect(screen.getByText('A synthetic lesson note.')).toBeVisible()
})

test('a note and topic save on a highlight, and Cancel leaves it unchanged', async () => {
  const user = userEvent.setup()
  render(<Notes start={subjectWithNotes()} />)
  await user.click(screen.getByRole('button', { name: 'Add a note to highlight from Lecture notes, page 2' }))
  await user.type(screen.getByRole('textbox', { name: 'Note' }), 'Ties to the CLT.')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Topic' }), 'Spread')
  await user.click(screen.getByRole('button', { name: 'Save note' }))
  expect(savedClips().find((c) => c.id === 'highlight-a')).toMatchObject({ note: 'Ties to the CLT.', topic: 'Spread' })
  expect(within(screen.getByRole('group', { name: 'Spread' })).getByText('Ties to the CLT.')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Edit note on highlight from Lecture notes, page 2' }))
  await user.clear(screen.getByRole('textbox', { name: 'Note' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(savedClips().find((c) => c.id === 'highlight-a')!.note).toBe('Ties to the CLT.')
})

test('a just-saved highlight opens with its note field ready', () => {
  render(<Notes start={subjectWithNotes()} sourceId="source-a" page={2} focusClipId="highlight-a" />)
  const field = screen.getByRole('textbox', { name: 'Note' })
  expect(field).toHaveFocus()
})

test('a lesson note can be edited from the list', async () => {
  const user = userEvent.setup()
  render(<Notes start={subjectWithNotes()} />)
  await user.click(screen.getByRole('button', { name: 'Edit note on lesson Spread recall' }))
  const field = screen.getByRole('textbox', { name: 'Note' })
  await user.clear(field)
  await user.type(field, 'Rewritten lesson note.')
  await user.click(screen.getByRole('button', { name: 'Save note' }))
  expect(screen.getByText('Rewritten lesson note.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Open lesson Spread recall' })).toBeVisible()
})

test('Export notes previews Markdown, follows the topic filter and copies locally', async () => {
  const user = userEvent.setup()
  const writes: string[] = []
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => void writes.push(text) },
  })
  const start = subjectWithNotes()
  render(<Notes start={start} />)
  await user.click(screen.getByRole('button', { name: 'Export notes' }))
  const preview = () => screen.getByRole('region', { name: 'Notes export preview' })
  expect(preview().textContent).toContain('# Notes · Synthetic subject')
  expect(preview().textContent).toContain('**Lesson: Spread recall**')
  await user.click(screen.getByRole('button', { name: 'Copy Markdown' }))
  expect(writes[0]).toMatch(/^# Notes · Synthetic subject/)
  expect(screen.getByText('Copied 4 notes to the clipboard.')).toBeVisible()
  await user.click(within(screen.getByRole('group', { name: 'Topic' })).getByRole('button', { name: 'Sampling' }))
  expect(preview().textContent).toContain('A synthetic highlighted passage.')
  expect(preview().textContent).not.toContain('Spread recall')
  expect(savedClips()).toEqual(start.clips)
})

test('removing a highlight edits the subject without it', async () => {
  const user = userEvent.setup()
  const data = subjectWithNotes()
  const edit = vi.fn()
  render(<ReaderClips data={data} edit={edit} sourceId="source-a" />)
  await user.click(screen.getByRole('button', { name: 'Remove highlight from Lecture notes, page 2' }))
  expect(edit).toHaveBeenCalledTimes(1)
  const next = edit.mock.calls[0]![0] as Subject
  expect(next.clips?.map((item) => item.id)).toEqual(['highlight-b', 'highlight-c'])
  expect(data.clips).toHaveLength(3)
})

test('an empty list says how to add notes and never calls a provider', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<ReaderClips data={newSubject('empty', 'Empty')} edit={vi.fn()} />)
  expect(screen.getByRole('region', { name: 'Notes' })).toBeVisible()
  expect(screen.getByText(/No notes yet\. Select text in a file and choose Highlight/)).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})

test('an active sitting exposes no notes', () => {
  const data: Subject = { ...subjectWithNotes(), sitting: activeSitting() }
  const { container } = render(<ReaderClips data={data} edit={vi.fn()} lessons={{ open: vi.fn(), write: vi.fn() }} />)
  expect(screen.queryByText('A synthetic highlighted passage.')).not.toBeInTheDocument()
  expect(screen.queryByText('A synthetic lesson note.')).not.toBeInTheDocument()
  expect(container).toBeEmptyDOMElement()
})

test('every note says the teacher reads it, and unticking keeps that one back', async () => {
  const user = userEvent.setup()
  render(<Notes start={subjectWithNotes()} />)
  expect(screen.getByText(/Your teacher reads these notes to spot gaps/)).toBeVisible()
  const highlight = screen.getByRole('checkbox', { name: 'Share highlight from Methods handout, page 5 with teacher' })
  const lesson = screen.getByRole('checkbox', { name: 'Share note on lesson Spread recall with teacher' })
  expect(highlight).toBeChecked()
  expect(lesson).toBeChecked()
  await user.click(highlight)
  expect(highlight).not.toBeChecked()
  expect(savedClips().find((c) => c.id === 'highlight-b')).toMatchObject({ private: true, note: 'My reason.' })
  await user.click(lesson)
  expect(lesson).not.toBeChecked()
  await user.click(highlight)
  expect(savedClips().find((c) => c.id === 'highlight-b')).not.toHaveProperty('private')
})

test('the list under a file page carries the short reminder and the same box', () => {
  render(<ReaderClips data={subjectWithNotes()} edit={vi.fn()} sourceId="source-a" page={2} />)
  expect(screen.getByText('Your teacher sees these notes unless you untick one.')).toBeVisible()
  expect(screen.getByRole('checkbox', { name: 'Share highlight from Lecture notes, page 2 with teacher' })).toBeChecked()
})
