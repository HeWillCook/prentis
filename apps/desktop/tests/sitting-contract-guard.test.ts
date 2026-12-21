import { expect, test } from 'vitest'
import { examDate, newSubject, updateContract } from '../src/app'
import { sittingRun, type ClassContract, type Subject } from '../src/contracts'

const clock = { now: 1_763_000_000_000 }

function sitting(status: 'active' | 'incomplete' | 'submitted') {
  return sittingRun.parse({
    id: 'sit-guard',
    startedAt: clock.now - 1000,
    day: '2026-12-14',
    status,
    ...(status === 'active' ? {} : { endedAt: clock.now }),
    timing: { mode: 'untimed' },
    clockVisible: false,
    itemIds: ['item-1'],
  })
}

function subject(contract: ClassContract, status?: 'active' | 'incomplete' | 'submitted'): Subject {
  const base = { ...newSubject('s1', 'Physics'), contract }
  return status ? { ...base, sitting: sitting(status) } : base
}

test('an active sitting refuses changing the exam sheet rule through a patch or whole edit', () => {
  const before = subject({ exam: { sheet: 'No sheets', date: '2026-12-20' }, updatedAt: 7 }, 'active')
  const patch = updateContract(before, { exam: { sheet: 'One side' } }, clock, 'learner')
  expect(patch.data).toBe(before)
  expect(patch.saved).toBeUndefined()
  expect(patch.reason).toBe('Exam rules cannot change during a sitting. Finish or abandon the sitting first.')

  const replace = updateContract(
    before,
    { replace: { exam: { sheet: 'One side', date: '2026-12-20' } } },
    clock,
    'learner',
  )
  expect(replace.data).toBe(before)
  expect(replace.saved).toBeUndefined()
  expect(replace.reason).toBe('Exam rules cannot change during a sitting. Finish or abandon the sitting first.')
  expect(replace.data.contract?.exam).toEqual({ sheet: 'No sheets', date: '2026-12-20' })
})

test('an active sitting refuses changing any exam field, even clearing the date', () => {
  const base: ClassContract = {
    exam: { sheet: 'One side', calculator: false, notes: 'none', date: '2026-12-20' },
    updatedAt: 7,
  }
  const cases: { label: string; next: ClassContract }[] = [
    { label: 'sheet', next: { ...base, exam: { ...base.exam, sheet: 'Both sides' } } },
    { label: 'calculator', next: { ...base, exam: { ...base.exam, calculator: true } } },
    { label: 'notes', next: { ...base, exam: { ...base.exam, notes: 'extra' } } },
    { label: 'date', next: { ...base, exam: { sheet: 'One side', calculator: false, notes: 'none' } } },
  ]
  for (const { label, next } of cases) {
    const before = subject(base, 'active')
    const result = updateContract(before, { replace: next }, clock, 'learner')
    expect(result.data, label).toBe(before)
    expect(result.saved, label).toBeUndefined()
    expect(result.reason, label).toBe('Exam rules cannot change during a sitting. Finish or abandon the sitting first.')
  }
})

test('an active sitting refuses a teacher proposal that changes an exam field', () => {
  const before = subject({ exam: { sheet: 'No sheets', date: '2026-12-20' }, updatedAt: 7 }, 'active')
  const result = updateContract(before, { exam: { calculator: true } }, clock, 'teacher')
  expect(result.data).toBe(before)
  expect(result.saved).toBeUndefined()
  expect(result.reason).toBe('Exam rules cannot change during a sitting. Finish or abandon the sitting first.')
})

test('an active sitting still allows editing other conventions and keeping the exam rule unchanged', () => {
  const exam = { sheet: 'No sheets', date: '2026-12-20' }
  const before = subject({ exam, updatedAt: 7 }, 'active')
  const replace = updateContract(
    before,
    { replace: { exam: { date: exam.date, sheet: exam.sheet }, methods: ['Energy first'] } },
    clock,
    'learner',
  )
  expect(replace.reason).toBeUndefined()
  expect(replace.saved?.kind).toBe('contract')
  expect(replace.data.contract?.exam).toEqual(exam)
  expect(replace.data.contract?.methods).toEqual(['Energy first'])

  const patch = updateContract(replace.data, { rounding: { sigFigs: 3 } }, { now: clock.now + 1 }, 'learner')
  expect(patch.reason).toBeUndefined()
  expect(patch.data.contract?.rounding).toEqual({ sigFigs: 3 })
  expect(patch.data.contract?.methods).toEqual(['Energy first'])
  expect(patch.data.contract?.exam).toEqual(exam)
})

test('once the sitting is no longer active the exam rules can change again', () => {
  for (const status of ['incomplete', 'submitted'] as const) {
    const before = subject({ exam: { sheet: 'No sheets', date: '2026-12-20' }, updatedAt: 7 }, status)
    const result = updateContract(before, { exam: { sheet: 'One side' } }, clock, 'learner')
    expect(result.reason, status).toBeUndefined()
    expect(result.data.contract?.exam, status).toEqual({ sheet: 'One side', date: '2026-12-20' })
  }
  const ordinary = subject({ exam: { sheet: 'No sheets', date: '2026-12-20' }, updatedAt: 7 })
  const result = updateContract(ordinary, { exam: { sheet: 'One side' } }, clock, 'learner')
  expect(result.reason).toBeUndefined()
  expect(result.data.contract?.exam?.sheet).toBe('One side')
})

test('examDate rejects impossible days held in memory without going through the schema', () => {
  const raw = (date: string): Subject => ({
    ...newSubject('s1', 'Physics'),
    contract: { exam: { date } },
  })
  expect(examDate(raw('2026-12-20'))).toBe('2026-12-20')
  expect(examDate(raw('2024-02-29'))).toBe('2024-02-29')
  for (const impossible of ['2026-02-30', '2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', 'not-a-date']) {
    expect(examDate(raw(impossible)), impossible).toBeUndefined()
  }
})
