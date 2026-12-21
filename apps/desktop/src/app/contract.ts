import { classContract, contractLimits, type ClassContract, type Subject, type TeacherClassContract } from '../contracts'
import { activeSitting } from '../learning'
import type { ContractRefusal, SavedChange } from './change'

// The class's conventions are small, so they change one item at a time and merge
// by their own name. The same field names are the ones the teacher reads.
export type ContractPatch = Partial<Omit<ClassContract, 'updatedAt'>>
// A learner edits the whole contract in Settings, so a removed row must stay removed
// and a blanked field must clear. Teacher proposals keep merging one item at a time.
export type ContractEdit = { replace: Omit<ClassContract, 'updatedAt'> }

// Only the timestamp is needed, so any caller's Clock fits.
type Clock = { now: number }

// The host repeats this ceiling and rejects anything over it, so the app must
// never hand over a larger value.
export const maxContractBytes = 1500

function utf8(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

function mergeBy<T>(
  base: T[] | undefined,
  patch: T[] | undefined,
  key: (item: T) => string,
  max: number,
  combine: (before: T, after: T) => T = (_before, after) => after,
): T[] | undefined | 'full' {
  if (!patch?.length) return base
  const out = [...(base ?? [])]
  for (const item of patch) {
    const i = out.findIndex((x) => key(x) === key(item))
    if (i >= 0) out[i] = combine(out[i]!, item)
    else out.push(item)
  }
  // Never lose an earlier convention to make room for a new one.
  return out.length > max ? 'full' : out
}

const fold = (value: string) => value.trim().toLowerCase()

// The same fields in a stable order, so two contracts that say the same thing compare equal.
function shape(contract: ClassContract) {
  return JSON.stringify({
    notation: contract.notation,
    constants: contract.constants,
    rounding: contract.rounding,
    methods: contract.methods,
    avoid: contract.avoid,
    essay: contract.essay,
    exam: contract.exam,
  })
}

function same(a: ClassContract | undefined, b: ClassContract | undefined) {
  return !!a && !!b && a.updatedAt === b.updatedAt && shape(a) === shape(b)
}

function sameExam(before: ClassContract['exam'], after: ClassContract['exam']) {
  return (
    before?.sheet === after?.sheet &&
    before?.calculator === after?.calculator &&
    before?.notes === after?.notes &&
    before?.date === after?.date
  )
}

// Exam rules decide what help a sitting permits, so they freeze while one is active.
function lockedExam(data: Subject, exam: ClassContract['exam']): ContractRefusal | undefined {
  if (!activeSitting(data) || sameExam(data.contract?.exam, exam)) return
  return 'Exam rules cannot change during a sitting. Finish or abandon the sitting first.'
}

export function updateContract(
  data: Subject,
  patch: ContractPatch | ContractEdit,
  clock: Clock,
  by: 'learner' | 'teacher',
): { data: Subject; saved?: SavedChange; reason?: ContractRefusal } {
  if (!Object.keys(patch).length) return { data }
  if ('replace' in patch) {
    // Only the learner's Settings form replaces the whole contract, because only there
    // can a removed row mean removed. A teacher proposes one convention at a time, so a
    // replace from a teacher is refused rather than quietly overwriting the class's list.
    if (by !== 'learner') {
      return {
        data,
        reason: 'Only you can replace the class contract. A teacher proposes one convention at a time.',
      }
    }
    const next = patch.replace
    const refusal = lockedExam(data, next.exam)
    if (refusal) return { data, reason: refusal }
    const over = (list: unknown[] | undefined, max: number) => (list?.length ?? 0) > max
    if (
      over(next.notation, contractLimits.notation) ||
      over(next.constants, contractLimits.constants) ||
      over(next.methods, contractLimits.methods) ||
      over(next.avoid, contractLimits.avoid)
    ) {
      return {
        data,
        reason: 'That class contract is full. Remove a convention before adding another.',
      }
    }
    return commit(data, { ...next, updatedAt: clock.now }, by)
  }
  const base = data.contract ?? {}
  const exam = patch.exam ? { ...base.exam, ...patch.exam } : base.exam
  const refusal = lockedExam(data, exam)
  if (refusal) return { data, reason: refusal }
  const notation = mergeBy(base.notation, patch.notation, (n) => fold(n.ours), contractLimits.notation, (before, after) => ({
    ...before,
    ...after,
  }))
  const constants = mergeBy(base.constants, patch.constants, (c) => fold(c.name), contractLimits.constants, (before, after) => ({
    ...before,
    ...after,
  }))
  const methods = mergeBy(base.methods, patch.methods, fold, contractLimits.methods)
  const avoid = mergeBy(base.avoid, patch.avoid, fold, contractLimits.avoid)
  if (notation === 'full' || constants === 'full' || methods === 'full' || avoid === 'full') {
    return {
      data,
      reason: 'That class contract is full. Remove a convention before adding another.',
    }
  }
  const next: ClassContract = {
    ...base,
    notation,
    constants,
    methods,
    avoid,
    rounding: patch.rounding ? { ...base.rounding, ...patch.rounding } : base.rounding,
    essay: patch.essay ? { ...base.essay, ...patch.essay } : base.essay,
    exam,
    updatedAt: clock.now,
  }
  return commit(data, next, by)
}

// One saved change whatever the edit came through: a merged teacher proposal or a
// learner's whole-contract replacement.
function commit(
  data: Subject,
  next: ClassContract,
  by: 'learner' | 'teacher',
): { data: Subject; saved?: SavedChange; reason?: ContractRefusal } {
  const base = data.contract ?? {}
  // A convention the schema cannot hold is refused whole, never half-saved.
  const parsed = classContract.safeParse(next)
  if (!parsed.success) return { data }
  // A patch that changes nothing saves nothing and leaves the timestamp alone.
  if (shape(parsed.data) === shape(base)) return { data }
  const before = data.contract
  const after = parsed.data
  const changed: ContractRefusal = 'The class contract changed since. Check it and try again.'
  return {
    data: { ...data, contract: after },
    saved: {
      kind: 'contract',
      label: by === 'teacher' ? 'Class contract updated' : 'Class contract saved',
      // Undo restores the field's absence as undefined, never by omitting it: callers merge the result.
      undo: (live) => (same(live.contract, after) ? { ...live, contract: before } : live),
      // A contract saved since this change would be clobbered, so Undo says so instead.
      refusal: (live) => (same(live.contract, after) ? undefined : changed),
    },
  }
}

function tidy(draft: TeacherClassContract): TeacherClassContract {
  const out: TeacherClassContract = {}
  if (draft.constants?.length) out.constants = draft.constants
  if (draft.rounding && Object.keys(draft.rounding).length) out.rounding = draft.rounding
  if (draft.notation?.length) out.notation = draft.notation
  if (draft.methods?.length) out.methods = draft.methods
  if (draft.essay && Object.keys(draft.essay).length) out.essay = draft.essay
  if (draft.exam && Object.keys(draft.exam).length) out.exam = draft.exam
  if (draft.avoid?.length) out.avoid = draft.avoid
  return out
}

// Which fields, or parts of them, were left out to fit the host's ceiling.
export type ContractOmission =
  | 'avoid'
  | 'extra methods'
  | 'essay'
  | 'exam'
  | 'extra notation'
  | 'some constants'

export type TeacherContract = {
  sent: TeacherClassContract
  omitted: ContractOmission[]
}

// What the teacher receives each turn: the contract without its timestamp, under
// 1,500 bytes. Drop the least important convention first. Constants and rounding
// are last, because a hint that uses the wrong g is worse than no hint. The cap is
// guaranteed here, not left to the host to reject.
export function contractForTeacher(contract: ClassContract): TeacherContract {
  const omitted: ContractOmission[] = []
  const left = (part: ContractOmission) => {
    if (!omitted.includes(part)) omitted.push(part)
  }
  const sent = tidy({
    constants: contract.constants,
    rounding: contract.rounding,
    notation: contract.notation,
    methods: contract.methods,
    essay: contract.essay,
    exam: contract.exam,
    avoid: contract.avoid,
  })
  const fits = () => utf8(sent) <= maxContractBytes
  if (fits()) return { sent, omitted }
  // 1. What the class asks learners to avoid.
  if (sent.avoid?.length) {
    delete sent.avoid
    left('avoid')
    if (fits()) return { sent, omitted }
  }
  // 2. Methods beyond the six a hint can use.
  if (sent.methods && sent.methods.length > 6) {
    sent.methods = sent.methods.slice(0, 6)
    left('extra methods')
    if (fits()) return { sent, omitted }
  }
  // 3. How essays are written and what the exam allows.
  let droppedStudy = false
  if (sent.essay) {
    delete sent.essay
    left('essay')
    droppedStudy = true
  }
  if (sent.exam) {
    delete sent.exam
    left('exam')
    droppedStudy = true
  }
  if (droppedStudy && fits()) return { sent, omitted }
  // 4. Notation beyond the twelve the teacher keeps in view, then down to none.
  // Long entries can overflow even at twelve or fewer, so notation always gives way
  // before constants do.
  if (sent.notation?.length) {
    const notation = sent.notation
    left('extra notation')
    for (const keep of [12, 8, 4, 2, 0].filter((k) => k < notation.length)) {
      if (keep) sent.notation = notation.slice(0, keep)
      else delete sent.notation
      if (fits()) return { sent, omitted }
    }
  }
  // 5. The method list gives way before the class's own constants do, so a hint
  // still gets g right even when it has lost the preferred method.
  if (sent.methods?.length) {
    const methods = sent.methods
    for (const keep of [3, 0]) {
      if (keep) sent.methods = methods.slice(0, keep)
      else delete sent.methods
      left('extra methods')
      if (fits()) return { sent, omitted }
    }
  }
  // 6. Constants from the end, which no hint may get wrong but which cannot all fit.
  if (sent.constants?.length) {
    const constants = sent.constants
    left('some constants')
    for (let keep = constants.length - 1; keep >= 0; keep--) {
      if (keep) sent.constants = constants.slice(0, keep)
      else delete sent.constants
      if (fits()) return { sent, omitted }
    }
  }
  return { sent: {}, omitted }
}

// One plain list for the disclosure: what a message actually carries.
export function contractSummary(contract: ClassContract | undefined): string {
  if (!contract) return ''
  const parts: string[] = []
  const notation = contract.notation?.slice(0, 3) ?? []
  if (notation.length) parts.push('Notation ' + notation.map((n) => n.ours).join(', '))
  const constants = contract.constants?.slice(0, 3) ?? []
  if (constants.length) {
    parts.push(constants.map((c) => `${c.name} = ${c.value}${c.unit ? ' ' + c.unit : ''}`).join(', '))
  }
  const { sigFigs, decimals } = contract.rounding ?? {}
  if (sigFigs !== undefined) parts.push(`${sigFigs} significant figure${sigFigs === 1 ? '' : 's'}`)
  if (decimals !== undefined) parts.push(`${decimals} decimal place${decimals === 1 ? '' : 's'}`)
  const methods = contract.methods?.slice(0, 2) ?? []
  if (methods.length) parts.push('Prefers ' + methods.join(' and '))
  const avoid = contract.avoid?.slice(0, 2) ?? []
  if (avoid.length) parts.push('Avoids ' + avoid.join(' and '))
  const essay = contract.essay ?? {}
  if (essay.frame) parts.push(`${essay.frame} essays`)
  if (essay.citationStyle) parts.push(`${essay.citationStyle} citations`)
  const exam = contract.exam ?? {}
  if (exam.sheet) parts.push(`Exam sheet: ${exam.sheet}`)
  if (exam.calculator === true) parts.push('calculator allowed')
  if (exam.calculator === false) parts.push('no calculator')
  // Count code points, so a character outside the BMP is never split in half.
  const text = parts.join('; ')
  const points = [...text]
  return points.length <= 240 ? text : points.slice(0, 239).join('').trimEnd() + '…'
}
