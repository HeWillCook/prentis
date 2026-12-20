import { expect, test } from 'vitest'
import { exportFolderName, newSubject, proposeExamQuestions, keepExamKey, startSitting, examItems, subjectExport } from '../src/app'
import { bankEntry, type Subject } from '../src/contracts'

// Every fixture is invented. Export builds plain Markdown locally from what the subject keeps.

const clock = () => ({ now: 1, day: '2026-12-14', id: () => crypto.randomUUID() })
const entry = (patch: object) =>
  bankEntry.parse({ id: 'b1', kind: 'formula', title: 'Standard error', body: '\\sigma/\\sqrt{n}', topic: 'Sampling', source: { kind: 'learner', label: 'Typed it in' }, status: 'confirmed', by: 'learner', createdAt: 1, updatedAt: 1, ...patch })

function subject(): Subject {
  const data = newSubject('ex', 'Stats: Fall / Final')
  return {
    ...data,
    goal: 'Pass the final',
    contract: { exam: { date: '2026-12-20' } },
    sources: [{ id: 'final', name: 'Practice final.pdf', count: 1, gaps: 0 }, { id: 'notes', name: 'Notes.md', count: 1, gaps: 0 }],
    journey: { steps: [{ id: 's1', topic: 'Sampling', task: 'Standard error drills', minutes: 20 }, { id: 's2', topic: 'Intervals', task: 'Build a CI', minutes: 25 }], next: 's2', reason: 'Intervals build on the standard error.', accepted: 1, archived: [] },
    bank: [
      entry({ pinned: true, mistake: 'I forget the square root', symbols: [{ symbol: 'n', meaning: 'sample size' }], appliesWhen: 'Known sigma' }),
      entry({ id: 'b2', title: 'Guessed', body: 'x = 1', status: 'unverified', by: 'teacher', source: { kind: 'teacher', label: 'Teacher' } }),
    ],
    struggles: [{ id: 'w1', text: 'Mixing up SD and SE', topicId: 's1', evidence: ['e1'], status: 'active' }],
    clips: [{ id: 'c1', sourceId: 'notes', page: 1, text: 'SE shrinks with n.', note: 'so more data, tighter CI', kind: 'highlight', createdAt: 1 }],
  }
}

test('a subject exports a fixed set of Markdown files with kept entries only', () => {
  const out = subjectExport(subject(), 1, '2026-12-20')
  expect(out.reason).toBeUndefined()
  expect(out.folder).toBe('Stats Fall Final (Prentis)')
  expect(out.files.map((f) => f.name)).toEqual(['README.md', 'Cheat sheet.md', 'Notes.md', 'Plan.md', 'Misses.md'])
  const file = (name: string) => out.files.find((f) => f.name === name)!.text
  expect(file('README.md')).toContain('[Cheat sheet](Cheat%20sheet.md): 1 kept bank entry')
  expect(file('Cheat sheet.md')).toContain('$$\n\\sigma/\\sqrt{n}\n$$')
  expect(file('Cheat sheet.md')).toContain('**My note:** I forget the square root')
  expect(file('Cheat sheet.md')).toContain('$n$ sample size')
  expect(file('Cheat sheet.md')).not.toContain('Guessed')
  expect(file('Notes.md')).toContain('SE shrinks with n.')
  expect(file('Plan.md')).toContain('2. [ ] **Intervals** — Build a CI (25 min)')
  expect(file('Plan.md')).toContain('**← next**')
  expect(file('Plan.md')).toContain('Exam: 2026-12-20')
  expect(file('Misses.md')).toContain('Mixing up SD and SE (Sampling)')
  expect(file('Misses.md')).toContain('**Standard error:** I forget the square root')
})

test('practice exam keys are exported only once checked', () => {
  let data = proposeExamQuestions(subject(), 'final', [
    { number: '1', stem: 'Find P(Z<1).', key: '0.8413', answer: 'number', table: 'z' },
    { number: '2', stem: 'Find the CI.', key: '[1, 2]', answer: 'written' },
  ], clock()).data
  data = keepExamKey(data, data.examQuestions![0]!.id, clock()).data
  const text = subjectExport(data, 1, '2026-12-20').files.find((f) => f.name === 'Practice exams.md')!.text
  expect(text).toContain('Key: 0.8413')
  expect(text).toContain('Uses the z table')
  expect(text).not.toContain('[1, 2]')
  expect(text).toContain('Key not checked yet')
})

test('an empty subject still exports a README, and nothing is exported during a sitting', () => {
  const empty = subjectExport(newSubject('e', 'Empty'), 1, '2026-12-20')
  expect(empty.files.map((f) => f.name)).toEqual(['README.md'])
  expect(empty.files[0]!.text).toContain('Nothing kept yet')
  let data = proposeExamQuestions(subject(), 'final', [{ stem: 'Q', key: '1', answer: 'number' }], clock()).data
  data = startSitting(data, clock(), { itemIds: examItems(data, 'final').map((i) => i.id) }).data
  const refused = subjectExport(data, 1, '2026-12-20')
  expect(refused.files).toEqual([])
  expect(refused.reason).toMatch(/sitting/)
})

test('folder names never carry path characters or a hidden-file prefix', () => {
  expect(exportFolderName('../../etc/passwd')).toBe('etc passwd (Prentis)')
  expect(exportFolderName('...')).toBe('Subject (Prentis)')
  expect(exportFolderName('a\u0000b:c')).toBe('a b c (Prentis)')
})

test('the plan never marks a step already done on your own as next', () => {
  const done = { id: 'e2', thread: 'first', at: 1, day: '2026-12-14', topicId: 's2', board: 0, step: 0, task: '0123456789abcdef', result: 'match' as const, keyed: true, help: { hint: 0, walkthrough: false, visual: false, revealed: false } }
  const plan = subjectExport({ ...subject(), evidence: [done] }, 2, '2026-12-20').files.find((f) => f.name === 'Plan.md')!.text
  expect(plan).toContain('2. [x] **Intervals**')
  expect(plan).not.toContain('← next')
  const moved = { ...subject(), journey: { ...subject().journey!, next: 's1' }, evidence: [{ ...done, topicId: 's1' }] }
  const after = subjectExport(moved, 2, '2026-12-20').files.find((f) => f.name === 'Plan.md')!.text
  expect(after).toMatch(/2\. \[ \] \*\*Intervals\*\*.*← next/)
})
