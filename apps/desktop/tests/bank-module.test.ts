import { expect, test } from 'vitest'
import {
  addModule,
  createReferenceModule,
  migrateBankModules,
  newSubject,
} from '../src/app'
import { bankEntry, subject, type BankEntry, type Subject, type WorkspaceModule } from '../src/contracts'

function entry(over: Partial<BankEntry> = {}): BankEntry {
  return bankEntry.parse({
    id: 'e1',
    kind: 'formula',
    title: 'Spring-mass equation',
    body: "$$m y'' + c y' + k y = 0$$",
    source: { kind: 'beat', label: 'Damped oscillators', moduleId: 'beat-1' },
    status: 'unverified',
    by: 'learner',
    createdAt: 1,
    updatedAt: 1,
    ...over,
  })
}

const tableBody = [
  '| Interval | Target | Formula | As n → ∞ |',
  '| --- | --- | --- | --- |',
  '| Confidence (CI) | Population mean $\\mu$ | $\\bar x \\pm t_{\\alpha/2}\\frac{s}{\\sqrt n}$ | Width $\\to 0$ |',
].join('\n')

// The old Add to bank created a local reference module with id pin-<time> and copied the
// block's one section into it. This is the shape a real student's desk already has.
function legacyPin(id: string, title: string, body: string, extra: Partial<WorkspaceModule> = {}): WorkspaceModule {
  return {
    id,
    kind: 'reference',
    open: true,
    title,
    createdAt: 10,
    origin: 'local',
    refs: [],
    sections: [{ id: 's1', heading: title, body }],
    notes: [],
    ...extra,
  } as WorkspaceModule
}

function kindOf(mod: WorkspaceModule): string {
  return mod.kind === 'reference' ? mod.title : mod.kind
}

test('a caption or part-lines card that no longer equals a bank entry body is left completely untouched', () => {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-spring', title: 'Spring-mass equation', body: "$$m y'' + c y' + k y = 0$$" })],
  }
  const withParts = legacyPin(
    'pin-100',
    'Spring-mass equation',
    "$$m y'' + c y' + k y = 0$$\n\n- **c**: damping",
  )
  const withCaption = legacyPin(
    'pin-101',
    'Spring-mass equation',
    "$$m y'' + c y' + k y = 0$$\n\nDamping opposes velocity.",
  )
  data = addModule(data, withParts)
  data = addModule(data, withCaption)
  const before = data.workspace!.modules

  const migrated = migrateBankModules(data)
  // The cards stay untouched, but the one-time migration still records that it ran.
  expect(migrated.workspace!.bankFold).toBe(1)
  expect(migrated.workspace!.modules).toEqual(before)
  expect(migrateBankModules(migrated)).toBe(migrated)
  for (const id of ['pin-100', 'pin-101']) {
    const kept = migrated.workspace!.modules.find((m) => m.id === id)!
    expect(kept.open).toBe(true)
    expect(kept.minimized).toBeFalsy()
  }
  expect(migrated.bank![0]!.pinned).toBeUndefined()
})

test('a short entry body does not match a card that merely contains its symbol', () => {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-n', title: 'n', body: '$n$' })],
  }
  data = addModule(data, legacyPin('pin-n', 'Reciprocal', '$\\frac{1}{n}$'))
  const migrated = migrateBankModules(data)
  expect(migrated.workspace!.bankFold).toBe(1)
  expect(migrated.workspace!.modules).toEqual(data.workspace!.modules)
  const kept = migrated.workspace!.modules.find((m) => m.id === 'pin-n')!
  expect(kept.open).toBe(true)
  expect(kept.minimized).toBeFalsy()
  expect(migrated.bank![0]!.pinned).toBeUndefined()
})

test('a short exact body still requires the section title to match the entry title', () => {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-n', title: 'Sample size', body: '$n$' })],
  }
  data = addModule(data, legacyPin('pin-wrong-title', 'Reciprocal', '$n$'))
  const migrated = migrateBankModules(data)
  expect(migrated.workspace!.bankFold).toBe(1)
  expect(migrated.workspace!.modules).toEqual(data.workspace!.modules)
  const kept = migrated.workspace!.modules.find((m) => m.id === 'pin-wrong-title')!
  expect(kept.minimized).toBeFalsy()
  expect(migrated.bank![0]!.pinned).toBeUndefined()
})

