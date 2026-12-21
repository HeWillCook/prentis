import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { answer, examItems, newSubject, proposeExamQuestions, startSitting, submit } from '../src/app'
import type { ExamShare, StudioPort, Subject } from '../src/contracts'
import type { RoomTeacher } from '../src/ui/TeacherSwitch'
import { PracticeExam } from '../src/ui/PracticeExam'
import { SittingReview } from '../src/ui/SittingReview'

// Every fixture is invented. The teacher reads only the chosen file; keys stay suggestions
// until the learner checks them while marking, and nothing here writes evidence.

const now = 1_800_000_000_000
const clock = () => ({ now, day: '2026-12-14', id: () => crypto.randomUUID() })

function subject(): Subject {
  const data = newSubject('pe', 'Stats')
  return {
    ...data,
    topics: ['Intervals'],
    contract: { exam: { date: '2026-12-20' } },
    sources: [
      { id: 'final', name: 'Practice final.pdf', count: 2, gaps: 0 },
      { id: 'slides', name: 'Lecture 6 slides.pdf', count: 1, gaps: 0 },
    ],
  }
}

const reply = JSON.stringify({
  questions: [
    { number: '1', page: 1, stem: 'Find $P(Z<1)$ to four places.', key: '0.8413', answer: 'number', table: 'z', topic: 'Intervals' },
    { number: '2', page: 2, stem: 'State the conclusion at $\\alpha=0.05$.', key: 'Reject H0.', answer: 'written' },
  ],
})

function Host({ initial, port, onEdit, teacher }: { initial: Subject; port: Partial<StudioPort>; onEdit?: (next: Subject) => void; teacher?: RoomTeacher }) {
  const [data, setData] = useState(initial)
  return (
    <PracticeExam
      data={data}
      edit={(next) => {
        onEdit?.(next)
        setData(next)
      }}
      close={() => {}}
      port={{ cancel: vi.fn(async () => {}), ...port } as unknown as StudioPort}
      install="managed"
      model="gemini-4-neon-medium"
      teacher={teacher}
      flush={async () => 7}
      readPages={async () => [
        { page: 1, text: '1. Find P(Z<1).' },
        { page: 2, text: '2. State the conclusion.' },
      ]}
    />
  )
}

test('reading an exam sends only the chosen file, adds its questions, and keeps every key hidden', async () => {
  const shares: ExamShare[] = []
  const previewExam = vi.fn(async (share: ExamShare) => {
    shares.push(share)
    return 'approved'
  })
  const readExam = vi.fn(async () => reply)
  const edits: Subject[] = []
  render(<Host initial={subject()} port={{ previewExam, readExam }} onEdit={(next) => edits.push(next)} />)
  const user = userEvent.setup()
  expect(screen.getByText(/reads only the file you choose/)).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Read this exam' }))
  await waitFor(() => expect(screen.getByText(/Added 2 questions from Practice final.pdf/)).toBeTruthy())
  expect(shares).toEqual([
    {
      id: 'pe',
      revision: 7,
      install: 'managed',
      model: 'gemini-4-neon-medium',
      exam: { source: 'final', pages: [{ page: 1, text: '1. Find P(Z<1).' }, { page: 2, text: '2. State the conclusion.' }] },
    },
  ])
  expect(readExam).toHaveBeenCalledWith(shares[0], 'approved')
  expect(edits.at(-1)!.examQuestions!.every((q) => q.status === 'suggested')).toBe(true)
  const exam = screen.getByRole('region', { name: 'Practice final.pdf' })
  expect(within(exam).getByText(/2 keys to check when you mark/)).toBeTruthy()
  await user.click(within(exam).getByText('Questions'))
  expect(within(exam).getByText(/Uses the z table/)).toBeTruthy()
  expect(within(exam).queryByText('0.8413')).toBeNull()
})

test('a reply that is not the expected JSON adds nothing and says so', async () => {
  render(<Host initial={subject()} port={{ previewExam: async () => 'ok', readExam: async () => 'I could not read it.' }} />)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Read this exam' }))
  await waitFor(() => expect(screen.getByText(/No new questions.*could not be used/)).toBeTruthy())
})

