import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { contractForTeacher, contractSummary } from '../app'
import { contractLimits, isCalendarDay, type ClassContract } from '../contracts'

// What the learner can change. The timestamp is bookkeeping, so the form never shows it.
type Editable = Omit<ClassContract, 'updatedAt'>

// The calculator is three states, not two: the class may allow it, forbid it, or
// never have said. An absent value must stay distinguishable from a false one.
type Calculator = boolean | undefined

type NotationRow = { id: number; ours: string; means: string; textbook: string }
type ConstantRow = { id: number; name: string; value: string; unit: string }
type ListRow = { id: number; text: string }

type Draft = {
  notation: NotationRow[]
  constants: ConstantRow[]
  sigFigs: string
  decimals: string
  methods: ListRow[]
  avoid: ListRow[]
  essayFrame: string
  essayCitation: string
  examSheet: string
  calculator: Calculator
  examNotes: string
  examDate: string
}

// What the room reports back: a refusal word for word, or whether anything was kept.
export type ContractSaveOutcome = { refusal?: string; changed: boolean }

let serial = 0
const nextId = () => ++serial

const fold = (value: string) => value.trim().toLowerCase()

// A blank row is not a convention yet, so it is dropped on save. Every field that
// has text is trimmed exactly as the contract stores it.
function clean(draft: Draft): Editable {
  const notation = draft.notation
    .map((row) => ({ ours: row.ours.trim(), means: row.means.trim(), textbook: row.textbook.trim() }))
    .filter((row) => row.ours || row.means || row.textbook)
    .map((row) => ({ ours: row.ours, means: row.means, ...(row.textbook ? { textbook: row.textbook } : {}) }))
  const constants = draft.constants
    .map((row) => ({ name: row.name.trim(), value: row.value.trim(), unit: row.unit.trim() }))
    .filter((row) => row.name || row.value || row.unit)
    .map((row) => ({ name: row.name, value: row.value, ...(row.unit ? { unit: row.unit } : {}) }))
  const methods = draft.methods.map((row) => row.text.trim()).filter(Boolean)
  const avoid = draft.avoid.map((row) => row.text.trim()).filter(Boolean)
  const sigFigs = whole(draft.sigFigs)
  const decimals = whole(draft.decimals)
  const rounding = {
    ...(sigFigs === undefined ? {} : { sigFigs }),
    ...(decimals === undefined ? {} : { decimals }),
  }
  const essay = {
    ...(draft.essayFrame.trim() ? { frame: draft.essayFrame.trim() } : {}),
    ...(draft.essayCitation.trim() ? { citationStyle: draft.essayCitation.trim() } : {}),
  }
  const exam = {
    ...(draft.examSheet.trim() ? { sheet: draft.examSheet.trim() } : {}),
    ...(draft.calculator === undefined ? {} : { calculator: draft.calculator }),
    ...(draft.examNotes.trim() ? { notes: draft.examNotes.trim() } : {}),
    ...(draft.examDate.trim() ? { date: draft.examDate.trim() } : {}),
  }
  return {
    ...(notation.length ? { notation } : {}),
    ...(constants.length ? { constants } : {}),
    ...(Object.keys(rounding).length ? { rounding } : {}),
    ...(methods.length ? { methods } : {}),
    ...(avoid.length ? { avoid } : {}),
    ...(Object.keys(essay).length ? { essay } : {}),
    ...(Object.keys(exam).length ? { exam } : {}),
  }
}

function whole(text: string): number | undefined {
  const value = text.trim()
  return /^\d+$/.test(value) ? Number(value) : undefined
}

function draftOf(contract: ClassContract | undefined, id: () => number): Draft {
  return {
    notation: (contract?.notation ?? []).map((row) => ({
      id: id(),
      ours: row.ours,
      means: row.means,
      textbook: row.textbook ?? '',
    })),
    constants: (contract?.constants ?? []).map((row) => ({
      id: id(),
      name: row.name,
      value: row.value,
      unit: row.unit ?? '',
    })),
    sigFigs: contract?.rounding?.sigFigs?.toString() ?? '',
    decimals: contract?.rounding?.decimals?.toString() ?? '',
    methods: (contract?.methods ?? []).map((text) => ({ id: id(), text })),
    avoid: (contract?.avoid ?? []).map((text) => ({ id: id(), text })),
    essayFrame: contract?.essay?.frame ?? '',
    essayCitation: contract?.essay?.citationStyle ?? '',
    examSheet: contract?.exam?.sheet ?? '',
    calculator: contract?.exam?.calculator,
    examNotes: contract?.exam?.notes ?? '',
    examDate: contract?.exam?.date ?? '',
  }
}

