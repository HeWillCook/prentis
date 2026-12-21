import { expect, test } from 'vitest'
import {
  addBankEntry,
  bankEntryWarnings,
  changeMain,
  confirmBankEntry,
  editBankEntry,
  findBankDuplicate,
  maxBankEntries,
  migrateLearnerBankEntries,
  newSubject,
  outsideSitting,
  pinBankEntry,
  proposeBankEntries,
  removeBankEntry,
  searchBank,
  usableBankEntries,
  verificationWarnings,
  type BankCandidate,
  type Clock,
  type SavedChange,
} from '../src/app'
import { bankEntry, subject, type BankEntry, type Subject } from '../src/contracts'

let sequence = 0
// A clock the functions never read from the real one: ids and times are invented here.
const at = (now = 1000): Clock => ({ now, day: '2026-12-13', id: () => `bank-${++sequence}` })

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'e1',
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

function withBank(bank: BankEntry[] | undefined): Subject {
  const base = newSubject('s', 'ISYE 3770')
  return bank === undefined ? base : { ...base, bank }
}

const importCandidate: BankCandidate = {
  kind: 'formula',
  title: 'Integrating factor',
  body: '\\mu(x) = e^{\\int P(x)\\,dx}',
  symbols: [{ symbol: 'μ(x)', meaning: 'integrating factor' }],
  appliesWhen: 'First-order linear equations',
  topic: 'First-order ODEs',
  source: { kind: 'upload', label: 'Lecture 6 p.41', uploadId: 'u1', page: 41 },
  by: 'teacher',
}

// Schema

test('a bank entry keeps its documented fields and refuses an unknown one', () => {
  const valid = entry({
    symbols: [{ symbol: 'μ(x)', meaning: 'integrating factor' }],
    appliesWhen: 'First-order linear equations',
    mistake: 'I dropped the minus sign',
    topic: 'First-order ODEs',
    source: { kind: 'upload', label: 'Lecture 6 p.41', uploadId: 'u1', page: 41 },
    pack: 'math-stats',
  })
  expect(bankEntry.parse(valid)).toEqual(valid)
  expect(bankEntry.safeParse({ ...valid, colour: 'blue' }).success).toBe(false)
  // An optional term colour from a Beat parses, and old symbols without one still parse.
  const colored = entry({ symbols: [{ symbol: 'c', meaning: 'Damping', color: 'clay' }] })
  expect(bankEntry.parse(colored).symbols?.[0]?.color).toBe('clay')
  expect(bankEntry.parse(entry({ symbols: [{ symbol: 'c', meaning: 'Damping' }] })).symbols?.[0]?.color).toBeUndefined()
  expect(
    bankEntry.safeParse(entry({ symbols: [{ symbol: 'c', meaning: 'Damping', color: 'blue' as never }] })).success,
  ).toBe(false)
})

test('a bank entry refuses values past its limits', () => {
  expect(bankEntry.safeParse(entry({ title: 'x'.repeat(121) })).success).toBe(false)
  expect(bankEntry.safeParse(entry({ body: 'x'.repeat(4001) })).success).toBe(false)
  expect(bankEntry.safeParse(entry({ appliesWhen: 'x'.repeat(301) })).success).toBe(false)
  expect(bankEntry.safeParse(entry({ mistake: 'x'.repeat(301) })).success).toBe(false)
  expect(
    bankEntry.safeParse(
      entry({ symbols: Array.from({ length: 25 }, (_, i) => ({ symbol: 's' + i, meaning: 'a meaning' })) }),
    ).success,
  ).toBe(false)
  expect(
    bankEntry.safeParse(entry({ source: { kind: 'upload', label: 'page zero', uploadId: 'u1', page: 0 } })).success,
  ).toBe(false)
  expect(bankEntry.safeParse({ ...entry(), kind: 'poem' }).success).toBe(false)
})