test('a read that runs out of usage says so and offers another connected plan', async () => {
  const switchTo = vi.fn()
  const teacher: RoomTeacher = {
    choice: { harness: 'antigravity', models: {} },
    lanes: {
      lesson: 'gemini-4-neon-medium',
      library: 'gemini-4-neon-medium',
      check: 'gemini-4-hydrogen-medium',
      chat: 'gemini-4-hydrogen-medium',
    },
    connected: ['antigravity', 'claude'],
    switchTo,
  }
  const readExam = vi.fn(async () => {
    throw 'Out of quota: your plan has no usage left right now.'
  })
  render(<Host initial={subject()} port={{ previewExam: async () => 'ok', readExam }} teacher={teacher} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Read this exam' }))
  await waitFor(() => expect(screen.getByText(/no usage left right now, so the exam wasn’t read/)).toBeTruthy())
  const offer = screen.getByRole('group', { name: 'Use another teacher' })
  await user.click(within(offer).getByRole('button', { name: 'Switch to Claude Code' }))
  expect(switchTo).toHaveBeenCalledWith('claude')
  expect(screen.getByText(/Now using Claude Code.*Read this exam/)).toBeTruthy()
  // Switching never reads by itself: a different plan is the learner's to spend.
  expect(readExam).toHaveBeenCalledTimes(1)
})

function withQuestions(): Subject {
  return proposeExamQuestions(subject(), 'final', JSON.parse(reply).questions, clock()).data
}

test('practise: try first, then check the suggested key, then the checker marks it', async () => {
  const edits: Subject[] = []
  render(<Host initial={withQuestions()} port={{}} onEdit={(next) => edits.push(next)} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Practise' }))
  const run = screen.getByRole('region', { name: 'Practise Practice final.pdf' })
  expect(within(run).getByText('Uses the z table.')).toBeTruthy()
  // The key is not on screen before an answer.
  expect(within(run).queryByText('0.8413')).toBeNull()
  await user.type(within(run).getByRole('textbox', { name: 'Your answer' }), '0.841')
  await user.click(within(run).getByRole('button', { name: 'Mark' }))
  expect(within(run).getByText(/Suggested key · check it before it counts/)).toBeTruthy()
  // Nothing is marked until the key is kept.
  expect(within(run).queryByText('Right.')).toBeNull()
  await user.click(within(run).getByRole('button', { name: 'The key is right' }))
  expect(within(run).getByText('Right.')).toBeTruthy()
  expect(edits.at(-1)!.examQuestions![0]!.status).toBe('kept')
  await user.click(within(run).getByRole('button', { name: 'Next' }))
  // Written working: fix the key, then mark it yourself.
  await user.type(within(run).getByRole('textbox', { name: 'Your answer' }), 'Reject')
  await user.click(within(run).getByRole('button', { name: 'Mark' }))
  await user.click(within(run).getByRole('button', { name: 'Fix the key' }))
  const key = within(run).getByRole('textbox', { name: 'Correct key' })
  await user.clear(key)
  await user.type(key, 'Reject H0: the mean differs.')
  await user.click(within(run).getByRole('button', { name: 'Save the key' }))
  expect(within(run).getByText(/mark it yourself/)).toBeTruthy()
  await user.click(within(run).getByRole('button', { name: 'I had it' }))
  await user.click(within(run).getByRole('button', { name: 'Next' }))
  expect(within(run).getByText('2 done · 2 right · 1 marked by you · 2 keys checked')).toBeTruthy()
  expect(edits.at(-1)!.examQuestions![1]).toMatchObject({ status: 'kept', key: 'Reject H0: the mean differs.' })
  expect(edits.at(-1)!.evidence ?? []).toHaveLength(0)
})

test('after a sitting, each exam answer is marked once its key is kept', async () => {
  let data = withQuestions()
  const ids = examItems(data, 'final').map((item) => item.id)
  data = startSitting(data, clock(), { itemIds: ids }).data
  data = answer(data, ids[0]!, '0.8413', now + 1).data
  data = answer(data, ids[1]!, 'Reject', now + 2).data
  data = submit(data, { ...clock(), now: now + 10 }, () => '2026-12-14').data
  function ReviewHost() {
    const [live, setLive] = useState(data)
    data = live
    return <SittingReview data={live} edit={setLive} close={() => {}} />
  }
  render(<ReviewHost />)
  const user = userEvent.setup()
  const marking = screen.getByRole('region', { name: 'Mark your exam answers' })
  const first = within(marking).getByRole('listitem', { name: 'Exam question 1' })
  expect(within(first).getByText('Suggested key')).toBeTruthy()
  await user.click(within(first).getByRole('button', { name: 'The key is right' }))
  await waitFor(() => expect(data.sitting!.results![ids[0]!]).toMatchObject({ judged: true, correct: true }))
  const second = within(screen.getByRole('region', { name: 'Mark your exam answers' })).getByRole('listitem', { name: 'Exam question 2' })
  await user.click(within(second).getByRole('button', { name: 'The key is right' }))
  await user.click(within(screen.getByRole('listitem', { name: 'Exam question 2' })).getByRole('button', { name: 'I didn’t' }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Mark your exam answers' })).toBeNull())
  expect(data.sitting!.results![ids[1]!]).toMatchObject({ judged: true, correct: false, keyed: false })
  expect(data.evidence ?? []).toHaveLength(0)
})