function roundingProblem(text: string, min: number, max: number) {
  const value = text.trim()
  if (!value) return ''
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    return `Use a whole number from ${min} to ${max}.`
  }
  return ''
}

// How many rows share each non-blank key, so a repeated convention can be named.
function counts(keys: string[]) {
  const found = new Map<string, number>()
  for (const raw of keys) {
    const key = fold(raw)
    if (!key) continue
    found.set(key, (found.get(key) ?? 0) + 1)
  }
  return found
}

// Everything that would make the schema refuse the whole contract, named per field so
// the error sits beside the box that needs it. The inputs carry the same lengths as
// maxLength, so no text can arrive here longer than the schema allows.
function problemsOf(draft: Draft): Record<string, string> {
  const found: Record<string, string> = {}
  for (const row of draft.notation) {
    const ours = row.ours.trim()
    const means = row.means.trim()
    const textbook = row.textbook.trim()
    if (!ours && !means && !textbook) continue
    if (!ours) found[`n${row.id}ours`] = 'Give this notation a symbol.'
    if (!means) found[`n${row.id}means`] = ours ? `Say what ${ours} means.` : 'Say what this notation means.'
  }
  for (const row of draft.constants) {
    const name = row.name.trim()
    const value = row.value.trim()
    const unit = row.unit.trim()
    if (!name && !value && !unit) continue
    if (!name) found[`c${row.id}name`] = 'Give this constant a name.'
    if (!value) found[`c${row.id}value`] = name ? `Give ${name} a value.` : 'Give this constant a value.'
  }
  const symbols = counts(draft.notation.map((row) => row.ours))
  for (const row of draft.notation) {
    const key = fold(row.ours)
    if (key && (symbols.get(key) ?? 0) > 1) found[`n${row.id}ours`] = 'This notation is used more than once.'
  }
  const names = counts(draft.constants.map((row) => row.name))
  for (const row of draft.constants) {
    const key = fold(row.name)
    if (key && (names.get(key) ?? 0) > 1) found[`c${row.id}name`] = 'This name is used more than once.'
  }
  const sig = roundingProblem(draft.sigFigs, contractLimits.sigFigsMin, contractLimits.sigFigsMax)
  if (sig) found.sigFigs = sig
  const dec = roundingProblem(draft.decimals, contractLimits.decimalsMin, contractLimits.decimalsMax)
  if (dec) found.decimals = dec
  const date = draft.examDate.trim()
  if (date && !isCalendarDay(date)) found.examDate = 'Use a real date like 2026-12-20.'
  return found
}

function Field({
  label,
  value,
  set,
  maxLength,
  problem,
  number,
  min,
  max,
  placeholder,
}: {
  label: string
  value: string
  set: (value: string) => void
  maxLength?: number
  problem?: string
  number?: boolean
  min?: number
  max?: number
  placeholder?: string
}) {
  const id = useId()
  return (
    <div className="contract-field">
      <label htmlFor={id}>
        <span>{label}</span>
        <input
          id={id}
          type={number ? 'number' : undefined}
          inputMode={number ? 'numeric' : undefined}
          min={min}
          max={max}
          value={value}
          maxLength={number ? undefined : maxLength}
          placeholder={placeholder}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? id + '-error' : undefined}
          onChange={(event) => set(event.target.value)}
        />
      </label>
      {problem && (
        <small className="settings-field-error" id={id + '-error'}>
          {problem}
        </small>
      )}
    </div>
  )
}

function AddRow({
  label,
  cap,
  max,
  add,
  first,
}: {
  label: string
  cap: number
  max: number
  add: () => void
  first?: RefObject<HTMLButtonElement | null>
}) {
  return (
    <div className="settings-changes">
      <button type="button" className="outline settings-add" ref={first} disabled={cap >= max} onClick={add}>
        {label}
      </button>
      {cap >= max && <small className="settings-cap">At {max} of {max}. Remove one to add another.</small>}
    </div>
  )
}