test('an exact legacy card is tucked away with its content intact, never deleted, and focus is preserved', () => {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [
      entry({ id: 'b-spring', title: 'Spring-mass equation', body: "$$m y'' + c y' + k y = 0$$" }),
      entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody, status: 'confirmed' }),
    ],
  }
  data = addModule(
    data,
    createReferenceModule('ref-teacher', { title: 'Lecture formulas', sections: [{ id: 's1', body: 'Keep me' }] }, 2, [], 'agent'),
  )
  data = addModule(data, legacyPin('pin-exact', 'Confidence intervals', tableBody))
  data = addModule(data, legacyPin('pin-300', 'Handwritten note', 'Not in the bank at all'))
  // pin-300 was added last, so it is the focused module. It must keep focus.
  expect(data.workspace!.focused).toBe('pin-300')
  const original = data.workspace!.modules.find((m) => m.id === 'pin-exact')!

  const once = migrateBankModules(data)
  expect(subject.safeParse(once).success).toBe(true)
  expect(once.workspace!.bankFold).toBe(1)
  expect(once.workspace!.focused).toBe('pin-300')

  const modules = once.workspace!.modules
  const tucked = modules.find((m) => m.id === 'pin-exact')!
  expect(tucked).toBeDefined()
  expect(tucked.minimized).toBe(true)
  expect(tucked.open).toBe(false)
  expect(kindOf(tucked)).toBe('Confidence intervals')
  expect(tucked.kind).toBe('reference')
  if (tucked.kind === 'reference' && original.kind === 'reference') {
    expect(tucked.sections).toEqual(original.sections)
  }
  expect(tucked.notes).toEqual(original.notes)
  expect(tucked.origin).toBe('local')

  // The Bank module exists with the table entry pinned; nothing was lost.
  const bankModules = modules.filter((m) => m.kind === 'reference' && m.bankModule)
  expect(bankModules).toHaveLength(1)
  expect(bankModules[0]!.title).toBe('Bank')
  expect(once.bank).toHaveLength(2)
  expect(once.bank!.map((b) => b.id)).toEqual(['b-spring', 'b-table'])
  expect(once.bank!.find((b) => b.id === 'b-table')?.pinned).toBe(true)
  expect(once.bank!.find((b) => b.id === 'b-spring')?.pinned).toBeUndefined()

  // Other references are untouched.
  for (const id of ['ref-teacher', 'pin-300']) {
    const kept = modules.find((m) => m.id === id)!
    const before = data.workspace!.modules.find((m) => m.id === id)!
    expect(kept).toEqual(before)
  }

  // Running again changes nothing, and returns the same value.
  const twice = migrateBankModules(once)
  expect(twice).toBe(once)
  expect(subject.safeParse(twice).success).toBe(true)
})

test('focus moves to the Bank module only when the focused module itself was tucked away', () => {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody })],
  }
  data = addModule(data, legacyPin('pin-exact', 'Confidence intervals', tableBody))
  expect(data.workspace!.focused).toBe('pin-exact')

  const migrated = migrateBankModules(data)
  const bank = migrated.workspace!.modules.find((m) => m.kind === 'reference' && m.bankModule)!
  expect(bank.open).toBe(true)
  expect(bank.minimized).toBeFalsy()
  expect(migrated.workspace!.focused).toBe(bank.id)
})

