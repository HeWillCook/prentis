import { expect, test } from 'vitest'
import { classContract, parseSubjectForLoad, subject, type ClassContract } from '../src/contracts'
import {
  contractForTeacher,
  contractSummary,
  lessonContext,
  newSubject,
  updateContract,
} from '../src/app'

const clock = { now: 1_763_000_000_000, day: '2026-12-13', id: () => 'contract-1' }

function physics(): ClassContract {
  return {
    notation: [{ ours: 'μ(x)', means: 'chemical potential', textbook: 'the book writes φ' }],
    constants: [{ name: 'g', value: '9.8', unit: 'm/s²' }],
    rounding: { sigFigs: 3 },
  }
}

function bytes(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

// A conventional six-item class, sized so each drop step below is the one that
// brings the copy back under the cap.
const note = (i: number) => ({ ours: 'n' + i + 'x'.repeat(16), means: 'mean '.repeat(8) })
const method = (i: number) => 'method '.repeat(8) + i
const avoid = (i: number) => 'avoid '.repeat(9) + i
const constant = (i: number) => ({ name: 'c' + i, value: '9.8', unit: 'm/s²' })
const essay = { frame: 'IRAC '.repeat(12), citationStyle: 'APA 7th '.repeat(6) }
const exam = { sheet: 'one side '.repeat(6), calculator: true, notes: 'no notes '.repeat(12) }

test('old subjects without a class contract parse unchanged', () => {
  const old = newSubject('a', 'Diff Eq')
  expect('contract' in old).toBe(false)
  expect(subject.parse(old)).toMatchObject({ id: 'a' })
  expect(subject.parse(old).contract).toBeUndefined()
  // The field is additive: a subject that has none keeps opening.
  expect(subject.safeParse({ ...old, contract: undefined }).data?.contract).toBeUndefined()
})

test('the class contract keeps only short, bounded conventions', () => {
  const data = newSubject('a', 'Physics')
  const ok = { ...data, contract: physics() }
  expect(subject.parse(ok).contract?.notation?.[0]?.ours).toBe('μ(x)')
  const bad = (contract: unknown) => subject.safeParse({ ...data, contract }).success

  expect(bad({})).toBe(true)
  expect(bad({ notation: Array.from({ length: 25 }, () => ({ ours: 'x', means: 'y' })) })).toBe(false)
  expect(bad({ notation: [{ ours: '', means: 'chemical potential' }] })).toBe(false)
  expect(bad({ notation: [{ ours: 'x', means: 'y', extra: true }] })).toBe(false)
  expect(bad({ constants: Array.from({ length: 25 }, () => ({ name: 'g', value: '9.8' })) })).toBe(false)
  expect(bad({ constants: [{ name: 'x'.repeat(13), value: '9.8' }] })).toBe(false)
  expect(bad({ constants: [{ name: 'g', value: '9.8', unit: 'm/s²' }] })).toBe(true)
  expect(bad({ rounding: { sigFigs: 0 } })).toBe(false)
  expect(bad({ rounding: { sigFigs: 9 } })).toBe(false)
  expect(bad({ rounding: { decimals: 9 } })).toBe(false)
  expect(bad({ methods: Array.from({ length: 13 }, () => 'factor first') })).toBe(false)
  expect(bad({ avoid: Array.from({ length: 13 }, () => 'never divide by x') })).toBe(false)
  expect(bad({ essay: { frame: 'IRAC', citationStyle: 'APA' } })).toBe(true)
  expect(bad({ essay: { frame: 'x'.repeat(61) } })).toBe(false)
  expect(bad({ exam: { sheet: 'one side, handwritten', calculator: true } })).toBe(true)
  expect(bad({ exam: { calculator: 'yes' } })).toBe(false)
  expect(bad({ updatedAt: -1 })).toBe(false)
})

test('a contract change is one saved change with undo', () => {
  const before = { ...newSubject('a', 'Physics'), contract: { constants: [{ name: 'g', value: '9.8', unit: 'm/s²' }] } }
  const { data, saved } = updateContract(
    before,
    { notation: [{ ours: 'μ(x)', means: 'chemical potential' }], rounding: { sigFigs: 3 } },
    clock,
    'learner',
  )
  expect(data.contract).toEqual({
    constants: [{ name: 'g', value: '9.8', unit: 'm/s²' }],
    notation: [{ ours: 'μ(x)', means: 'chemical potential' }],
    rounding: { sigFigs: 3 },
    updatedAt: clock.now,
  })
  expect(saved?.kind).toBe('contract')
  expect(saved?.undo).toBeTypeOf('function')
  // Undo puts the stored contract back exactly, including its earlier absence.
  expect(saved!.undo!(data).contract).toEqual(before.contract)
  const empty = updateContract(newSubject('a', 'Physics'), { methods: ['integrating factor'] }, clock, 'teacher')
  expect(empty.saved?.kind).toBe('contract')
  expect(empty.saved!.undo!(empty.data).contract).toBeUndefined()
})

test('a contract change that changes nothing saves nothing', () => {
  const before = {
    ...newSubject('a', 'Physics'),
    contract: { ...physics(), methods: ['Energy first', 'Check units'], updatedAt: 1234 },
  }
  const same = updateContract(before, { methods: ['Energy first', 'Check units'] }, clock, 'learner')
  // Nothing moved, so there is no saved change and no timestamp bump.
  expect(same.data).toBe(before)
  expect(same.saved).toBeUndefined()
  expect(same.reason).toBeUndefined()
})

test('a second contract change merges by its own name instead of repeating it', () => {
  const before = { ...newSubject('a', 'Physics'), contract: physics() }
  const { data } = updateContract(
    before,
    {
      constants: [{ name: 'G', value: '6.67e-11', unit: 'N·m²' }],
      methods: ['Energy first'],
    },
    clock,
    'learner',
  )
  // A constant is one value, so the later value replaces it without dropping its unit.
  expect(data.contract?.constants?.find((c) => c.name.toLowerCase() === 'g')).toEqual({
    name: 'G',
    value: '6.67e-11',
    unit: 'N·m²',
  })
  expect(data.contract?.constants).toHaveLength(1)
  const again = updateContract(data, { methods: ['Energy first', 'Check units'] }, clock, 'learner')
  expect(again.data.contract?.methods).toEqual(['Energy first', 'Check units'])
})

test('a malformed contract patch changes nothing', () => {
  const before = { ...newSubject('a', 'Physics'), contract: physics() }
  for (const patch of [
    { notation: [{ ours: '', means: 'chemical potential' }] },
    { constants: [{ name: 'x'.repeat(13), value: '9.8' }] },
    { rounding: { sigFigs: 12 } },
  ]) {
    const result = updateContract(before, patch as never, clock, 'teacher')
    expect(result.data).toBe(before)
    expect(result.saved).toBeUndefined()
  }
})

test('a 25th convention is refused whole instead of dropping the first', () => {
  const full = Array.from({ length: 24 }, (_, i) => constant(i))
  const before = { ...newSubject('a', 'Physics'), contract: { constants: full } }
  const result = updateContract(before, { constants: [constant(24)] }, clock, 'learner')
  // The whole patch is refused, so the oldest constant is still there.
  expect(result.data).toBe(before)
  expect(result.saved).toBeUndefined()
  expect(result.reason).toBe('That class contract is full. Remove a convention before adding another.')
  // Updating an existing item at the ceiling still works.
  const updated = updateContract(before, { constants: [{ name: 'C3', value: '9.81' }] }, clock, 'learner')
  expect(updated.data.contract?.constants).toHaveLength(24)
  expect(updated.data.contract?.constants?.[3]).toEqual({ name: 'C3', value: '9.81', unit: 'm/s²' })
})

test('undo refuses when the live contract changed since', () => {
  const before = { ...newSubject('a', 'Physics'), contract: physics() }
  const first = updateContract(before, { methods: ['Energy first'] }, clock, 'learner')
  expect(first.saved?.refusal?.(first.data)).toBeUndefined()
  expect(first.saved?.undo?.(first.data).contract).toEqual(before.contract)
  const later = updateContract(first.data, { methods: ['Units first'] }, { now: clock.now + 1 }, 'learner')
  expect(first.saved?.refusal?.(later.data)).toBe(
    'The class contract changed since. Check it and try again.',
  )
  // And Undo leaves the newer change alone rather than clobbering it.
  expect(first.saved!.undo!(later.data).contract).toEqual(later.data.contract)
})

test('a learner edit replaces whole lists so a removed convention stays removed', () => {
  const before = {
    ...newSubject('a', 'Physics'),
    contract: {
      notation: [{ ours: 'μ(x)', means: 'chemical potential' }],
      constants: [{ name: 'g', value: '9.8' }],
      methods: ['Energy first', 'Check units'],
      rounding: { sigFigs: 3 },
    },
  }
  const result = updateContract(
    before,
    { replace: { constants: [{ name: 'G', value: '6.67e-11' }], methods: ['Energy first'] } },
    clock,
    'learner',
  )
  expect(result.saved?.kind).toBe('contract')
  expect(result.data.contract?.constants).toEqual([{ name: 'G', value: '6.67e-11' }])
  expect(result.data.contract?.methods).toEqual(['Energy first'])
  // A whole-contract edit also clears what the learner blanked.
  expect(result.data.contract?.notation).toBeUndefined()
  expect(result.data.contract?.rounding).toBeUndefined()
  expect(result.saved!.undo!(result.data).contract).toEqual(before.contract)
})

test('a teacher proposal cannot replace the whole contract', () => {
  const before = { ...newSubject('a', 'Physics'), contract: physics() }
  const result = updateContract(
    before,
    { replace: { constants: [{ name: 'G', value: '6.67e-11' }] } },
    clock,
    'teacher',
  )
  // A whole-contract replacement is the learner's act; a proposal changes one thing.
  expect(result.data).toBe(before)
  expect(result.saved).toBeUndefined()
  expect(result.reason).toBe(
    'Only you can replace the class contract. A teacher proposes one convention at a time.',
  )
})

test('a whole-contract edit that matches what is saved saves nothing', () => {
  const before = {
    ...newSubject('a', 'Physics'),
    contract: { ...physics(), updatedAt: 1234 },
  }
  const same = updateContract(
    before,
    { replace: { notation: physics().notation, constants: physics().constants, rounding: physics().rounding } },
    clock,
    'learner',
  )
  expect(same.data).toBe(before)
  expect(same.saved).toBeUndefined()
})

test('a whole-contract edit over the list limit is refused whole', () => {
  const before = { ...newSubject('a', 'Physics'), contract: physics() }
  const result = updateContract(
    before,
    { replace: { constants: Array.from({ length: 25 }, (_, i) => constant(i)) } },
    clock,
    'learner',
  )
  expect(result.data).toBe(before)
  expect(result.saved).toBeUndefined()
  expect(result.reason).toBe('That class contract is full. Remove a convention before adding another.')
})

test('the teacher’s copy stays under 1,500 bytes at the extreme', () => {
  const contract = classContract.parse({
    notation: Array.from({ length: 24 }, (_, i) => ({
      ours: 'n' + i.toString().padStart(23, 'x'),
      means: 'means '.repeat(10),
      textbook: 'text '.repeat(12),
    })),
    constants: Array.from({ length: 24 }, (_, i) => ({
      name: ('c' + i).padEnd(10, 'x'),
      value: '9.876543',
      unit: 'm/s²',
    })),
    rounding: { sigFigs: 3, decimals: 2 },
    methods: Array.from({ length: 12 }, (_, i) => 'method '.repeat(8) + i),
    avoid: Array.from({ length: 12 }, (_, i) => 'avoid '.repeat(9) + i),
    essay: { frame: 'IRAC, never CREAC for this professor', citationStyle: 'APA 7th edition' },
    exam: { sheet: 'one side, handwritten', calculator: true, notes: 'no notes beyond the sheet' },
    updatedAt: 1,
  })
  const { sent } = contractForTeacher(contract)
  expect(bytes(sent)).toBeLessThanOrEqual(1500)
  // Constants and rounding are the part a hint must never get wrong.
  expect(sent.constants).toHaveLength(24)
  expect(sent.rounding).toEqual({ sigFigs: 3, decimals: 2 })
})

test('the teacher’s copy drops the least important fields in order', () => {
  // 1. avoid alone.
  const roomy: ClassContract = {
    constants: Array.from({ length: 6 }, (_, i) => constant(i)),
    notation: Array.from({ length: 12 }, (_, i) => note(i)),
    methods: Array.from({ length: 8 }, (_, i) => 'method ' + i),
    essay: { frame: 'IRAC' },
    avoid: Array.from({ length: 12 }, (_, i) => avoid(i)),
  }
  const roomySent = contractForTeacher(roomy)
  expect(bytes(roomySent.sent)).toBeLessThanOrEqual(1500)
  expect(roomySent.omitted).toEqual(['avoid'])
  expect(roomySent.sent.avoid).toBeUndefined()
  expect(roomySent.sent.methods).toHaveLength(8)
  expect(roomySent.sent.essay).toEqual({ frame: 'IRAC' })
  expect(roomySent.sent.notation).toHaveLength(12)

  // 2. Then methods beyond six, while essay stays.
  const heavier: ClassContract = {
    ...roomy,
    constants: roomy.constants!.slice(0, 2),
    methods: Array.from({ length: 8 }, (_, i) => method(i)),
  }
  const heavierSent = contractForTeacher(heavier)
  expect(bytes(heavierSent.sent)).toBeLessThanOrEqual(1500)
  expect(heavierSent.omitted).toEqual(['avoid', 'extra methods'])
  expect(heavierSent.sent.methods).toHaveLength(6)
  expect(heavierSent.sent.essay).toEqual({ frame: 'IRAC' })
  expect(heavierSent.sent.notation).toHaveLength(12)

  // 3. Then essay and exam together, while notation stays.
  const withEssay: ClassContract = {
    ...heavier,
    essay,
    exam,
  }
  const essaySent = contractForTeacher(withEssay)
  expect(bytes(essaySent.sent)).toBeLessThanOrEqual(1500)
  expect(essaySent.omitted).toEqual(['avoid', 'extra methods', 'essay', 'exam'])
  expect(essaySent.sent.essay).toBeUndefined()
  expect(essaySent.sent.exam).toBeUndefined()
  expect(essaySent.sent.notation).toHaveLength(12)
  expect(essaySent.sent.constants).toHaveLength(2)

  // 4. Then notation beyond twelve, while constants stay.
  const withNotation: ClassContract = {
    ...withEssay,
    constants: withEssay.constants!.slice(0, 2),
    methods: Array.from({ length: 4 }, (_, i) => method(i)),
    notation: Array.from({ length: 24 }, (_, i) => note(i)),
  }
  const notationSent = contractForTeacher(withNotation)
  expect(bytes(notationSent.sent)).toBeLessThanOrEqual(1500)
  expect(notationSent.omitted).toEqual(['avoid', 'essay', 'exam', 'extra notation'])
  expect(notationSent.sent.notation).toHaveLength(12)
  expect(notationSent.sent.notation![0]).toEqual(note(0))
  expect(notationSent.sent.constants).toHaveLength(2)
})

test('the teacher’s copy trims constants from the end as a last resort', () => {
  // 24 schema-legal constants whose names carry three-byte characters.
  const constants = Array.from({ length: 24 }, (_, i) => ({
    name: ('c' + i).padEnd(10, '常'),
    value: '常'.repeat(3),
    unit: 'm/s²',
  }))
  expect(bytes({ constants })).toBeGreaterThan(1500)
  const { sent, omitted } = contractForTeacher({ constants })
  expect(bytes(sent)).toBeLessThanOrEqual(1500)
  expect(omitted).toEqual(['some constants'])
  expect(sent.constants!.length).toBeGreaterThan(0)
  expect(sent.constants!.length).toBeLessThan(24)
  // The earliest constants survive, untouched; only the end was trimmed.
  expect(sent.constants).toEqual(constants.slice(0, sent.constants!.length))
})

test('twelve long notation entries give way before any constant does', () => {
  const notation = Array.from({ length: 12 }, (_, i) => ({
    ours: ('n' + i).padEnd(24, '常'),
    means: '常'.repeat(60),
    textbook: '常'.repeat(60),
  }))
  const constants = [constant(1), constant(2)]
  expect(bytes({ notation, constants })).toBeGreaterThan(1500)
  const { sent, omitted } = contractForTeacher({ notation, constants, rounding: { sigFigs: 3 } })
  expect(bytes(sent)).toBeLessThanOrEqual(1500)
  expect(sent.constants).toEqual(constants)
  expect(sent.rounding).toEqual({ sigFigs: 3 })
  expect(sent.notation!.length).toBeLessThan(12)
  expect(sent.notation).toEqual(notation.slice(0, sent.notation!.length))
  expect(omitted).toEqual(['extra notation'])
})

test('a contract with no conventions sends nothing', () => {
  const { sent, omitted } = contractForTeacher({ updatedAt: 1 })
  expect(sent).toEqual({})
  expect(omitted).toEqual([])
})

test('the teacher receives the exam rules and drops them with the essay', () => {
  const contract: ClassContract = {
    exam: { sheet: 'one side, handwritten', calculator: true },
  }
  const { sent, omitted } = contractForTeacher(contract)
  expect(sent.exam).toEqual({ sheet: 'one side, handwritten', calculator: true })
  expect(omitted).toEqual([])
})

test('the disclosure sentence names the class’s own conventions', () => {
  expect(contractSummary(physics())).toBe(
    'Notation μ(x); g = 9.8 m/s²; 3 significant figures',
  )
  expect(contractSummary({ rounding: { decimals: 2 } })).toBe('2 decimal places')
  expect(contractSummary({})).toBe('')
  expect(contractSummary(undefined)).toBe('')
})

test('the disclosure sentence is bounded by code point, not UTF-16 unit', () => {
  // Astral characters are two UTF-16 units each, so counting units would cut
  // the list short and could split a character in half.
  const wide = '𝔸'.repeat(60)
  const summary = contractSummary({ methods: [wide, wide], avoid: [wide, wide] })
  expect([...summary].length).toBe(240)
  expect(summary.endsWith('…')).toBe(true)
})

test('the teacher turn carries the contract beside the brief, and nothing when absent', () => {
  const plain = newSubject('a', 'Physics')
  expect(lessonContext(plain, 1)).not.toHaveProperty('classContract')
  const withContract = { ...plain, contract: physics() }
  const share = lessonContext(withContract, 1)
  expect(share.classContract).toEqual({
    constants: [{ name: 'g', value: '9.8', unit: 'm/s²' }],
    rounding: { sigFigs: 3 },
    notation: [{ ours: 'μ(x)', means: 'chemical potential', textbook: 'the book writes φ' }],
  })
  expect(JSON.stringify(share.classContract)).toBe(
    '{"constants":[{"name":"g","value":"9.8","unit":"m/s²"}],"rounding":{"sigFigs":3},"notation":[{"ours":"μ(x)","means":"chemical potential","textbook":"the book writes φ"}]}',
  )
  expect(bytes(share.classContract)).toBeLessThanOrEqual(1500)
})

test('a contract with only a timestamp sends no field at all', () => {
  const stamped = { ...newSubject('a', 'Physics'), contract: { updatedAt: 1 } }
  const share = lessonContext(stamped, 1)
  expect(share).not.toHaveProperty('classContract')
})

test('the exam date is optional, bounded, and old contracts without it parse unchanged', () => {
  const old = { ...newSubject('a', 'Physics'), contract: { exam: { sheet: 'one side', calculator: true } } }
  expect(subject.parse(old).contract?.exam?.date).toBeUndefined()
  const dated = { ...old, contract: { ...old.contract, exam: { ...old.contract.exam, date: '2026-12-20' } } }
  expect(subject.parse(dated).contract?.exam?.date).toBe('2026-12-20')
  for (const date of ['20/12/2026', '2026-02-30']) {
    const raw = { ...old, contract: { exam: { sheet: 'one side', calculator: true, date } } }
    expect(subject.safeParse(raw).success, date).toBe(false)
    const loaded = parseSubjectForLoad(raw)
    expect(loaded.data.contract?.exam, date).toEqual({ sheet: 'one side', calculator: true })
  }
  const dateOnly = parseSubjectForLoad({ ...newSubject('a', 'Physics'), contract: { exam: { date: '2026-02-30' } } })
  expect(dateOnly.data.contract).toEqual({})
  const updated = updateContract(old, { exam: { date: '2026-12-20' } }, clock, 'learner')
  expect(updated.data.contract?.exam).toEqual({ sheet: 'one side', calculator: true, date: '2026-12-20' })
})

test('an impossible exam date refuses the whole update and preserves an existing valid date', () => {
  const before = {
    ...newSubject('a', 'Physics'),
    contract: { exam: { sheet: 'one side', date: '2026-12-20' }, updatedAt: 7 },
  }
  const patch = updateContract(before, { exam: { date: '2026-02-30' } }, clock, 'learner')
  expect(patch.data).toBe(before)
  expect(patch.data.contract?.exam).toEqual({ sheet: 'one side', date: '2026-12-20' })
  expect(patch.saved).toBeUndefined()
  const replace = updateContract(before, { replace: { exam: { date: '2026-02-30' } } }, clock, 'learner')
  expect(replace.data).toBe(before)
  expect(replace.data.contract?.exam?.date).toBe('2026-12-20')
  expect(replace.saved).toBeUndefined()
})
