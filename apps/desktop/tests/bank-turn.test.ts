import { expect, test } from 'vitest'
import {
  finishTurn,
  lessonContext,
  mainThread,
  newSubject,
  parseLesson,
  type Clock,
} from '../src/app'
import { subject, type Share, type Subject } from '../src/contracts'

let sequence = 0
const clock = (now = 1000): Clock => ({ now, day: '2026-12-13', id: () => `turn-${++sequence}` })

const candidate = (over: Record<string, unknown> = {}) => ({
  kind: 'formula',
  title: 'Integrating factor',
  body: '\\mu(x) = e^{\\int P(x)\\,dx}',
  ...over,
})

const reply = (candidates: unknown[], text = 'Here is the integrating factor.') =>
  parseLesson(JSON.stringify({ text, bankCandidates: candidates }))

// A subject with one upload, so a proposal can name it only when it matches exactly.
function desk(): Subject {
  return {
    ...newSubject('a', 'Diff Eq'),
    sources: [{ id: 'u1', name: 'Lecture 6.pdf', count: 50, gaps: 0 }],
  }
}

function share(data: Subject): Share {
  return { ...lessonContext(data, 1), refs: [], id: data.id, install: 'local', model: 'gemini-4-neon-medium', revision: 1 }
}

// Parsing

test('a reply may propose up to three bank entries and keeps their limits', () => {
  const parsed = reply([
    candidate(),
    candidate({ kind: 'constant', title: '  g  ', body: 'g = 9.81' }),
    candidate({ kind: 'definition', title: 'Portfolio', body: 'A set of positions.', appliesWhen: 'Investing', topic: 'Risk', symbols: [{ symbol: 'w', meaning: 'weight' }] }),
  ])
  expect(parsed.bankCandidates).toHaveLength(3)
  expect(parsed.bankCandidates![1]).toMatchObject({ title: 'g', body: 'g = 9.81' })
  expect(parsed.bankDropped).toBeUndefined()
})

test('each malformed candidate is dropped on its own and the count is kept', () => {
  const parsed = reply([
    candidate(),
    candidate({ title: '' }),
    candidate({ kind: 'poem' }),
    candidate({ body: 'x'.repeat(4001) }),
    candidate({ title: 'Second', body: 'y = 2', extra: 'not allowed' }),
    candidate({ kind: 'rule', title: 'Chain rule', body: '$(fg)’ = f’g + fg’$' }),
  ])
  expect(parsed.text).toBe('Here is the integrating factor.')
  expect(parsed.bankCandidates!.map((item) => item.title)).toEqual(['Integrating factor', 'Chain rule'])
  expect(parsed.bankDropped).toBe(4)
})

test('a reply proposing more than three keeps the first three valid ones', () => {
  const parsed = reply([1, 2, 3, 4, 5].map((n) => candidate({ title: 'Entry ' + n, body: 'x = ' + n })))
  expect(parsed.bankCandidates!.map((item) => item.title)).toEqual(['Entry 1', 'Entry 2', 'Entry 3'])
  expect(parsed.bankDropped).toBe(2)
})

test('a reply with no candidates is unchanged', () => {
  expect(parseLesson(JSON.stringify({ text: 'Plain.' }))).toEqual({ text: 'Plain.' })
})

// The turn applies them

test('a turn with candidates adds unverified teacher entries and one chip', () => {
  const sent = desk()
  const turn = finishTurn(sent, sent, reply([candidate(), candidate({ title: 'Second', body: 'y = 2' })]), share(sent), clock())
  expect(turn.data.bank).toHaveLength(2)
  for (const entry of turn.data.bank!) {
    expect(entry).toMatchObject({ status: 'unverified', by: 'teacher', source: { kind: 'teacher' } })
  }
  const chips = turn.saved.filter((change) => change.kind === 'bank')
  expect(chips).toHaveLength(1)
  expect(chips[0]!.label).toBe('Bank: 2 to confirm')
  expect(subject.safeParse(turn.data).success).toBe(true)
  // The proposals are bank data, never part of the conversation entry.
  expect(mainThread(turn.data).entries.at(-1)).not.toHaveProperty('bankCandidates')
  expect(turn.reply).not.toHaveProperty('bankCandidates')
})

