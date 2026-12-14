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

function legacyDesk(): Subject {
  let data: Subject = {
    ...newSubject('stats', 'Statistics'),
    bank: [
      entry({ id: 'b-spring', title: 'Spring-mass equation', body: "$$m y'' + c y' + k y = 0$$" }),
      entry({ id: 'b-table', kind: 'table', title: 'Confidence intervals', body: tableBody }),
    ],
  }
  // A teacher-created reference module looks similar but must be left alone.
  data = addModule(
    data,
    createReferenceModule('ref-teacher', { title: 'Lecture formulas', sections: [{ id: 's1', body: 'Keep me' }] }, 2, [], 'agent'),
  )
  // Two modules made by earlier Add to bank actions, one formula one table.
  data = addModule(
    data,
    legacyPin('pin-100', 'Spring-mass equation', "$$m y'' + c y' + k y = 0$$\n\n- **c**: damping"),
  )
  data = addModule(data, legacyPin('pin-200', 'Confidence intervals', tableBody))
  // A local reference that is not positively linked to a bank entry must stay.
  data = addModule(data, legacyPin('pin-300', 'Handwritten note', 'Not in the bank at all'))
  return data
}

test('migration folds only positively-identified bank modules, leaves other references, and is idempotent', () => {
  const before = legacyDesk()
  const once = migrateBankModules(before)

  expect(subject.safeParse(once).success).toBe(true)
  const modules = once.workspace!.modules
  const bankModules = modules.filter((m) => m.kind === 'reference' && m.bankModule)
  expect(bankModules).toHaveLength(1)
  expect(bankModules[0]!.title).toBe('Bank')
  expect(bankModules[0]!.open).toBe(true)

  // Positively identified old bank modules are gone; teacher and unmatched references stay.
  expect(modules.some((m) => m.id === 'pin-100')).toBe(false)
  expect(modules.some((m) => m.id === 'pin-200')).toBe(false)
  for (const id of ['ref-teacher', 'pin-300']) {
    const kept = modules.find((m) => m.id === id)!
    const original = before.workspace!.modules.find((m) => m.id === id)!
    expect(kept.kind).toBe('reference')
    if (kept.kind === 'reference' && original.kind === 'reference') {
      expect(kept.title).toBe(original.title)
      expect(kept.sections).toEqual(original.sections)
      expect(kept.notes).toEqual(original.notes)
      expect(kept.origin).toBe(original.origin)
    }
  }

  // Entries are kept and marked pinned; nothing is lost.
  expect(once.bank).toHaveLength(2)
  expect(once.bank!.map((b) => b.id)).toEqual(['b-spring', 'b-table'])
  expect(once.bank!.every((b) => b.pinned)).toBe(true)

  // Running again changes nothing, and returns the same value.
  const twice = migrateBankModules(once)
  expect(twice).toBe(once)
  expect(subject.safeParse(twice).success).toBe(true)
})

test('a legacy pin module carrying a learner note or chat is not deleted', () => {
  const data = legacyDesk()
  const modules = data.workspace!.modules.map((m) =>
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
  const migrated = migrateBankModules({ ...data, workspace: { ...data.workspace!, modules } })
  // The note stays with its module; the bank entry is still marked pinned.
  expect(migrated.workspace!.modules.some((m) => m.id === 'pin-200')).toBe(true)
  expect(migrated.workspace!.modules.filter((m) => m.kind === 'reference' && m.bankModule)).toHaveLength(1)
  expect(migrated.bank!.find((b) => b.id === 'b-table')?.pinned).toBe(true)
  expect(subject.safeParse(migrated).success).toBe(true)
})
