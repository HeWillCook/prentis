import { expect, test } from 'vitest'
import { classContract, subject, type ClassContract } from '../src/contracts'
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
  const sent = contractForTeacher(contract)
  expect(bytes(sent)).toBeLessThanOrEqual(1500)
  // Constants and rounding are the part a hint must never get wrong.
  expect(sent.constants).toHaveLength(24)
  expect(sent.rounding).toEqual({ sigFigs: 3, decimals: 2 })
})

test('the teacher’s copy drops the least important fields in order', () => {
  // Sized so that dropping avoid alone brings it under the cap.
  const roomy: ClassContract = {
    constants: Array.from({ length: 6 }, (_, i) => ({ name: 'c' + i, value: '9.8', unit: 'm/s²' })),
    notation: Array.from({ length: 12 }, (_, i) => ({ ours: 'n' + i + 'x'.repeat(16), means: 'mean '.repeat(8) })),
    methods: Array.from({ length: 8 }, (_, i) => 'method ' + i),
    essay: { frame: 'IRAC' },
    avoid: Array.from({ length: 12 }, (_, i) => 'avoid '.repeat(9) + i),
  }
  const roomySent = contractForTeacher(roomy)
  expect(bytes(roomySent)).toBeLessThanOrEqual(1500)
  expect(roomySent.avoid).toBeUndefined()
  expect(roomySent.methods).toHaveLength(8)
  expect(roomySent.essay).toEqual({ frame: 'IRAC' })
  expect(roomySent.notation).toHaveLength(12)

  // Now even without avoid it must cut methods beyond six.
  const heavier: ClassContract = {
    ...roomy,
    constants: roomy.constants!.slice(0, 2),
    methods: Array.from({ length: 8 }, (_, i) => 'method '.repeat(8) + i),
  }
  const sent = contractForTeacher(heavier)
  expect(bytes(sent)).toBeLessThanOrEqual(1500)
  expect(sent.avoid).toBeUndefined()
  expect(sent.methods).toHaveLength(6)
  expect(sent.essay).toEqual({ frame: 'IRAC' })
  expect(sent.notation).toHaveLength(12)
})

test('the disclosure sentence names the class’s own conventions', () => {
  expect(contractSummary(physics())).toBe(
    'Notation μ(x); g = 9.8 m/s²; 3 significant figures',
  )
  expect(contractSummary({ rounding: { decimals: 2 } })).toBe('2 decimal places')
  expect(contractSummary({})).toBe('')
  expect(contractSummary(undefined)).toBe('')
})

test('the teacher turn carries the contract beside the brief, and nothing when absent', () => {
  const plain = newSubject('a', 'Physics')
  expect(lessonContext(plain, 1)).not.toHaveProperty('classContract')
  const withContract = { ...plain, contract: physics() }
  const share = lessonContext(withContract, 1)
  expect(share.classContract).toEqual(contractForTeacher(physics()))
  expect(bytes(share.classContract)).toBeLessThanOrEqual(1500)
  // A 4,000-byte brief and the contract are separate fields; the contract is not
  // squeezed into the brief.
  expect(JSON.stringify(share.classContract)).not.toContain('brief')
})