test('a no-fold run still marks the fold so a later matching entry never tucks the card', () => {
  const body = "$$m y'' + c y' + k y = 0$$"
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-other', title: 'Other', body: 'z = 1' })],
  }
  data = addModule(data, legacyPin('pin-later', 'Spring-mass equation', body))
  const once = migrateBankModules(data)
  expect(once.workspace!.bankFold).toBe(1)
  const untouched = once.workspace!.modules.find((m) => m.id === 'pin-later')!
  expect(untouched.minimized).toBeFalsy()
  expect(untouched.open).toBe(true)
  expect(once.bank!.find((b) => b.id === 'b-other')?.pinned).toBeUndefined()

  // A later matching entry is added; the one-time migration must not run again and tuck the card.
  const later: Subject = {
    ...once,
    bank: [...once.bank!, entry({ id: 'b-spring', title: 'Spring-mass equation', body })],
  }
  const again = migrateBankModules(later)
  expect(again).toBe(later)
  const still = again.workspace!.modules.find((m) => m.id === 'pin-later')!
  expect(still.minimized).toBeFalsy()
  expect(still.open).toBe(true)
  expect(again.bank!.find((b) => b.id === 'b-spring')?.pinned).toBeUndefined()
})

test('the marker prevents re-evaluation after a new matching entry is added later', () => {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody })],
  }
  const body = "$$m y'' + c y' + k y = 0$$"
  data = addModule(data, legacyPin('pin-exact', 'Confidence intervals', tableBody))
  data = addModule(data, legacyPin('pin-later', 'Spring-mass equation', body))
  const once = migrateBankModules(data)
  expect(once.workspace!.bankFold).toBe(1)
  expect(once.workspace!.modules.find((m) => m.id === 'pin-later')!.minimized).toBeFalsy()

  // A later entry matches pin-later, but the one-time migration has already run.
  const later: Subject = {
    ...once,
    bank: [...once.bank!, entry({ id: 'b-spring', title: 'Spring-mass equation', body })],
  }
  const again = migrateBankModules(later)
  expect(again).toBe(later)
  const untouched = again.workspace!.modules.find((m) => m.id === 'pin-later')!
  expect(untouched.minimized).toBeFalsy()
  expect(untouched.open).toBe(true)
  expect(again.bank!.find((b) => b.id === 'b-spring')?.pinned).toBeUndefined()
})

test('a legacy pin module carrying a learner note, chat or intro is not tucked away', () => {
  const data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody, status: 'confirmed' })],
  }
  let desk = addModule(data, legacyPin('pin-200', 'Confidence intervals', tableBody))
  const modules = desk.workspace!.modules.map((m) =>
    m.id === 'pin-200'
      ? {
          ...m,
          notes: [
            {
              id: 'n1',
              text: 'Remember this interval.',
              target: 1,
              createdAt: 12,
            },
          ],
        }
      : m,
  )
  desk = { ...desk, workspace: { ...desk.workspace!, modules } }
  const migrated = migrateBankModules(desk)
  // The note stays with its module, untouched and on the desk; the bank entry is still marked pinned.
  const kept = migrated.workspace!.modules.find((m) => m.id === 'pin-200')!
  expect(kept.open).toBe(true)
  expect(kept.minimized).toBeFalsy()
  expect(kept.notes).toHaveLength(1)
  expect(migrated.workspace!.modules.filter((m) => m.kind === 'reference' && m.bankModule)).toHaveLength(0)
  expect(migrated.bank!.find((b) => b.id === 'b-table')?.pinned).toBe(true)
  expect(subject.safeParse(migrated).success).toBe(true)
})

test('a legacy card pins only confirmed entries and leaves suggestions unpinned', () => {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody, status: 'unverified' })],
  }
  data = addModule(data, legacyPin('pin-suggested', 'Confidence intervals', tableBody))
  const migrated = migrateBankModules(data)
  expect(migrated.workspace!.bankFold).toBe(1)
  expect(migrated.bank![0]!.pinned).toBeUndefined()
  expect(migrated.bank![0]!.status).toBe('unverified')
})

test('a subject with no legacy pin cards is returned as is, with no marker write', () => {
  const bare = newSubject('s', 'Stats')
  expect(migrateBankModules(bare)).toBe(bare)
  const withBank: Subject = { ...bare, bank: [entry()] }
  expect(migrateBankModules(withBank)).toBe(withBank)
  const plain = addModule(
    withBank,
    createReferenceModule(
      'notes',
      { title: 'Notes', sections: [{ id: 's1', heading: 'Notes', body: "$$m y'' + c y' + k y = 0$$" }] },
      10,
      [],
      'local',
    ),
  )
  expect(migrateBankModules(plain)).toBe(plain)
})