test('a source names what it points at, and only that', () => {
  // An upload must name its upload; a page is optional.
  expect(bankEntry.safeParse({ ...entry(), source: { kind: 'upload', label: 'Lecture 6' } }).success).toBe(false)
  expect(bankEntry.safeParse({ ...entry(), source: { kind: 'upload', label: 'Lecture 6', uploadId: 'u1' } }).success).toBe(
    true,
  )
  expect(
    bankEntry.safeParse({ ...entry(), source: { kind: 'upload', label: 'Lecture 6', uploadId: 'u1', page: 41 } }).success,
  ).toBe(true)
  // A Beat may name its module; nothing else may.
  expect(bankEntry.safeParse({ ...entry(), source: { kind: 'beat', label: 'Limits', moduleId: 'm1' } }).success).toBe(true)
  expect(bankEntry.safeParse({ ...entry(), source: { kind: 'beat', label: 'Limits', uploadId: 'u1' } }).success).toBe(
    false,
  )
  expect(
    bankEntry.safeParse({ ...entry(), source: { kind: 'learner', label: 'Typed it in', moduleId: 'm1' } }).success,
  ).toBe(false)
  expect(bankEntry.safeParse({ ...entry(), source: { kind: 'teacher', label: 'From Mr Lee' } }).success).toBe(true)
})

test('a subject keeps a full bank of distinct ids and no more', () => {
  const full = Array.from({ length: 2000 }, (_, i) => entry({ id: 'e' + i, title: 'Entry ' + i, body: 'x' + i }))
  expect(subject.safeParse(withBank(full)).success).toBe(true)
  expect(subject.safeParse(withBank([...full, entry({ id: 'extra' })])).success).toBe(false)
  expect(
    subject.safeParse(withBank([entry({ id: 'same' }), entry({ id: 'same', title: 'Another entry' })])).success,
  ).toBe(false)
})

test('a subject saved before the bank existed parses unchanged', () => {
  const old = newSubject('one', 'Diff Eq')
  expect('bank' in old).toBe(false)
  const parsed = subject.parse(old)
  expect('bank' in parsed).toBe(false)
  expect(parsed.bank).toBeUndefined()
})

test('a legacy learner entry saved unverified becomes confirmed on load, changing only its status', () => {
  const mine = entry({
    id: 'mine',
    by: 'learner',
    status: 'unverified',
    updatedAt: 7,
    pinned: true,
    drill: { at: 5, outcome: 'correct', step: 1 },
  })
  const suggested = entry({ id: 'suggested', by: 'teacher', status: 'unverified', updatedAt: 8 })
  const kept = entry({ id: 'kept', by: 'learner', status: 'confirmed', updatedAt: 9 })
  const original = { ...withBank([mine, suggested, kept]), goal: 'Stay intact' }
  const migrated = migrateLearnerBankEntries(original)
  expect(migrated).not.toBe(original)
  expect(migrated.bank![0]).toEqual({ ...mine, status: 'confirmed' })
  expect(migrated.bank![0]!.updatedAt).toBe(7)
  expect(migrated.bank![0]!.pinned).toBe(true)
  expect(migrated.bank![0]!.drill).toEqual(mine.drill)
  // Teacher-authored entries and every other part of the subject are untouched.
  expect(migrated.bank![1]).toBe(suggested)
  expect(migrated.bank![2]).toBe(kept)
  expect({ ...migrated, bank: original.bank }).toEqual(original)
  // Running again is a no-op that returns the same subject object.
  expect(migrateLearnerBankEntries(migrated)).toBe(migrated)
  expect(migrateLearnerBankEntries(withBank([]))).toEqual(withBank([]))
})

// Proposing

test('teacher and import candidates arrive unverified and can be undone', () => {
  const result = proposeBankEntries(withBank(undefined), [importCandidate], at(5))
  expect(result.added).toBe(1)
  expect(result.duplicates).toBe(0)
  expect(result.repeats).toBe(0)
  expect(result.invalid).toBe(0)
  expect(result.overCap).toBe(0)
  const saved = result.data.bank![0]!
  expect(saved).toMatchObject({
    status: 'unverified',
    by: 'teacher',
    createdAt: 5,
    updatedAt: 5,
    title: 'Integrating factor',
  })
  expect(saved.source).toEqual(importCandidate.source)
  expect(result.saved?.kind).toBe('bank')
  expect(result.saved!.undo!(result.data).bank).toBeUndefined()
})

test('a near-duplicate is skipped instead of kept twice', () => {
  const existing = entry({ id: 'e1', title: 'MSE', body: 'MSE = SSE / (n - p)' })
  const result = proposeBankEntries(
    withBank([existing]),
    [
      { ...importCandidate, title: 'mse', body: 'A different body entirely' },
      { ...importCandidate, title: 'Mean squared error', body: 'MSE  =  SSE / (n − p)' },
      importCandidate,
    ],
    at(),
  )
  expect(result.added).toBe(1)
  expect(result.duplicates).toBe(2)
  expect(result.reason).toMatch(/2 were already in your bank/)
  expect(result.data.bank!.map((item) => item.title)).toEqual(['MSE', 'Integrating factor'])
})

