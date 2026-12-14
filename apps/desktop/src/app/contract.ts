import { classContract, type ClassContract, type Subject, type TeacherClassContract } from '../contracts'

// The class's conventions are small, so they change one item at a time and merge
// by their own name. The same field names are the ones the teacher reads.
export type ContractPatch = Partial<Omit<ClassContract, 'updatedAt'>>

// Shaped like app/memory.ts SavedChange. Declared here so guidance can read the
// teacher's copy without importing memory, which would close a module cycle.
export type ContractSave = {
  kind: 'contract'
  label: string
  undo?: (data: Subject) => Subject
}

// Only the timestamp is needed, so any caller's Clock fits.
type Clock = { now: number }

const teacherBytes = 1500

function utf8(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).length
}

function mergeBy<T>(
  base: T[] | undefined,
  patch: T[] | undefined,
  key: (item: T) => string,
  max: number,
  combine: (before: T, after: T) => T = (_before, after) => after,
) {
  if (!patch?.length) return base
  const out = [...(base ?? [])]
  for (const item of patch) {
    const i = out.findIndex((x) => key(x) === key(item))
    if (i >= 0) out[i] = combine(out[i]!, item)
    else out.push(item)
  }
  return out.slice(-max)
}

const fold = (value: string) => value.trim().toLowerCase()

export function updateContract(
  data: Subject,
  patch: ContractPatch,
  clock: Clock,
  by: 'learner' | 'teacher',
): { data: Subject; saved?: ContractSave } {
  if (!Object.keys(patch).length) return { data }
  const base = data.contract ?? {}
  const next = {
    ...base,
    notation: mergeBy(base.notation, patch.notation, (n) => fold(n.ours), 24, (before, after) => ({
      ...before,
      ...after,
    })),
    constants: mergeBy(base.constants, patch.constants, (c) => fold(c.name), 24, (before, after) => ({
      ...before,
      ...after,
    })),
    methods: mergeBy(base.methods, patch.methods, fold, 12),
    avoid: mergeBy(base.avoid, patch.avoid, fold, 12),
    rounding: patch.rounding ? { ...base.rounding, ...patch.rounding } : base.rounding,
    essay: patch.essay ? { ...base.essay, ...patch.essay } : base.essay,
    exam: patch.exam ? { ...base.exam, ...patch.exam } : base.exam,
    updatedAt: clock.now,
  }
  // A convention the schema cannot hold is refused whole, never half-saved.
  const parsed = classContract.safeParse(next)
  if (!parsed.success) return { data }
  const before = data.contract
  return {
    data: { ...data, contract: parsed.data },
    saved: {
      kind: 'contract',
      label: by === 'teacher' ? 'Class contract updated' : 'Class contract saved',
      // Restore the field's absence as undefined, never by omitting it: callers merge the result.
      undo: (live) => ({ ...live, contract: before }),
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
  if (draft.avoid?.length) out.avoid = draft.avoid
  return out
}

// What the teacher receives each turn: the contract without its timestamp, under
// 1,500 bytes. Drop the least important convention first; constants and rounding
// never go, because a hint that uses the wrong g is worse than no hint.
export function contractForTeacher(contract: ClassContract): TeacherClassContract {
  const notation = contract.notation ?? []
  const methods = contract.methods ?? []
  const base: TeacherClassContract = { constants: contract.constants, rounding: contract.rounding }
  const variants: TeacherClassContract[] = [
    { ...base, notation, methods, essay: contract.essay, avoid: contract.avoid },
    { ...base, notation, methods, essay: contract.essay },
    { ...base, notation, methods: methods.slice(0, 6), essay: contract.essay },
    { ...base, notation, methods: methods.slice(0, 6) },
    { ...base, notation: notation.slice(0, 12), methods: methods.slice(0, 6) },
    { ...base, notation: notation.slice(0, 8), methods: methods.slice(0, 6) },
    { ...base, notation: notation.slice(0, 4), methods: methods.slice(0, 6) },
    { ...base, notation: notation.slice(0, 2), methods: methods.slice(0, 6) },
    { ...base, methods: methods.slice(0, 6) },
    { ...base, methods: methods.slice(0, 3) },
    { ...base },
  ]
  for (const variant of variants) {
    const sent = tidy(variant)
    if (utf8(sent) <= teacherBytes) return sent
  }
  return tidy(variants[variants.length - 1]!)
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
  const text = parts.join('; ')
  return text.length <= 240 ? text : text.slice(0, 239).trimEnd() + '…'
}