test('Undo removes exactly the entries this turn proposed', () => {
  const existing = {
    id: 'kept',
    kind: 'formula' as const,
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner' as const, label: 'Typed it in' },
    status: 'confirmed' as const,
    by: 'learner' as const,
    createdAt: 1,
    updatedAt: 1,
  }
  const sent = { ...desk(), bank: [existing] }
  const turn = finishTurn(sent, sent, reply([candidate(), candidate({ title: 'Second', body: 'y = 2' })]), share(sent), clock())
  expect(turn.data.bank).toHaveLength(3)
  const chip = turn.saved.find((change) => change.kind === 'bank' && change.undo)!
  expect(chip.label).toBe('Bank: 2 to confirm')
  expect(chip.undo!(turn.data).bank).toEqual([existing])
})

test('a duplicate is skipped and the turn says so plainly', () => {
  const existing = {
    id: 'kept',
    kind: 'formula' as const,
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner' as const, label: 'Typed it in' },
    status: 'unverified' as const,
    by: 'learner' as const,
    createdAt: 1,
    updatedAt: 1,
  }
  const sent = { ...desk(), bank: [existing] }
  const turn = finishTurn(
    sent,
    sent,
    reply([candidate({ title: 'MSE', body: 'MSE = SSE / (n - p)' }), candidate({ title: 'Second', body: 'y = 2' })]),
    share(sent),
    clock(),
  )
  expect(turn.data.bank).toHaveLength(2)
  const labels = turn.saved.filter((change) => change.kind === 'bank').map((change) => change.label)
  expect(labels).toContain('Bank: 1 to confirm')
  expect(labels.join(' ')).toMatch(/1 was already in your bank/)
})

test('a malformed proposal never fails the turn, and the turn names what was left out', () => {
  const sent = desk()
  const turn = finishTurn(sent, sent, reply([candidate(), candidate({ title: '' })]), share(sent), clock())
  expect(turn.data.bank).toHaveLength(1)
  expect(turn.saved.find((change) => change.kind === 'bank' && change.undo)!.label).toBe('Bank: 1 to confirm')
  expect(turn.saved.map((change) => change.label).join(' ')).toMatch(/1 proposed entry was not a complete bank entry/)
})

test('a proposal names an upload only when its label matches one and it cites a page', () => {
  const sent = desk()
  const turn = finishTurn(
    sent,
    sent,
    reply([
      candidate({ title: 'From the handout', body: 'a = b + c', source: { label: 'Lecture 6.pdf', page: 41 } }),
      candidate({ title: 'No page', body: 'd = e + f', source: { label: 'Lecture 6.pdf' } }),
      candidate({ title: 'Near miss', body: 'g = h + i', source: { label: 'lecture 6.pdf', page: 3 } }),
    ]),
    share(sent),
    clock(),
  )
  const byTitle = new Map(turn.data.bank!.map((entry) => [entry.title, entry.source]))
  expect(byTitle.get('From the handout')).toEqual({ kind: 'upload', label: 'Lecture 6.pdf', uploadId: 'u1', page: 41 })
  expect(byTitle.get('No page')).toEqual({ kind: 'teacher', label: 'Lecture 6.pdf' })
  expect(byTitle.get('Near miss')).toEqual({ kind: 'teacher', label: 'lecture 6.pdf' })
})

test('a turn without candidates changes no bank entry', () => {
  const sent = desk()
  const turn = finishTurn(sent, sent, { text: 'Just talk.' }, share(sent), clock())
  expect(turn.data.bank).toBeUndefined()
  expect(turn.saved.some((change) => change.kind === 'bank')).toBe(false)
})