test('dedupe keeps formulas that differ only by an operator', () => {
  const result = proposeBankEntries(
    withBank([]),
    [
      { ...importCandidate, title: 'Subtraction', body: 'a = b - c' },
      { ...importCandidate, title: 'Addition', body: 'a = b + c' },
      { ...importCandidate, title: 'Division', body: 'a = b / c' },
      { ...importCandidate, title: 'Multiplication', body: 'a = b * c' },
      { ...importCandidate, title: 'Subtraction again', body: 'a  =  b - c' },
    ],
    at(),
  )
  expect(result.added).toBe(4)
  expect(result.duplicates).toBe(0)
  expect(result.repeats).toBe(1)
  expect(result.reason).toMatch(/1 was already there/)
  expect(result.data.bank!.map((item) => item.title)).toEqual([
    'Subtraction',
    'Addition',
    'Division',
    'Multiplication',
  ])
})

test('a title dedupes on the same word-collapsing key search uses', () => {
  const result = proposeBankEntries(
    withBank([entry({ id: 'e1', title: 'M S E', body: 'y = 1' })]),
    [{ ...importCandidate, title: 'MSE', body: 'z = 2' }],
    at(),
  )
  expect(result.added).toBe(0)
  expect(result.duplicates).toBe(1)
})

test('a card block matches an entry by its body, whatever delimiters or spacing it carries', () => {
  const stored = entry({ id: 'e1', title: 'Earlier wording', body: 'a  =  b + c' })
  expect(
    findBankDuplicate([stored], { title: 'Another name', body: '$$a = b + c$$', titleAuthored: true, kind: 'formula' }),
  ).toBe(stored)
  // The operator is part of the fact, so a different one is a different entry.
  expect(
    findBankDuplicate([stored], { title: 'Another name', body: '$$a = b - c$$', titleAuthored: true, kind: 'formula' }),
  ).toBeUndefined()
})

test('a bare formula meets a captioned entry whichever direction it arrives', () => {
  const captionedBody = '$$a = b + c$$\n\nA caption.\n\n- **$b$ (b)**: a part line.'
  const captioned = entry({ id: 'cap', title: 'Captioned', body: captionedBody })
  const bare = entry({ id: 'bare', title: 'Bare', body: '$$a = b + c$$' })
  // Existing captioned entry, incoming bare formula block.
  expect(
    findBankDuplicate([captioned], {
      title: 'Incoming',
      body: '$$a = b + c$$',
      baseBody: '$$a = b + c$$',
      titleAuthored: false,
      kind: 'formula',
    }),
  ).toBe(captioned)
  // Existing bare entry, incoming captioned formula block.
  expect(
    findBankDuplicate([bare], {
      title: 'Incoming',
      body: captionedBody,
      baseBody: '$$a = b + c$$',
      titleAuthored: false,
      kind: 'formula',
    }),
  ).toBe(bare)
})

test('a teacher proposal dedupes a captioned formula against a bare one either way', () => {
  const captionedBody = '$$MSE = SSE / (n - p)$$\n\nMean squared error.\n\n- **$n - p$ (degrees)**: residual degrees of freedom.'
  const captioned = entry({ id: 'cap', title: 'Mean squared error', body: captionedBody })
  const bare = entry({ id: 'bare', title: 'Mean squared error', body: '$$MSE = SSE / (n - p)$$' })
  const words = { kind: 'formula' as const, title: 'MSE formula', source: { kind: 'teacher' as const, label: 'Lecture' }, by: 'teacher' as const }

  const fromBare = proposeBankEntries(
    withBank([captioned]),
    [{ ...words, body: '$$MSE = SSE / (n - p)$$' }],
    at(),
  )
  expect(fromBare.added).toBe(0)
  expect(fromBare.duplicates).toBe(1)

  const fromCaptioned = proposeBankEntries(
    withBank([bare]),
    [{ ...words, body: captionedBody }],
    at(),
  )
  expect(fromCaptioned.added).toBe(0)
  expect(fromCaptioned.duplicates).toBe(1)
})

test('a default title never makes two blocks the same entry', () => {
  const stored = entry({ id: 'e1', title: 'Oscillator · Formula', body: 'a = b + c' })
  expect(
    findBankDuplicate([stored], { title: 'Oscillator · Formula', body: 'a = b - c', titleAuthored: false, kind: 'formula' }),
  ).toBeUndefined()
})