function Remove({ label, remove }: { label: string; remove: () => void }) {
  return (
    <button type="button" className="icon settings-remove" aria-label={label} onClick={remove}>
      ×
    </button>
  )
}

export function ContractSettings({
  contract,
  save,
  announce,
  setDirty,
  confirming,
  keepEditing,
  discard,
}: {
  contract?: ClassContract
  save: (contract: Editable) => ContractSaveOutcome
  announce: (message: string) => void
  setDirty: (dirty: boolean) => void
  confirming: boolean
  keepEditing: () => void
  discard: () => void
}) {
  const [draft, setDraft] = useState(() => draftOf(contract, nextId))
  const [changedUnderneath, setChangedUnderneath] = useState(false)
  const first = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const lastContract = useRef(contract)
  const beforeConfirm = useRef<HTMLElement | null>(null)
  // The boxes follow the saved contract only while the learner has nothing unsaved.
  // A change from elsewhere (a teacher proposal, another window) must never type over
  // work in progress; it says so instead.
  useEffect(() => {
    const previous = lastContract.current
    lastContract.current = contract
    const before = JSON.stringify(previous ? clean(draftOf(previous, () => 0)) : {})
    const next = JSON.stringify(contract ? clean(draftOf(contract, () => 0)) : {})
    if (before === next) return
    const edited = JSON.stringify(clean(draftRef.current)) !== before
    const matchesNext = JSON.stringify(clean(draftRef.current)) === next
    if (edited && !matchesNext) {
      setChangedUnderneath(true)
      return
    }
    setDraft(draftOf(contract, nextId))
    setChangedUnderneath(false)
  }, [contract])
  useEffect(() => {
    if (!confirming) return
    // Whatever held focus when the question appeared is where the learner returns.
    beforeConfirm.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    keep.current?.focus()
  }, [confirming])
  const desired = clean(draft)
  const saved = contract ? clean(draftOf(contract, () => 0)) : {}
  const dirty = JSON.stringify(desired) !== JSON.stringify(saved)
  useEffect(() => {
    setDirty(dirty)
  }, [dirty, setDirty])
  const problems = problemsOf(draft)
  const invalid = Object.keys(problems).length > 0
  const dispatched = contract ? contractForTeacher(contract) : undefined
  const summary = contractSummary(dispatched?.sent)
  // A saved contract that carries nothing is not the same as no contract, and a copy
  // that dropped fields must name them rather than say "some of it".
  const disclosure = contract
    ? (summary || 'Nothing of this contract fits what the teacher receives.') +
      (dispatched?.omitted.length ? ' Left out to fit: ' + dispatched.omitted.join(', ') + '.' : '')
    : 'Nothing saved yet.'
  const calculatorName = useId()

  function change(mutate: (draft: Draft) => Draft) {
    setDraft((current) => mutate(current))
  }
  function resume() {
    keepEditing()
    const target = beforeConfirm.current
    if (target && target !== document.body && target.isConnected && !target.matches(':disabled')) target.focus()
    else if (first.current && !first.current.disabled) first.current.focus()
    else heading.current?.focus()
  }
  function submit() {
    if (!dirty || invalid) return
    const outcome = save(desired)
    if (outcome.refusal) {
      announce(outcome.refusal)
      return
    }
    setChangedUnderneath(false)
    if (!outcome.changed) {
      announce('Nothing changed.')
      return
    }
    announce('Class contract saved. Undo is in History.')
    heading.current?.focus()
  }

  return (
    <section aria-labelledby="settings-contract">
      <h3 id="settings-contract" ref={heading} tabIndex={-1}>
        Class contract
      </h3>
      <p>How this class wants work written. The teacher follows it; nothing here changes your progress.</p>
      <p className="settings-state">{disclosure}</p>
      {changedUnderneath && (
        <p className="settings-changed" role="status">
          The saved contract changed. Your edits are still here.
        </p>
      )}

      <fieldset className="settings-group">
        <legend>Notation</legend>
        {draft.notation.map((row, index) => (
          <div
            className="settings-row settings-row-notation"
            key={row.id}
            role="group"
            aria-label={'Notation ' + (index + 1)}
          >
            <Field
              label="Notation"
              value={row.ours}
              maxLength={contractLimits.symbol}
              problem={problems[`n${row.id}ours`]}
              set={(ours) => change((d) => ({ ...d, notation: d.notation.map((r) => (r.id === row.id ? { ...r, ours } : r)) }))}
            />
            <Field
              label="Means"
              value={row.means}
              maxLength={contractLimits.meaning}
              problem={problems[`n${row.id}means`]}
              set={(means) => change((d) => ({ ...d, notation: d.notation.map((r) => (r.id === row.id ? { ...r, means } : r)) }))}
            />
            <Field
              label="Textbook"
              value={row.textbook}
              maxLength={contractLimits.textbook}
              set={(textbook) =>
                change((d) => ({ ...d, notation: d.notation.map((r) => (r.id === row.id ? { ...r, textbook } : r)) }))
              }
            />
            <Remove
              label={'Remove notation' + (row.ours.trim() ? ' ' + row.ours.trim() : '')}
              remove={() => change((d) => ({ ...d, notation: d.notation.filter((r) => r.id !== row.id) }))}
            />
          </div>
        ))}
        <AddRow
          label="Add notation"
          cap={draft.notation.length}
          max={contractLimits.notation}
          first={first}
          add={() =>
            change((d) => ({
              ...d,
              notation: [...d.notation, { id: nextId(), ours: '', means: '', textbook: '' }],
            }))
          }
        />
      </fieldset>

      <fieldset className="settings-group">
        <legend>Constants</legend>
        {draft.constants.map((row, index) => (
          <div
            className="settings-row settings-row-constant"
            key={row.id}
            role="group"
            aria-label={'Constant ' + (index + 1)}
          >
            <Field
              label="Constant"
              value={row.name}
              maxLength={contractLimits.constantName}
              problem={problems[`c${row.id}name`]}
              set={(name) => change((d) => ({ ...d, constants: d.constants.map((r) => (r.id === row.id ? { ...r, name } : r)) }))}
            />
            <Field
              label="Value"
              value={row.value}
              maxLength={contractLimits.constantValue}
              problem={problems[`c${row.id}value`]}
              set={(value) => change((d) => ({ ...d, constants: d.constants.map((r) => (r.id === row.id ? { ...r, value } : r)) }))}
            />
            <Field
              label="Unit"
              value={row.unit}
              maxLength={contractLimits.constantUnit}
              set={(unit) => change((d) => ({ ...d, constants: d.constants.map((r) => (r.id === row.id ? { ...r, unit } : r)) }))}
            />
            <Remove
              label={'Remove constant' + (row.name.trim() ? ' ' + row.name.trim() : '')}
              remove={() => change((d) => ({ ...d, constants: d.constants.filter((r) => r.id !== row.id) }))}
            />
          </div>
        ))}
        <AddRow
          label="Add constant"
          cap={draft.constants.length}
          max={contractLimits.constants}
          add={() =>
            change((d) => ({
              ...d,
              constants: [...d.constants, { id: nextId(), name: '', value: '', unit: '' }],
            }))
          }
        />
      </fieldset>

      <fieldset className="settings-group">
        <legend>Rounding</legend>
        <div className="settings-row settings-row-rounding">
          <Field
            label="Significant figures"
            value={draft.sigFigs}
            number
            min={contractLimits.sigFigsMin}
            max={contractLimits.sigFigsMax}
            problem={problems.sigFigs}
            set={(sigFigs) => change((d) => ({ ...d, sigFigs }))}
          />
          <Field
            label="Decimal places"
            value={draft.decimals}
            number
            min={contractLimits.decimalsMin}
            max={contractLimits.decimalsMax}
            problem={problems.decimals}
            set={(decimals) => change((d) => ({ ...d, decimals }))}
          />
        </div>
      </fieldset>

      <fieldset className="settings-group">
        <legend>Methods</legend>
        {draft.methods.map((row, index) => (
          <div className="settings-row settings-row-list" key={row.id} role="group" aria-label={'Method ' + (index + 1)}>
            <Field
              label="Method"
              value={row.text}
              maxLength={contractLimits.text}
              set={(text) => change((d) => ({ ...d, methods: d.methods.map((r) => (r.id === row.id ? { ...r, text } : r)) }))}
            />
            <Remove
              label={'Remove method' + (row.text.trim() ? ' ' + row.text.trim() : '')}
              remove={() => change((d) => ({ ...d, methods: d.methods.filter((r) => r.id !== row.id) }))}
            />
          </div>
        ))}
        <AddRow
          label="Add method"
          cap={draft.methods.length}
          max={contractLimits.methods}
          add={() => change((d) => ({ ...d, methods: [...d.methods, { id: nextId(), text: '' }] }))}
        />
      </fieldset>

      <details className="settings-group">
        <summary>Essay</summary>
        <div className="settings-row settings-row-text">
          <Field
            label="Essay frame"
            value={draft.essayFrame}
            maxLength={contractLimits.text}
            set={(essayFrame) => change((d) => ({ ...d, essayFrame }))}
          />
          <Field
            label="Citation style"
            value={draft.essayCitation}
            maxLength={contractLimits.text}
            set={(essayCitation) => change((d) => ({ ...d, essayCitation }))}
          />
        </div>
      </details>

      <details className="settings-group">
        <summary>Exam</summary>
        <div className="settings-row settings-row-text">
          <Field
            label="Exam sheet"
            value={draft.examSheet}
            maxLength={contractLimits.text}
            set={(examSheet) => change((d) => ({ ...d, examSheet }))}
          />
        </div>
        <div className="settings-row settings-row-text">
          <Field
            label="Exam date"
            value={draft.examDate}
            maxLength={10}
            placeholder="YYYY-MM-DD"
            problem={problems.examDate}
            set={(examDate) => change((d) => ({ ...d, examDate }))}
          />
        </div>
        <div className="settings-choice" role="radiogroup" aria-label="Calculator">
          <span className="settings-choice-label">Calculator</span>
          {(
            [
              ['Not set', undefined],
              ['Allowed', true],
              ['Not allowed', false],
            ] as const
          ).map(([label, value]) => (
            <label className="settings-radio" key={label}>
              <input
                type="radio"
                name={calculatorName}
                checked={draft.calculator === value}
                onChange={() => change((d) => ({ ...d, calculator: value }))}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <div className="settings-row settings-row-text">
          <Field
            label="Notes"
            value={draft.examNotes}
            maxLength={contractLimits.examNotes}
            set={(examNotes) => change((d) => ({ ...d, examNotes }))}
          />
        </div>
      </details>

      <details className="settings-group">
        <summary>Avoid</summary>
        {draft.avoid.map((row, index) => (
          <div className="settings-row settings-row-list" key={row.id} role="group" aria-label={'Avoid ' + (index + 1)}>
            <Field
              label="Avoid"
              value={row.text}
              maxLength={contractLimits.text}
              set={(text) => change((d) => ({ ...d, avoid: d.avoid.map((r) => (r.id === row.id ? { ...r, text } : r)) }))}
            />
            <Remove
              label={'Remove avoid' + (row.text.trim() ? ' ' + row.text.trim() : '')}
              remove={() => change((d) => ({ ...d, avoid: d.avoid.filter((r) => r.id !== row.id) }))}
            />
          </div>
        ))}
        <AddRow
          label="Add avoid"
          cap={draft.avoid.length}
          max={contractLimits.avoid}
          add={() => change((d) => ({ ...d, avoid: [...d.avoid, { id: nextId(), text: '' }] }))}
        />
      </details>

      {confirming && (
        <div className="settings-warning" role="alert">
          <p>Discard contract changes?</p>
          <div className="study-line">
            <button type="button" className="outline" ref={keep} onClick={resume}>
              Keep editing
            </button>
            <button type="button" className="primary" onClick={discard}>
              Discard
            </button>
          </div>
        </div>
      )}

      <div className="study-line">
        <button type="button" className="primary" disabled={!dirty || invalid} onClick={submit}>
          Save contract
        </button>
      </div>
    </section>
  )
}
