import { expect, test } from 'vitest'
import {
  confirmBankEntry,
  finishTurn,
  lessonContext,
  mainThread,
  newSubject,
  parseLesson,
  type Clock,
} from '../src/app'
import { changesNote, undoChip } from '../src/ui/StudyRoom'
import { subject, type BankEntry, type Share, type Subject } from '../src/contracts'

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

// A subject with two uploads, so a proposal can name one only when it matches exactly
// and cites a page that upload has.
function desk(): Subject {
  return {
    ...newSubject('a', 'Diff Eq'),
    sources: [
      { id: 'u1', name: 'Lecture 6.pdf', count: 50, gaps: 0 },
      { id: 'u2', name: 'Handout.pdf', disk: { path: 'Handout.pdf', size: 1, stamp: '1' } },
    ],
  }
}

function share(data: Subject, over: Partial<Share> = {}): Share {
  return {
    ...lessonContext(data, 1),
    refs: [],
    id: data.id,
    install: 'local',
    model: 'gemini-4-neon-medium',
    revision: 1,
    ...over,
  }
}

// A bank entry the learner already keeps, so a proposal can meet it.
function kept(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'kept',
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'unverified',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

// Parsing

test('a reply may propose up to three bank entries and keeps their limits', () => {
  const parsed = reply([
    candidate(),
    candidate({ kind: 'constant', title: '  g  ', body: 'g = 9.81' }),
    candidate({ kind: 'definition', title: 'Portfolio', body: 'A set of positions.', appliesWhen: 'Investing' }),
  ])
  expect(parsed.bank!.candidates).toHaveLength(3)
  expect(parsed.bank!.candidates[1]).toMatchObject({ title: 'g', body: 'g = 9.81' })
  expect(parsed.bank).toMatchObject({ dropped: 0, overCap: 0 })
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
  expect(parsed.bank!.candidates.map((item) => item.title)).toEqual(['Integrating factor', 'Chain rule'])
  expect(parsed.bank).toMatchObject({ dropped: 4, overCap: 0 })
})

test('a fourth complete proposal is over the cap, not malformed', () => {
  const parsed = reply([1, 2, 3, 4].map((n) => candidate({ title: 'Entry ' + n, body: 'x = ' + n })))
  expect(parsed.bank!.candidates.map((item) => item.title)).toEqual(['Entry 1', 'Entry 2', 'Entry 3'])
  expect(parsed.bank).toMatchObject({ dropped: 0, overCap: 1 })
})

test('a candidate may not set the fields the app owns', () => {
  for (const extra of [
    { status: 'confirmed' },
    { by: 'learner' },
    { source: { label: 'Lecture 6.pdf', page: 3, uploadId: 'u1' } },
    // The app takes the topic from the current topic; proposals never carry their own.
    { topic: 'Risk' },
    { symbols: [{ symbol: 'w', meaning: 'weight' }] },
  ])
    expect(reply([candidate(extra)]).bank).toMatchObject({ dropped: 1, overCap: 0 })
})

test('a reply with no candidates is unchanged', () => {
  expect(parseLesson(JSON.stringify({ text: 'Plain.' }))).toEqual({ text: 'Plain.' })
})

// The turn applies them

test('a turn with candidates adds unverified teacher entries and one chip', () => {
  const sent = desk()
  const turn = finishTurn(
    sent,
    sent,
    reply([candidate(), candidate({ title: 'Second', body: 'y = 2' })]),
    share(sent),
    clock(),
  )
  expect(turn.data.bank).toHaveLength(2)
  for (const entry of turn.data.bank!) {
    expect(entry).toMatchObject({ status: 'unverified', by: 'teacher', source: { kind: 'teacher' } })
  }
  const chips = turn.saved.filter((change) => change.kind === 'bank')
  expect(chips).toHaveLength(1)
  expect(chips[0]!.label).toBe('Bank: 2 added, not yet confirmed')
  expect(subject.safeParse(turn.data).success).toBe(true)
  // The proposals are bank data, never part of the conversation entry.
  expect(mainThread(turn.data).entries.at(-1)).not.toHaveProperty('bank')
  expect(turn.reply).not.toHaveProperty('bank')
})

test('Undo removes exactly the entries this turn proposed', () => {
  const existing = kept({ status: 'confirmed' })
  const sent = { ...desk(), bank: [existing] }
  const turn = finishTurn(
    sent,
    sent,
    reply([candidate(), candidate({ title: 'Second', body: 'y = 2' })]),
    share(sent),
    clock(),
  )
  expect(turn.data.bank).toHaveLength(3)
  const chip = turn.saved.find((change) => change.kind === 'bank' && change.undo)!
  expect(chip.label).toBe('Bank: 2 added, not yet confirmed')
  expect(chip.undo!(turn.data).bank).toEqual([existing])
})

test('a refusal keeps the chip and leaves the bank alone', () => {
  const sent = desk()
  const turn = finishTurn(sent, sent, reply([candidate()]), share(sent), clock())
  const change = turn.saved.find((change) => change.kind === 'bank')!
  // The learner confirms the entry before reaching for Undo on the turn's chip.
  const confirmed = confirmBankEntry(turn.data, turn.data.bank![0]!.id, clock(2000))
  const edits: Subject[] = []
  let announced = ''
  const kept = undoChip(
    { label: change.label, undo: () => edits.push(turn.data), refusal: change.refusal },
    confirmed.data,
    (note) => {
      announced = note
    },
  )
  expect(kept).toBe(false)
  expect(announced).toMatch(/changed since/)
  expect(edits).toHaveLength(0)
  expect(confirmed.data.bank![0]!.status).toBe('confirmed')
})

test('the whole turn says Undo is in History only when a change has one', () => {
  expect(changesNote([{ label: 'Bank: 2 added, not yet confirmed', undo: () => {} }])).toBe(
    'Bank: 2 added, not yet confirmed. Undo is in History.',
  )
  expect(changesNote([{ label: 'Bank: nothing added · 1 left out' }])).toBe('Bank: nothing added · 1 left out')
})

test('a duplicate of the bank is skipped and the turn says which', () => {
  const sent = { ...desk(), bank: [kept()] }
  const turn = finishTurn(
    sent,
    sent,
    reply([candidate({ title: 'MSE', body: 'MSE = SSE / (n - p)' }), candidate({ title: 'Second', body: 'y = 2' })]),
    share(sent),
    clock(),
  )
  expect(turn.data.bank).toHaveLength(2)
  const chips = turn.saved.filter((change) => change.kind === 'bank')
  expect(chips).toHaveLength(1)
  expect(chips[0]!.label).toBe('Bank: 1 added, not yet confirmed · 1 already in your bank')
})

test('two of the same proposal in one turn say already there, not already in your bank', () => {
  const sent = desk()
  const turn = finishTurn(sent, sent, reply([candidate(), candidate()]), share(sent), clock())
  expect(turn.data.bank).toHaveLength(1)
  const label = turn.saved.find((change) => change.kind === 'bank')!.label
  expect(label).toBe('Bank: 1 added, not yet confirmed · 1 already there')
  expect(label).not.toMatch(/already in your bank/)
})

test('a fourth complete proposal says it is over the per-turn limit', () => {
  const sent = desk()
  const turn = finishTurn(
    sent,
    sent,
    reply([1, 2, 3, 4].map((n) => candidate({ title: 'Entry ' + n, body: 'x = ' + n }))),
    share(sent),
    clock(),
  )
  expect(turn.data.bank).toHaveLength(3)
  expect(turn.saved.find((change) => change.kind === 'bank')!.label).toBe(
    'Bank: 3 added, not yet confirmed · 1 over the 3-per-turn limit',
  )
})

test('a turn whose every proposal was malformed still says so', () => {
  const sent = desk()
  const turn = finishTurn(sent, sent, reply([candidate({ title: '' }), candidate({ kind: 'poem' })]), share(sent), clock())
  expect(turn.data.bank).toBeUndefined()
  const chips = turn.saved.filter((change) => change.kind === 'bank')
  expect(chips).toHaveLength(1)
  expect(chips[0]!.label).toBe('Bank: nothing added · 2 left out')
  expect(chips[0]!.undo).toBeUndefined()
  expect(changesNote(chips.map((change) => ({ label: change.label })))).not.toMatch(/Undo/)
})

test('a proposal names an upload only when its label matches one and the page is on it', () => {
  const sent = desk()
  const proposals = [
    candidate({ title: 'From the handout', body: 'a = b + c', source: { label: 'Lecture 6.pdf', page: 41 } }),
    candidate({ title: 'No page', body: 'd = e + f', source: { label: 'Lecture 6.pdf' } }),
    candidate({ title: 'Near miss', body: 'g = h + i', source: { label: 'lecture 6.pdf', page: 3 } }),
  ]
  const afterCap = [
    candidate({ title: 'Past the end', body: 'j = k + l', source: { label: 'Lecture 6.pdf', page: 51 } }),
    candidate({ title: 'No count', body: 'm = n + o', source: { label: 'Handout.pdf', page: 900 } }),
  ]
  const first = finishTurn(sent, sent, reply(proposals), share(sent), clock())
  const second = finishTurn(first.data, first.data, reply(afterCap), share(first.data), clock())
  const byTitle = new Map(second.data.bank!.map((entry) => [entry.title, entry.source]))
  expect(byTitle.get('From the handout')).toEqual({ kind: 'upload', label: 'Lecture 6.pdf', uploadId: 'u1', page: 41 })
  expect(byTitle.get('No page')).toEqual({ kind: 'teacher', label: 'Lecture 6.pdf' })
  expect(byTitle.get('Near miss')).toEqual({ kind: 'teacher', label: 'lecture 6.pdf' })
  expect(byTitle.get('Past the end')).toEqual({ kind: 'teacher', label: 'Lecture 6.pdf' })
  expect(byTitle.get('No count')).toEqual({ kind: 'upload', label: 'Handout.pdf', uploadId: 'u2', page: 900 })
})

test('a hint or check reply never proposes', () => {
  for (const over of [
    { check: 'hint', focus: '{"request":"hint"}' },
    { check: 'check', focus: '{"submission":"exercise","keyMatches":false}' },
    { check: 'check', focus: '{"submission":"exercise","keyMatches":true}' },
  ]) {
    const sent = desk()
    const turn = finishTurn(sent, sent, reply([candidate()]), share(sent, over), clock())
    expect(turn.data.bank).toBeUndefined()
    expect(turn.saved.some((change) => change.kind === 'bank')).toBe(false)
  }
})

test('a turn without candidates changes no bank entry', () => {
  const sent = desk()
  const turn = finishTurn(sent, sent, { text: 'Just talk.' }, share(sent), clock())
  expect(turn.data.bank).toBeUndefined()
  expect(turn.saved.some((change) => change.kind === 'bank')).toBe(false)
})
