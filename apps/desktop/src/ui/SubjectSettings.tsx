import { useEffect, useRef, useState } from 'react'
import { packLabels, type PackId, type Subject } from '../contracts'
import { packOrder } from '../app'
import { Modal } from './StudySetup'
import './settings.css'

function same(a: readonly PackId[] | undefined, b: readonly PackId[]) {
  if (a === undefined) return false
  return a.length === b.length && a.every((id, i) => id === b[i])
}

function stateOf(saved: readonly PackId[] | undefined) {
  if (saved === undefined) return 'Not chosen yet: the teacher gets every tool.'
  if (!saved.length) return 'Core only: the teacher gets no pack tools.'
  return 'Chosen: ' + saved.map((id) => packLabels[id]).join(', ')
}

// One Settings surface per subject. Sections are added here, so a later change to the
// class contract, review or accessibility settings does not invent another dialog.
export function SubjectSettings({
  data,
  close,
  save,
}: {
  data: Subject
  close: () => void
  save: (packs: PackId[] | undefined) => void
}) {
  const [chosen, setChosen] = useState<PackId[]>(data.packs ?? [])
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const [note, setNote] = useState('')
  const first = useRef<HTMLInputElement>(null)
  const warning = useRef<HTMLButtonElement>(null)
  // A web view may not turn Escape into a dialog cancel, so the panel closes itself and
  // Modal returns focus to whatever the learner was using before it opened.
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      close()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [close])
  useEffect(() => {
    if (confirmEmpty) warning.current?.focus()
  }, [confirmEmpty])
  // A legacy subject has no list at all, so even core only is a change worth confirming.
  const dirty = data.packs === undefined || !same(data.packs, chosen)
  const legacy = data.packs === undefined
  function toggle(id: PackId) {
    setConfirmEmpty(false)
    setNote('')
    setChosen((current) =>
      current.includes(id) ? current.filter((p) => p !== id) : packOrder.filter((p) => p === id || current.includes(p)),
    )
  }
  function saved(packs: PackId[], message: string) {
    save(packs)
    setConfirmEmpty(false)
    setNote(message)
  }
  return (
    <Modal title="Subject settings" close={close} className="subject-settings">
      <section aria-labelledby="settings-packs">
        <h3 id="settings-packs">Packs</h3>
        <p>Packs decide which tools and teacher instructions this subject uses. Turning one off deletes nothing.</p>
        <p className="settings-state">{stateOf(data.packs)}</p>
        {legacy && !chosen.length && (
          <button
            type="button"
            className="outline settings-choose"
            onClick={() => {
              first.current?.focus()
              setNote('Choose the packs this subject uses, then save. Nothing is sent to your teacher.')
            }}
          >
            Choose packs
          </button>
        )}
        <fieldset className="settings-packs">
          <legend>Packs this subject uses</legend>
          {packOrder.map((id) => (
            <label key={id} className="settings-pack">
              <input
                ref={id === packOrder[0] ? first : undefined}
                type="checkbox"
                checked={chosen.includes(id)}
                onChange={() => toggle(id)}
              />
              <span>{packLabels[id]}</span>
            </label>
          ))}
        </fieldset>
        <p className="settings-note" role="status" aria-live="polite">
          {note}
        </p>
        {confirmEmpty && (
          <div className="settings-warning" role="alert">
            <p>
              Saving no packs means core only: your teacher gets no pack tools or instructions. Turning a pack off deletes
              nothing, and you can choose packs again here.
            </p>
            <div className="study-line">
              <button type="button" className="outline" ref={warning} onClick={() => setConfirmEmpty(false)}>
                Choose again
              </button>
              <button type="button" className="primary" onClick={() => saved([], 'Packs saved: core only. Undo is in History.')}>
                Save core only
              </button>
            </div>
          </div>
        )}
        <div className="study-line">
          <button type="button" className="outline" onClick={close}>
            Done
          </button>
          <button
            type="button"
            className="primary"
            disabled={!dirty}
            onClick={() => {
              if (!chosen.length) {
                setNote('')
                setConfirmEmpty(true)
                return
              }
              saved(chosen, 'Packs saved. Undo is in History.')
            }}
          >
            Save packs
          </button>
        </div>
      </section>
    </Modal>
  )
}