test('an authored title meets the same name spelled with spaces', () => {
  const stored = entry({ id: 'e1', title: 'MSE', body: 'y = 1' })
  expect(findBankDuplicate([stored], { title: 'M S E', body: 'z = 2', titleAuthored: true, kind: 'formula' })).toBe(stored)
  // An unwritten title is not a name, so it does not match either.
  expect(findBankDuplicate([stored], { title: 'M S E', body: 'z = 2', titleAuthored: false, kind: 'formula' })).toBeUndefined()
})

test('a candidate the schema refuses is skipped, not stored', () => {
  const result = proposeBankEntries(withBank(undefined), [{ ...importCandidate, title: '' }], at())
  expect(result.added).toBe(0)
  expect(result.invalid).toBe(1)
  expect(result.reason).toMatch(/1 did not have everything/)
  expect(result.data.bank).toBeUndefined()
})

test('the bank refuses to grow past 2,000 entries in plain words', () => {
  const alsoFull = Array.from({ length: 1999 }, (_, i) => entry({ id: 'e' + i, title: 'Entry ' + i, body: 'x' + i }))
  const result = proposeBankEntries(
    withBank(alsoFull),
    [
      { ...importCandidate, title: 'First new one', body: 'a = b' },
      { ...importCandidate, title: 'Second new one', body: 'c = d' },
      { ...importCandidate, title: 'Third new one', body: 'e = f' },
    ],
    at(),
  )
  expect(result.added).toBe(1)
  expect(result.overCap).toBe(2)
  expect(result.reason).toMatch(/2,000/)
  expect(result.data.bank).toHaveLength(2000)
})

// The learner's own entries

test('the learner adds a confirmed entry and can undo it', () => {
  const original = withBank([])
  const result = addBankEntry(
    original,
    {
      kind: 'constant',
      title: 'g',
      body: 'g = 9.81 m/s^2',
      source: { kind: 'learner', label: 'Typed it in' },
      by: 'learner',
    },
    at(42),
    true,
  )
  expect(result.data.bank![0]).toMatchObject({ status: 'confirmed', by: 'learner', createdAt: 42 })
  expect(result.saved?.label).toBe('Bank entry added')
  expect(result.saved!.undo!(result.data).bank).toEqual([])
})

test('addBankEntry states whether the new entry is kept or left as a suggestion', () => {
  const candidate: BankCandidate = {
    kind: 'formula',
    title: 'MSE',
    body: 'MSE = SSE / (n - p)',
    source: { kind: 'learner', label: 'Typed it in' },
    by: 'learner',
  }
  expect(addBankEntry(withBank([]), candidate, at(44), false).data.bank![0]?.status).toBe('unverified')
  expect(addBankEntry(withBank([]), candidate, at(45), true).data.bank![0]?.status).toBe('confirmed')
})

test('a learner entry added through the real path is immediately usable by checkers, hints and lookups', () => {
  const result = addBankEntry(
    withBank([]),
    {
      kind: 'formula',
      title: 'MSE',
      body: 'MSE = SSE / (n - p)',
      source: { kind: 'learner', label: 'Typed it in' },
      by: 'learner',
    },
    at(43),
    true,
  )
  expect(usableBankEntries(result.data.bank!).map((item) => item.title)).toEqual(['MSE'])
  expect(searchBank(result.data.bank!, 'mse', { subject: outsideSitting }).map((hit) => hit.id)).toEqual([result.data.bank![0]!.id])
})

test('an entry the learner confirms is confirmed, and undo takes it back', () => {
  const start = withBank([entry({ id: 'e1', status: 'unverified', updatedAt: 1 })])
  const result = confirmBankEntry(start, 'e1', at(30))
  expect(result.data.bank![0]).toMatchObject({ status: 'confirmed', updatedAt: 30 })
  expect(result.data.bank![0]!.createdAt).toBe(1)
  expect(result.saved?.label).toBe('Bank entry kept')
  expect(result.saved!.undo!(result.data).bank![0]).toMatchObject({ status: 'unverified', updatedAt: 1 })

  expect(confirmBankEntry(start, 'missing', at(30)).reason).toBeTruthy()
  expect(confirmBankEntry(result.data, 'e1', at(31)).reason).toMatch(/already kept/)
})

