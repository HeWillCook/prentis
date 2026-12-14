import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { contractForTeacher, contractSummary } from '../app'
import type { ClassContract } from '../contracts'

// What the learner can change. The timestamp is bookkeeping, so the form never shows it.
type Editable = Omit<ClassContract, 'updatedAt'>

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
  calculator: boolean
  examNotes: string
}

const limits = { notation: 24, constants: 24, methods: 12, avoid: 12 }
const constantName = 10
const constantValue = 10
const constantUnit = 6

let serial = 0
const nextId = () => ++serial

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
    ...(draft.calculator ? { calculator: true } : {}),
    ...(draft.examNotes.trim() ? { notes: draft.examNotes.trim() } : {}),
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
    calculator: contract?.exam?.calculator === true,
    examNotes: contract?.exam?.notes ?? '',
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

// Everything that would make the schema refuse the whole contract, named per field so
// the error sits beside the box that needs it.
function problemsOf(draft: Draft): Record<string, string> {
  const found: Record<string, string> = {}
  for (const row of draft.notation) {
    const ours = row.ours.trim()
    const means = row.means.trim()
    const textbook = row.textbook.trim()
    if (!ours && !means && !textbook) continue
    if (!ours) found[`n${row.id}ours`] = 'Give this notation a symbol.'
    else if (ours.length > 24) found[`n${row.id}ours`] = 'Keep the notation to 24 characters.'
    if (!means) found[`n${row.id}means`] = ours ? `Say what ${ours} means.` : 'Say what this notation means.'
    else if (means.length > 60) found[`n${row.id}means`] = 'Keep the meaning to 60 characters.'
    if (textbook.length > 60) found[`n${row.id}textbook`] = 'Keep the textbook form to 60 characters.'
  }
  for (const row of draft.constants) {
    const name = row.name.trim()
    const value = row.value.trim()
    const unit = row.unit.trim()
    if (!name && !value && !unit) continue
    if (!name) found[`c${row.id}name`] = 'Give this constant a name.'
    else if (name.length > constantName) found[`c${row.id}name`] = 'Keep the name to 10 characters.'
    if (!value) found[`c${row.id}value`] = name ? `Give ${name} a value.` : 'Give this constant a value.'
    else if (value.length > constantValue) found[`c${row.id}value`] = 'Keep the value to 10 characters.'
    if (unit.length > constantUnit) found[`c${row.id}unit`] = 'Keep the unit to 6 characters.'
  }
  for (const row of [...draft.methods, ...draft.avoid]) {
    if (row.text.trim().length > 60) found[`l${row.id}`] = 'Keep this to 60 characters.'
  }
  const sig = roundingProblem(draft.sigFigs, 1, 8)
  if (sig) found.sigFigs = sig
  const dec = roundingProblem(draft.decimals, 0, 8)
  if (dec) found.decimals = dec
  if (draft.essayFrame.trim().length > 60) found.essayFrame = 'Keep the frame to 60 characters.'
  if (draft.essayCitation.trim().length > 60) found.essayCitation = 'Keep the citation style to 60 characters.'
  if (draft.examSheet.trim().length > 60) found.examSheet = 'Keep the exam sheet to 60 characters.'
  if (draft.examNotes.trim().length > 120) found.examNotes = 'Keep the notes to 120 characters.'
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
  save: (contract: Editable) => string | undefined
  announce: (message: string) => void
  setDirty: (dirty: boolean) => void
  confirming: boolean
  keepEditing: () => void
  discard: () => void
}) {
  const [draft, setDraft] = useState(() => draftOf(contract, nextId))
  const first = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  // A save from anywhere (teacher proposal included) must show in the boxes, never
  // leave the panel editing a contract the subject no longer has.
  useEffect(() => {
    setDraft(draftOf(contract, nextId))
  }, [contract])
  useEffect(() => {
    if (confirming) keep.current?.focus()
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

  function change(mutate: (draft: Draft) => Draft) {
    setDraft((current) => mutate(current))
  }
  function submit() {
    if (!dirty || invalid) return
    const refusal = save(desired)
    if (refusal) {
      announce(refusal)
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
      <p className="settings-state">
        {summary ? summary + (dispatched?.omitted.length ? ' (some of it was left out to fit)' : '') : 'Nothing saved yet.'}
      </p>

      <fieldset className="settings-group">
        <legend>Notation</legend>
        {draft.notation.map((row) => (
          <div className="settings-row settings-row-notation" key={row.id}>
            <Field
              label="Notation"
              value={row.ours}
              maxLength={24}
              problem={problems[`n${row.id}ours`]}
              set={(ours) => change((d) => ({ ...d, notation: d.notation.map((r) => (r.id === row.id ? { ...r, ours } : r)) }))}
            />
            <Field
              label="Means"
              value={row.means}
              maxLength={60}
              problem={problems[`n${row.id}means`]}
              set={(means) => change((d) => ({ ...d, notation: d.notation.map((r) => (r.id === row.id ? { ...r, means } : r)) }))}
            />
            <Field
              label="Textbook"
              value={row.textbook}
              maxLength={60}
              problem={problems[`n${row.id}textbook`]}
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
          max={limits.notation}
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
        {draft.constants.map((row) => (
          <div className="settings-row settings-row-constant" key={row.id}>
            <Field
              label="Constant"
              value={row.name}
              maxLength={constantName}
              problem={problems[`c${row.id}name`]}
              set={(name) => change((d) => ({ ...d, constants: d.constants.map((r) => (r.id === row.id ? { ...r, name } : r)) }))}
            />
            <Field
              label="Value"
              value={row.value}
              maxLength={constantValue}
              problem={problems[`c${row.id}value`]}
              set={(value) => change((d) => ({ ...d, constants: d.constants.map((r) => (r.id === row.id ? { ...r, value } : r)) }))}
            />
            <Field
              label="Unit"
              value={row.unit}
              maxLength={constantUnit}
              problem={problems[`c${row.id}unit`]}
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
          max={limits.constants}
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
            min={1}
            max={8}
            problem={problems.sigFigs}
            set={(sigFigs) => change((d) => ({ ...d, sigFigs }))}
          />
          <Field
            label="Decimal places"
            value={draft.decimals}
            number
            min={0}
            max={8}
            problem={problems.decimals}
            set={(decimals) => change((d) => ({ ...d, decimals }))}
          />
        </div>
      </fieldset>

      <fieldset className="settings-group">
        <legend>Methods</legend>
        {draft.methods.map((row) => (
          <div className="settings-row settings-row-list" key={row.id}>
            <Field
              label="Method"
              value={row.text}
              maxLength={60}
              problem={problems[`l${row.id}`]}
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
          max={limits.methods}
          add={() => change((d) => ({ ...d, methods: [...d.methods, { id: nextId(), text: '' }] }))}
        />
      </fieldset>

      <details className="settings-group">
        <summary>Essay</summary>
        <div className="settings-row settings-row-text">
          <Field
            label="Essay frame"
            value={draft.essayFrame}
            maxLength={60}
            problem={problems.essayFrame}
            set={(essayFrame) => change((d) => ({ ...d, essayFrame }))}
          />
          <Field
            label="Citation style"
            value={draft.essayCitation}
            maxLength={60}
            problem={problems.essayCitation}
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
            maxLength={60}
            problem={problems.examSheet}
            set={(examSheet) => change((d) => ({ ...d, examSheet }))}
          />
        </div>
        <label className="contract-field settings-check">
          <input
            type="checkbox"
            checked={draft.calculator}
            onChange={(event) => change((d) => ({ ...d, calculator: event.target.checked }))}
          />
          <span>Calculator allowed</span>
        </label>
        <div className="settings-row settings-row-text">
          <Field
            label="Notes"
            value={draft.examNotes}
            maxLength={120}
            problem={problems.examNotes}
            set={(examNotes) => change((d) => ({ ...d, examNotes }))}
          />
        </div>
      </details>

      <details className="settings-group">
        <summary>Avoid</summary>
        {draft.avoid.map((row) => (
          <div className="settings-row settings-row-list" key={row.id}>
            <Field
              label="Avoid"
              value={row.text}
              maxLength={60}
              problem={problems[`l${row.id}`]}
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
          max={limits.avoid}
          add={() => change((d) => ({ ...d, avoid: [...d.avoid, { id: nextId(), text: '' }] }))}
        />
      </details>

      {confirming && (
        <div className="settings-warning" role="alert">
          <p>Discard contract changes?</p>
          <div className="study-line">
            <button
              type="button"
              className="outline"
              ref={keep}
              onClick={() => {
                keepEditing()
                const target = first.current
                if (target && !target.disabled) target.focus()
                else heading.current?.focus()
              }}
            >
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
