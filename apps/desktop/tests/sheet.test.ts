import { expect, test } from 'vitest'
import {
  buildSheet,
  onSheet,
  plainText,
  saveSheet,
  sheetBudget,
  sheetGuide,
  sheetRule,
  newSubject,
  type Clock,
} from '../src/app'
import { subject, type BankEntry, type Subject } from '../src/contracts'

let sequence = 0
const at = (now = 1000): Clock => ({ now, day: '2026-12-14', id: () => `sheet-${++sequence}` })

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return {
    id: 'e1',
    kind: 'formula',
    title: 'Integrating factor',
    body: '\\mu(x) = e^{\\int P(x)\\,dx}',
    topic: 'First-order ODEs',
    source: { kind: 'learner', label: 'Typed it in' },
    status: 'confirmed',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function withBank(bank: BankEntry[], over: Partial<Subject> = {}): Subject {
  return { ...newSubject('s', 'Differential equations'), bank, ...over }
}

function ruled(text: string): Subject {
  return withBank([], { contract: { exam: { sheet: text } } })
}

test('only confirmed entries reach a sheet, whether picked or the whole subject', () => {
  const entries = [
    entry({ id: 'a' }),
    entry({ id: 'b', status: 'unverified', title: 'Maybe this' }),
    entry({ id: 'c', kind: 'rule', title: 'Always state the interval' }),
  ]
  expect(buildSheet(withBank(entries)).entries.map((item) => item.id)).toEqual(['a', 'c'])
  const picked = buildSheet(withBank(entries), { picked: ['b', 'a', 'gone'] })
  expect(picked.entries.map((item) => item.id)).toEqual(['a'])
  // A pick that was removed or never confirmed drops off with its id, so the panel can say so.
  expect(picked.dropped).toEqual(['b', 'gone'])
})

test('groups by topic then kind and keeps the learner’s picked order', () => {
  const entries = [
    entry({ id: 'a', title: 'A formula', topic: 'First-order ODEs', createdAt: 1 }),
    entry({ id: 'b', title: 'A rule', kind: 'rule', topic: 'First-order ODEs', createdAt: 2 }),
    entry({ id: 'c', title: 'B constant', kind: 'constant', topic: 'Second-order ODEs', createdAt: 3 }),
  ]
  const whole = buildSheet(withBank(entries))
  expect(whole.groups.map((group) => group.topic)).toEqual(['First-order ODEs', 'Second-order ODEs'])
  expect(whole.groups[0]!.kinds.map((kind) => kind.kind)).toEqual(['formula', 'rule'])
  expect(whole.entries.map((item) => item.id)).toEqual(['a', 'b', 'c'])

  // Picking the rule first puts its kind and its within-kind order first.
  const picked = buildSheet(withBank(entries), { picked: ['b', 'a', 'c'] })
  expect(picked.entries.map((item) => item.id)).toEqual(['b', 'a', 'c'])
  expect(picked.groups[0]!.kinds.map((kind) => kind.kind)).toEqual(['rule', 'formula'])
})

test('a topic narrows the sheet loosely, and picks outside it are not called dropped', () => {
  const entries = [
    entry({ id: 'a', topic: 'Phase portraits' }),
    entry({ id: 'b', topic: 'Repeated roots' }),
    entry({ id: 'c', topic: 'Phase portraits', kind: 'rule' }),
  ]
  const phase = buildSheet(withBank(entries), { topic: 'phase' })
  expect(phase.entries.map((item) => item.id)).toEqual(['a', 'c'])
  const picked = buildSheet(withBank(entries), { topic: 'phase', picked: ['b', 'a'] })
  expect(phase.entries.length).toBe(2)
  // The topic is a view: the pick outside it is still the learner's, and is not reported gone.
  expect(picked.entries.map((item) => item.id)).toEqual(['a'])
  expect(picked.dropped).toEqual([])
})

// A tiny entry costs exactly two lines: one for its title, one for "x". Four of them plus
// the topic and kind headings and their gaps land inside a known band.
function tiny(count: number): BankEntry[] {
  return Array.from({ length: count }, (_, index) =>
    entry({ id: 't' + index, title: 'T', body: 'x', topic: 'One', kind: 'rule' }),
  )
}

test('the fill estimate counts headings, gaps and the band it lands in', () => {
  const quarter = buildSheet(withBank(tiny(4)))
  expect(quarter.fill.lines).toBe(11.5)
  expect(quarter.fill.budgetLines).toBe(sheetBudget.linesPerSide)
  expect(quarter.fill.ratio).toBe(11.5 / sheetBudget.linesPerSide)
  expect(quarter.fill.words).toBe(`Roughly a quarter of one side. ${sheetGuide}`)
  expect(quarter.over).toBe(false)

  expect(buildSheet(withBank(tiny(8))).fill.words).toBe(`Roughly half of one side. ${sheetGuide}`)
  expect(buildSheet(withBank(tiny(14))).fill.words).toBe(`Roughly three quarters of one side. ${sheetGuide}`)
  expect(buildSheet(withBank(tiny(15))).fill.words).toBe(`About full. ${sheetGuide}`)

  const over = buildSheet(withBank(tiny(17)))
  expect(over.fill.lines).toBe(44)
  expect(over.fill.overBy).toBe(2)
  expect(over.over).toBe(true)
  expect(over.fill.words).toBe(`Over by roughly 2 lines. ${sheetGuide}`)

  // A class rule of two sides doubles the budget, so the same sheet reads smaller, not over.
  const twoSides = buildSheet(withBank(tiny(8), { contract: { exam: { sheet: 'Two sides, handwritten' } } }))
  expect(twoSides.fill.budgetLines).toBe(sheetBudget.linesPerSide * 2)
  expect(twoSides.fill.sides).toBe(2)
  expect(twoSides.fill.words).toBe(`Roughly a quarter of two sides. ${sheetGuide}`)
})

test('an empty sheet says nothing is on it yet', () => {
  const empty = buildSheet(withBank([]))
  expect(empty.fill).toMatchObject({ lines: 0, ratio: 0, band: 'empty' })
  expect(empty.fill.words).toBe('Nothing on the sheet yet')
})

test('LaTeX is stripped to readable text before a line is counted or a label is spoken', () => {
  // Commands stand for glyphs, not for the letters of the command itself.
  expect(plainText('\\mu')).toBe('mu')
  expect(plainText('e^{\\int P\\,dx}')).toBe('e int P dx')
  expect(plainText('\\left(\\frac{1}{2}\\right)').length).toBeLessThan('\\left(\\frac{1}{2}\\right)'.length / 2)

  const plain = entry({ id: 'p', title: 'Work', body: 'x'.repeat(90) })
  const latex = entry({ id: 'l', title: 'Work', body: 'x'.repeat(30) + '\\left(\\frac{1}{2}\\right)'.repeat(4) })
  expect(buildSheet(withBank([latex])).fill.lines).toBeLessThan(buildSheet(withBank([plain])).fill.lines)
})

test('a table row and an “applies when” line take room on the sheet', () => {
  const table = entry({ id: 't', kind: 'table', title: 'T', body: '| a | b |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |' })
  // Three counted rows at two lines each, on top of whatever the table's text costs.
  const sameText = { ...table, kind: 'formula' as const }
  expect(buildSheet(withBank([table])).fill.lines - buildSheet(withBank([sameText])).fill.lines).toBe(6)

  const when = 'y'.repeat(44)
  const rule = entry({ id: 'r', kind: 'rule', title: 'T', body: 'x', appliesWhen: when })
  const formula = { ...rule, kind: 'formula' as const }
  expect(buildSheet(withBank([rule])).fill.lines - buildSheet(withBank([formula])).fill.lines).toBe(1)
})

test('the class’s rule is read loosely and its words are kept verbatim', () => {
  expect(sheetRule(newSubject('s', 'Diff Eq'))).toEqual({ sides: 1, handwritten: false, allowed: true })
  expect(sheetRule(ruled('One side, handwritten'))).toEqual({
    sides: 1,
    handwritten: true,
    allowed: true,
    text: 'One side, handwritten',
  })
  for (const text of ['Two sides', 'both sides', 'double-sided', '2 sides', 'Two pages', '2 pages', 'Two handwritten sides']) {
    expect(sheetRule(ruled(text)).sides).toBe(2)
  }
  expect(sheetRule(ruled('One page, handwritten')).sides).toBe(1)
  expect(sheetRule(ruled('One handwritten side')).sides).toBe(1)
  expect(sheetRule(ruled('Hand-written, one side')).handwritten).toBe(true)
})

test('a class that bans sheets is read as a ban, in the learner’s words', () => {
  for (const text of ['No sheet', 'No sheets allowed', 'None allowed', 'Sheets are not permitted', 'Closed book', 'No notes']) {
    const rule = sheetRule(ruled(text))
    expect(rule.allowed, text).toBe(false)
    expect(rule.text, text).toBe(text)
  }
  expect(sheetRule(ruled('One side, handwritten')).allowed).toBe(true)
})

test('a card is its own small budget, and an unreadable rule is unknown rather than guessed', () => {
  expect(sheetRule(ruled('3x5 index card'))).toMatchObject({ card: '3x5', sides: 1, allowed: true })
  expect(sheetRule(ruled('One 4x6 card'))).toMatchObject({ card: '4x6' })
  expect(sheetRule(ruled('An index card, handwritten'))).toMatchObject({ card: '3x5', handwritten: true })
  expect(buildSheet(withBank([], { contract: { exam: { sheet: '3x5 card' } } })).fill.budgetLines).toBe(
    sheetBudget.cardLines['3x5'],
  )
  expect(buildSheet(withBank([], { contract: { exam: { sheet: '4x6 card' } } })).fill.budgetLines).toBe(
    sheetBudget.cardLines['4x6'],
  )

  const unknown = sheetRule(ruled('A4 paper, no calculator'))
  expect(unknown.sides).toBe('unknown')
  expect(unknown.allowed).toBe(true)
  // An unread rule is metered as one side, which is the stricter reading.
  expect(buildSheet(withBank([], { contract: { exam: { sheet: 'A4 paper, no calculator' } } })).fill.budgetLines).toBe(
    sheetBudget.linesPerSide,
  )
})

test('the subject keeps a picked sheet in order, refuses duplicates and caps it at 120', () => {
  const saved = saveSheet(newSubject('s', 'Diff Eq'), ['b', 'a', 'b'], at(500))
  expect(saved.data.sheet).toEqual({ entryIds: ['b', 'a'], updatedAt: 500 })
  expect(subject.safeParse(saved.data).success).toBe(true)
  expect(
    subject.safeParse({ ...saved.data, sheet: { entryIds: ['a', 'a'], updatedAt: 1 } }).success,
  ).toBe(false)
  expect(
    subject.safeParse({
      ...saved.data,
      sheet: { entryIds: Array.from({ length: 121 }, (_, i) => 'e' + i), updatedAt: 1 },
    }).success,
  ).toBe(false)

  const tooMany = saveSheet(newSubject('s', 'Diff Eq'), Array.from({ length: 121 }, (_, i) => 'e' + i), at())
  expect(tooMany.saved).toBeUndefined()
  expect(tooMany.reason).toBe('A sheet holds up to 120 entries.')
})

test('saving a sheet is one saved change with its own Undo, and a later save refuses', () => {
  const start = newSubject('s', 'Diff Eq')
  const first = saveSheet(start, ['a', 'b'], at(100))
  expect(first.saved).toMatchObject({ kind: 'sheet', label: 'Sheet saved' })
  expect(first.saved!.undo!(first.data).sheet).toBeUndefined()

  // Saving the same picks writes nothing, so it cannot move the Undo's target.
  expect(saveSheet(first.data, ['a', 'b'], at(200)).saved).toBeUndefined()

  const second = saveSheet(first.data, ['a', 'b', 'c'], at(300))
  expect(second.saved).toMatchObject({ kind: 'sheet', label: 'Sheet changed' })
  expect(second.saved!.refusal!(second.data)).toBeUndefined()
  expect(second.saved!.undo!(second.data).sheet).toEqual({ entryIds: ['a', 'b'], updatedAt: 100 })

  // The first change is stale once the second lands: it must say so, not revert the newer one.
  const later = saveSheet(first.data, ['c'], at(400)).data
  expect(first.saved!.refusal!(later)).toBe('Your sheet changed since, so this can no longer be undone.')
  expect(first.saved!.undo!(later)).toBe(later)
})

test('saving an empty pick stores an explicit empty sheet, and onSheet reads only saved picks', () => {
  const saved = saveSheet(newSubject('s', 'Diff Eq'), ['a', 'b'], at()).data
  expect(onSheet(saved, 'a')).toBe(true)
  expect(onSheet(saved, 'c')).toBe(false)
  expect(onSheet(newSubject('s', 'Diff Eq'), 'a')).toBe(false)
  const cleared = saveSheet(saved, [], at(2))
  expect(cleared.data.sheet).toEqual({ entryIds: [], updatedAt: 2 })
  expect(cleared.saved).toMatchObject({ kind: 'sheet', label: 'Sheet cleared' })
  expect(onSheet(cleared.data, 'a')).toBe(false)
  // Saving the explicit empty sheet again is a no-op, so it stays empty instead of reverting.
  expect(saveSheet(cleared.data, [], at(3)).saved).toBeUndefined()
  expect(cleared.data.sheet?.entryIds).toEqual([])
  // Undo restores the sheet that was there before the clear.
  expect(cleared.saved!.undo!(cleared.data).sheet).toEqual({ entryIds: ['a', 'b'], updatedAt: 1000 })

  // A subject that never saved a sheet can still save an explicit empty one; undo makes it absent again.
  const firstEmpty = saveSheet(newSubject('s', 'Diff Eq'), [], at())
  expect(firstEmpty.data.sheet).toEqual({ entryIds: [], updatedAt: 1000 })
  expect(firstEmpty.saved).toMatchObject({ kind: 'sheet', label: 'Sheet cleared' })
  expect(firstEmpty.saved!.undo!(firstEmpty.data).sheet).toBeUndefined()
  expect(subject.safeParse(firstEmpty.data).success).toBe(true)
  expect(subject.safeParse(JSON.parse(JSON.stringify(firstEmpty.data))).success).toBe(true)
})

test('old subjects without a sheet parse, and an unsaved preview never exempts a lookup or writes', () => {
  const old = newSubject('s', 'Diff Eq')
  expect(subject.safeParse(JSON.parse(JSON.stringify(old))).success).toBe(true)
  expect(old.sheet).toBeUndefined()
  expect(saveSheet(old, ['a'], at()).data.sheet).toEqual({ entryIds: ['a'], updatedAt: 1000 })
  // A built preview does not become the stored sheet: only saving writes it.
  const previewed = buildSheet(withBank([entry({ id: 'a' })]))
  expect(previewed.entries.map((item) => item.id)).toEqual(['a'])
  expect(onSheet(withBank([entry({ id: 'a' })]), 'a')).toBe(false)
})