test('an edit can be undone, and an optional line can be cleared', () => {
  const original = entry({ id: 'e1', mistake: 'I dropped a sign', updatedAt: 5 })
  const start = withBank([original])
  const result = editBankEntry(start, 'e1', { title: 'MSE (mean squared error)', mistake: null }, at(60))
  expect(result.data.bank![0]).toMatchObject({ title: 'MSE (mean squared error)', updatedAt: 60 })
  expect(result.data.bank![0]).not.toHaveProperty('mistake')
  expect(result.saved?.label).toBe('Bank entry edited')
  expect(result.saved!.undo!(result.data).bank![0]).toEqual(original)
})

test('an edit that would leave the entry incomplete is refused', () => {
  const start = withBank([entry({ id: 'e1' })])
  const result = editBankEntry(start, 'e1', { body: '' }, at(60))
  expect(result.data).toBe(start)
  expect(result.reason).toBeTruthy()
})

test('editing a confirmed entry keeps it confirmed, while a suggestion stays a suggestion', () => {
  const confirmed = entry({ id: 'e1', status: 'confirmed', updatedAt: 5 })
  const result = editBankEntry(withBank([confirmed]), 'e1', { body: 'MSE = SSE / (n - p + 1)' }, at(60))
  expect(result.data.bank![0]!.status).toBe('confirmed')
  expect(usableBankEntries(result.data.bank!)).toHaveLength(1)

  // A changed symbol list or applicability stays kept too.
  expect(editBankEntry(withBank([confirmed]), 'e1', { appliesWhen: 'Only with an intercept' }, at(61)).data.bank![0]!.status).toBe(
    'confirmed',
  )
  expect(
    editBankEntry(withBank([confirmed]), 'e1', { symbols: [{ symbol: 'n', meaning: 'sample size' }] }, at(62)).data.bank![0]!
      .status,
  ).toBe('confirmed')
  expect(editBankEntry(withBank([confirmed]), 'e1', { mistake: 'I dropped a sign' }, at(63)).data.bank![0]!.status).toBe(
    'confirmed',
  )
  expect(editBankEntry(withBank([confirmed]), 'e1', { topic: 'Simple regression' }, at(64)).data.bank![0]!.status).toBe(
    'confirmed',
  )

  // Editing a teacher suggestion is not keeping it: it stays unverified after the edit.
  const suggested = entry({ id: 'e2', by: 'teacher', status: 'unverified', updatedAt: 5 })
  const editedSuggestion = editBankEntry(withBank([suggested]), 'e2', { body: 'MSE = SSE / n' }, at(65))
  expect(editedSuggestion.data.bank![0]!.status).toBe('unverified')
  expect(usableBankEntries(editedSuggestion.data.bank!)).toEqual([])
})

test('two edits in one clock tick leave the older undo refused', () => {
  const start = withBank([entry({ id: 'e1', body: 'MSE = SSE / (n - p)', updatedAt: 1 })])
  const first = editBankEntry(start, 'e1', { body: 'MSE = SSE / n' }, at(60))
  const second = editBankEntry(first.data, 'e1', { body: 'MSE = SSE / (n - 1)' }, at(60))
  expect(second.data.bank![0]!.body).toBe('MSE = SSE / (n - 1)')
  // The same updatedAt is not enough: the live entry is the second edit, so the first
  // chip must not quietly revert it.
  expect(first.saved!.refusal?.(second.data)).toBeTruthy()
  expect(first.saved!.undo!(second.data).bank![0]!.body).toBe('MSE = SSE / (n - 1)')
  const change: SavedChange = first.saved!
  expect(change.kind).toBe('bank')
})

