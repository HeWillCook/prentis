import { expect, test } from 'vitest'
import {
  buildSheet,
  onSheet,
  saveSheet,
  sheetBudget,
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
  expect(picked.entries.map((item) => item.id)).toEqual(['a'])
  expect(picked.dropped).toEqual([])
})

test('the fill estimate follows the class rule and says when the sheet is over', () => {
  const oneLine = entry({ id: 'a', title: 'T', body: 'x'.repeat(sheetBudget.charactersPerLine) })
  const one = buildSheet(withBank([oneLine]))
  expect(one.fill).toMatchObject({ lines: 2, budgetLines: sheetBudget.linesPerSide, sides: 1, ratio: 2 / sheetBudget.linesPerSide })
  expect(one.over).toBe(false)
  expect(one.fill.words).toBe('A few lines of one side')

  const seventeen = Array.from({ length: 17 }, (_, index) =>
    entry({ id: 'e' + index, title: 'T', body: 'x'.repeat(sheetBudget.charactersPerLine) }),
  )
  expect(buildSheet(withBank(seventeen)).fill.words).toBe('About 80% of one side')

  const overfull = buildSheet(withBank([entry({ id: 'long', title: 'T', body: 'x'.repeat(sheetBudget.charactersPerLine * 50) })]))
  expect(overfull.over).toBe(true)
  expect(overfull.fill.words).toBe('Over one side by about 9 lines: drop something')

  const twoSides = buildSheet(withBank([entry({ id: 'long', title: 'T', body: 'x'.repeat(sheetBudget.charactersPerLine * 50) })], {
    contract: { exam: { sheet: 'Two sides, handwritten' } },
  }))
  expect(twoSides.over).toBe(false)
  expect(twoSides.fill.budgetLines).toBe(sheetBudget.linesPerSide * 2)
  expect(twoSides.fill.sides).toBe(2)
})

test('the class’s rule is read loosely and its words are kept verbatim', () => {
  expect(sheetRule(newSubject('s', 'Diff Eq'))).toEqual({ sides: 1, handwritten: false })
  expect(sheetRule(withBank([], { contract: { exam: { sheet: 'One side, handwritten' } } }))).toEqual({
    sides: 1,
    handwritten: true,
    text: 'One side, handwritten',
  })
  for (const text of ['Two sides', 'both sides', 'double-sided', '2 sides']) {
    expect(sheetRule(withBank([], { contract: { exam: { sheet: text } } })).sides).toBe(2)
  }
  expect(sheetRule(withBank([], { contract: { exam: { sheet: 'Hand-written, one side' } } })).handwritten).toBe(true)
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

test('an empty pick clears the sheet, and onSheet answers from the saved picks', () => {
  const saved = saveSheet(newSubject('s', 'Diff Eq'), ['a', 'b'], at()).data
  expect(onSheet(saved, 'a')).toBe(true)
  expect(onSheet(saved, 'c')).toBe(false)
  expect(onSheet(newSubject('s', 'Diff Eq'), 'a')).toBe(false)
  const cleared = saveSheet(saved, [], at(2))
  expect(cleared.data.sheet).toBeUndefined()
  expect(cleared.saved).toMatchObject({ kind: 'sheet', label: 'Sheet cleared' })
})
