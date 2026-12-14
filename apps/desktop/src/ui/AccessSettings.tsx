import { useEffect, useId, useRef, useState } from 'react'
import { accessChoice, accessData, accessDefaults, type Access } from '../app'
import './access.css'

type Draft = Required<Access>

function draftOf(access: Access | undefined): Draft {
  return { ...accessDefaults, ...accessChoice(access) }
}

function sameChoice(a: Access | undefined, b: Access | undefined) {
  return JSON.stringify(accessChoice(a) ?? {}) === JSON.stringify(accessChoice(b) ?? {})
}

function Choice<T extends string>({
  legend,
  options,
  value,
  set,
  description,
}: {
  legend: string
  options: readonly (readonly [T, string])[]
  value: T
  set: (value: T) => void
  description?: string
}) {
  const name = useId()
  return (
    <fieldset className="settings-group">
      <legend>{legend}</legend>
      <div className="settings-choice">
        {options.map(([choice, label]) => (
          <label className="settings-radio" key={choice}>
            <input type="radio" name={name} checked={value === choice} onChange={() => set(choice)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      {description && <small className="access-hint">{description}</small>}
    </fieldset>
  )
}

// One section of the subject's Settings panel. It changes only this subject's desk, never
// the teacher request, so it is local like the class contract and Undo lives in History.
export function AccessSettings({
  access,
  save,
  announce,
}: {
  access?: Access
  save: (access: Access | undefined) => boolean
  announce: (message: string) => void
}) {
  const [draft, setDraft] = useState(() => draftOf(access))
  const heading = useRef<HTMLHeadingElement>(null)
  // The boxes follow the saved choice when the room saves underneath the open panel.
  useEffect(() => {
    setDraft(draftOf(access))
  }, [access])
  const dirty = !sameChoice(draft, access)
  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }))
  function submit() {
    if (!dirty) {
      announce('Nothing changed.')
      return
    }
    const changed = save(accessChoice(draft))
    if (!changed) {
      announce('Nothing changed.')
      return
    }
    announce('Accessibility saved. Undo is in History.')
    heading.current?.focus()
  }
  return (
    <section aria-labelledby="settings-access">
      <h3 id="settings-access" ref={heading} tabIndex={-1}>
        Accessibility
      </h3>
      <p>These change how this subject looks and moves. Nothing here is sent to the teacher.</p>
      <Choice
        legend="Text size"
        value={draft.textSize}
        set={(textSize) => change({ textSize })}
        options={[
          ['standard', 'Standard'],
          ['large', 'Large'],
          ['larger', 'Larger'],
        ]}
      />
      <Choice
        legend="Spacing"
        value={draft.spacing}
        set={(spacing) => change({ spacing })}
        options={[
          ['standard', 'Standard'],
          ['roomy', 'Roomier'],
        ]}
        description="More space between lines and words, without changing the typeface."
      />
      <Choice
        legend="Line length"
        value={draft.measure}
        set={(measure) => change({ measure })}
        options={[
          ['standard', 'Standard'],
          ['narrow', 'Narrow'],
        ]}
        description="Narrow keeps explanations to a shorter reading line."
      />
      <fieldset className="settings-group">
        <legend>Reading</legend>
        <label className="settings-pack">
          <input
            type="checkbox"
            checked={draft.lineFocus}
            onChange={(event) => change({ lineFocus: event.target.checked })}
          />
          <span>Line focus</span>
        </label>
        <small className="access-hint">
          Dims the other lines while you read. Tab into a paragraph to bring it forward.
        </small>
      </fieldset>
      <Choice
        legend="Motion"
        value={draft.motion}
        set={(motion) => change({ motion })}
        options={[
          ['system', 'Follow the system'],
          ['reduced', 'Reduce motion'],
        ]}
        description="Reduce turns off card and sprite movement in this room. Follow the system respects your Mac setting."
      />
      <fieldset className="settings-group">
        <legend>Clocks</legend>
        <label className="settings-pack">
          <input
            type="checkbox"
            checked={draft.clock}
            onChange={(event) => change({ clock: event.target.checked })}
          />
          <span>Show clocks and timers</span>
        </label>
        <small className="access-hint">Turn this off if counting time makes studying harder. Nothing is timed.</small>
      </fieldset>
      <div className="access-preview" data-testid="access-preview" {...accessData(draft)} aria-hidden="true">
        <p>The derivative is the slope of the tangent line at a point.</p>
        <p>Read one line at a time; the next idea waits until you are ready.</p>
      </div>
      <div className="study-line">
        <button type="button" className="primary" disabled={!dirty} onClick={submit}>
          Save accessibility
        </button>
      </div>
    </section>
  )
}