test('a removed entry comes back in its place on undo', () => {
  const start = withBank([
    entry({ id: 'a', title: 'First' }),
    entry({ id: 'b', title: 'Second' }),
    entry({ id: 'c', title: 'Third' }),
  ])
  const result = removeBankEntry(start, 'b')
  expect(result.data.bank!.map((item) => item.id)).toEqual(['a', 'c'])
  expect(result.saved?.label).toBe('Bank entry removed')
  expect(result.saved!.undo!(result.data).bank!.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  expect(removeBankEntry(start, 'missing').data).toBe(start)
})

test('removing the last entry leaves the bank unset', () => {
  const start = withBank([entry({ id: 'only' })])
  const result = removeBankEntry(start, 'only')
  expect(result.data.bank).toBeUndefined()
  expect(result.saved!.undo!(result.data).bank!.map((item) => item.id)).toEqual(['only'])
})

test('undoing a removal into a full bank is refused in plain words', () => {
  const full = Array.from({ length: maxBankEntries }, (_, i) =>
    entry({ id: 'e' + i, title: 'Entry ' + i, body: 'x = ' + i }),
  )
  const removed = removeBankEntry(withBank(full), 'e200')
  expect(removed.data.bank).toHaveLength(maxBankEntries - 1)
  const refilled = addBankEntry(
    removed.data,
    {
      kind: 'formula',
      title: 'An extra one',
      body: 'a = b + c',
      source: { kind: 'learner', label: 'Typed it in' },
      by: 'learner',
    },
    at(),
    true,
  )
  expect(refilled.data.bank).toHaveLength(maxBankEntries)
  const change = removed.saved!
  expect(change.refusal?.(refilled.data)).toBeTruthy()
  const undone = change.undo!(refilled.data)
  expect(undone.bank).toHaveLength(maxBankEntries)
  expect(undone.bank!.some((item) => item.id === 'e200')).toBe(false)
})

test('the bank never writes evidence and never moves the path', () => {
  const start = newSubject('s', 'ISYE 3770')
  const added = addBankEntry(
    start,
    { ...importCandidate, by: 'learner', source: { kind: 'learner', label: 'Typed it in' } },
    at(10),
    true,
  )
  const confirmed = confirmBankEntry(added.data, added.data.bank![0]!.id, at(20))
  expect(confirmed.data.evidence).toBeUndefined()
  expect(confirmed.data.journey).toBeUndefined()
})

test('only confirmed entries are usable by a checker, hint or key', () => {
  const confirmed = entry({ id: 'yes', status: 'confirmed' })
  const draft = entry({ id: 'no' })
  expect(usableBankEntries([draft, confirmed]).map((item) => item.id)).toEqual(['yes'])
})

// Search

const confirmedMse = entry({
  id: 'mse',
  title: 'MSE (mean squared error)',
  body: 'MSE = SSE / (n - p)',
  symbols: [{ symbol: 'SSE', meaning: 'sum of squared errors' }],
  topic: 'Simple regression',
  status: 'confirmed',
})
const draftFactor = entry({
  id: 'factor',
  title: 'Integrating factor',
  body: '\\mu(x) = e^{\\int P(x)\\,dx}',
  symbols: [{ symbol: 'μ(x)', meaning: 'integrating factor' }],
  appliesWhen: 'First-order linear equations',
  status: 'unverified',
})
const confirmedNormal = entry({
  id: 'normal',
  title: 'Normal distribution',
  body: 'f(x) = e^{-(x - mu)^2 / (2 sigma^2)}',
  status: 'confirmed',
})
const confirmedNote = entry({
  id: 'note',
  title: 'Reading note',
  body: 'The normal distribution appears in chapter 3.',
  status: 'confirmed',
})

const shelf = [confirmedMse, draftFactor, confirmedNormal, confirmedNote]

test('search finds an entry by a short name and by the way it is written', () => {
  expect(searchBank(shelf, 'mse', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['mse'])
  expect(searchBank(shelf, 'MS_E', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['mse'])
  expect(searchBank(shelf, 'M S E', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['mse'])
  expect(searchBank(shelf, 'integrating factor', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['factor'])
  expect(searchBank(shelf, 'μ(x)', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['factor'])
  expect(searchBank(shelf, '\\mu(x)', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['factor'])
})

test('search ranks a title match before a body match and confirmed before unverified', () => {
  expect(searchBank(shelf, 'normal distribution', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['normal', 'note'])

  const draft = entry({ id: 'draft', title: 'Taylor series', body: 'sum x^n / n!' })
  const confirmed = entry({ id: 'kept', title: 'Taylor series', body: 'sum x^n / n!', status: 'confirmed' })
  expect(searchBank([draft, confirmed], 'taylor series', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['kept', 'draft'])
})

test('search can be narrowed to unverified entries and keeps stored order for an empty query', () => {
  expect(searchBank(shelf, '', { unverifiedOnly: true, subject: outsideSitting }).map((hit) => hit.id)).toEqual(['factor'])
  expect(searchBank(shelf, '', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['mse', 'factor', 'normal', 'note'])
  expect(searchBank(shelf, 'normal distribution', { limit: 1, subject: outsideSitting }).map((hit) => hit.id)).toEqual(['normal'])
  expect(searchBank(shelf, 'nothing matches this', { subject: outsideSitting })).toEqual([])
})

test('search indexes the full body, not only its opening', () => {
  const filler = 'ordinary notes that fill the opening of this entry. '.repeat(12)
  const deep = entry({
    id: 'deep',
    title: 'Confidence interval',
    body: filler + 'deepneedle appears only near the very end.',
    status: 'confirmed',
  })
  const titleHit = entry({
    id: 'title',
    title: 'deepneedle reference',
    body: 'A short body about something else.',
    status: 'confirmed',
  })
  expect(searchBank([deep], 'deepneedle', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['deep'])
  expect(searchBank([deep, titleHit], 'deepneedle', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['title', 'deep'])
})

test('search tolerates accents and LaTeX accents like \\bar{x} and x̄', () => {
  const bar = entry({
    id: 'bar',
    title: 'Sample mean',
    body: '$\\bar{x} = \\frac{1}{n}\\sum x_i$',
    status: 'confirmed',
  })
  const combining = entry({
    id: 'combining',
    title: 'Estimate',
    body: 'The estimate x̄ is close to μ.',
    status: 'confirmed',
  })
  expect(searchBank([bar], 'x̄', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['bar'])
  expect(searchBank([combining], '\\bar x', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['combining'])
  expect(searchBank([bar], 'SAMPLE', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['bar'])
})

test('search treats a non-breaking space like an ordinary space in stored text and queries', () => {
  const stored = entry({
    id: 'nbsp-title',
    title: 'Critical\u00a0value',
    body: 'The cutoff for the\u00a0test.',
    status: 'confirmed',
  })
  expect(searchBank([stored], 'critical value', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['nbsp-title'])
  expect(searchBank([stored], 'critical\u00a0value', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['nbsp-title'])
  expect(searchBank([stored], 'for the test', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['nbsp-title'])
  const normal = entry({
    id: 'normal-space',
    title: 'Critical value',
    body: 'The cutoff for the test.',
    status: 'confirmed',
  })
  expect(searchBank([normal], 'critical\u00a0value', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['normal-space'])
  expect(searchBank([normal], 'for the\u00a0test', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['normal-space'])
})

test('search finds the learner’s note about a mistake, below a formula match', () => {
  const bodyHit = entry({ id: 'body', title: 'Slope', body: 'the gradient of a line', status: 'confirmed' })
  const mistakeHit = entry({
    id: 'mistake',
    title: 'Intercepts',
    body: 'y = m x + b',
    mistake: 'I confused the gradient with the intercept',
    status: 'confirmed',
  })
  expect(searchBank([mistakeHit], 'gradient', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['mistake'])
  // Stored mistake first, but a body match weighs more than a note about a mistake.
  expect(searchBank([mistakeHit, bodyHit], 'gradient', { subject: outsideSitting }).map((hit) => hit.id)).toEqual(['body', 'mistake'])
})

// Warnings

test('a malformed formula warns without blocking the save', () => {
  const broken = entry({ id: 'broken', title: 'Broken', body: 'MSE = SSE / (n - p' })
  const warnings = bankEntryWarnings(broken)
  expect(warnings).toHaveLength(1)
  expect(warnings[0]!.kind).toBe('syntax')
  expect(warnings[0]!.message).toMatch(/parse/)

  const kept = addBankEntry(
    withBank(undefined),
    {
      kind: 'formula',
      title: 'Broken',
      body: broken.body,
      source: { kind: 'learner', label: 'Typed it in' },
      by: 'learner',
    },
    at(),
    true,
  )
  expect(kept.data.bank).toHaveLength(1)
})

test('only an unconfirmed entry carries verification warnings, cached on the entry', () => {
  const broken = entry({ id: 'broken', status: 'unverified', body: 'MSE = SSE / (n - p' })
  const kept = entry({ id: 'kept', status: 'confirmed', body: 'MSE = SSE / (n - p' })
  expect(verificationWarnings(broken)).toHaveLength(1)
  expect(verificationWarnings(broken)).toBe(verificationWarnings(broken))
  expect(verificationWarnings(kept)).toEqual([])
  expect(verificationWarnings(entry({ id: 'fine', status: 'unverified', body: 'MSE = SSE / (n - p)' }))).toEqual([])
})

test('a formula, constant or LaTeX equation that parses does not warn', () => {
  expect(bankEntryWarnings(entry({ body: 'MSE = SSE / (n - p)' }))).toEqual([])
  expect(bankEntryWarnings(entry({ body: 'g = 9.81 m/s^2' }))).toEqual([])
  expect(bankEntryWarnings(entry({ body: '\\mu(x) = e^{\\int P(x)\\,dx}' }))).toEqual([])
  expect(bankEntryWarnings(entry({ kind: 'constant', body: '6.02 × 10^23' }))).toEqual([])
  // Prose belongs to definitions and rules, so it is never treated as a formula.
  expect(
    bankEntryWarnings(entry({ kind: 'definition', body: 'The mean squared error averages squared residuals.' })),
  ).toEqual([])
})

test('a captioned formula with part lines still parses the formula itself without warning', () => {
  const captioned = entry({
    kind: 'formula',
    body: '$$MSE = SSE / (n - p)$$\n\nMean squared error.\n\n- **$n - p$ (degrees of freedom)**: the denominator.',
  })
  expect(bankEntryWarnings(captioned)).toEqual([])
})

test('an equation with an empty side warns', () => {
  for (const body of ['= x + 1', 'a = = b', 'a =', 'a = b =']) {
    const warnings = bankEntryWarnings(entry({ body }))
    expect(warnings, body).toHaveLength(1)
    expect(warnings[0]!.kind).toBe('syntax')
  }
})

test('a body past the symbolic engine’s input limit does not claim it fails to parse', () => {
  // Longer than parseMath reads, so a parse warning would be a false accusation.
  const long = 'x = ' + 'a + '.repeat(100) + 'b'
  expect(long.length).toBeGreaterThan(400)
  expect(bankEntryWarnings(entry({ kind: 'formula', body: long }))).toEqual([])
  // An empty side is a structural fault, not a parse limit, so it still warns.
  expect(bankEntryWarnings(entry({ kind: 'formula', body: long + ' =' }))).toHaveLength(1)
})

test('a bank answer’s id and snapshot are optional thread data', () => {
  const plain = newSubject('s1', 'Stats')
  // Data written before local answers existed still parses.
  expect(subject.parse(JSON.parse(JSON.stringify(plain))).threads[0]!.entries[0]!.bankAnswer).toBeUndefined()
  const answered = changeMain(plain, {
    entries: [
      {
        ...plain.threads[0]!.entries[0]!,
        question: 'what is MSE',
        text: 'MSE = SSE / (n - p)',
        bankId: 'b1',
        bankAnswer: {
          title: 'MSE',
          body: 'MSE = SSE / (n - p)',
          source: { kind: 'learner', label: 'My notes' },
        },
      },
    ],
  })
  const parsed = subject.parse(JSON.parse(JSON.stringify(answered)))
  expect(parsed.threads[0]!.entries[0]!.bankId).toBe('b1')
  expect(parsed.threads[0]!.entries[0]!.bankAnswer?.title).toBe('MSE')
})

test('pinning and unpinning move an entry in and out of the working set with Undo', () => {
  const start = withBank([entry({ id: 'work', status: 'confirmed' }), entry({ id: 'other', status: 'confirmed' })])
  const pinned = pinBankEntry(start, 'work')
  expect(pinned.data.bank!.find((item) => item.id === 'work')?.pinned).toBe(true)
  expect(pinned.saved?.undo).toBeTruthy()
  // Undoing the pin clears the flag again.
  expect(pinned.saved!.undo!(pinned.data).bank!.find((item) => item.id === 'work')?.pinned).toBeUndefined()
  const unpinned = pinBankEntry(pinned.data, 'work', false)
  expect(unpinned.data.bank!.find((item) => item.id === 'work')?.pinned).toBeUndefined()
  expect(unpinned.saved?.undo).toBeTruthy()
  const undone = unpinned.saved!.undo!(unpinned.data)
  expect(undone.bank!.find((item) => item.id === 'work')?.pinned).toBe(true)
  // A missing entry is refused in words and changes nothing.
  expect(pinBankEntry(start, 'gone', false).reason).toMatch(/no longer in the bank/i)
  // Only a kept entry belongs in the working set: a suggestion is refused before it can
  // look like the learner's own fact.
  const unverified = withBank([entry({ id: 'suggestion', status: 'unverified' })])
  const suggestion = pinBankEntry(unverified, 'suggestion')
  expect(suggestion.reason).toBe('Keep that entry before pinning it.')
  expect(suggestion.data).toBe(unverified)
})
