import { useCallback, useEffect, useRef, useState } from 'react'
import { packLabels, type ClassContract, type PackId, type Subject } from '../contracts'
import { packOrder, type Access } from '../app'
import { AccessSettings } from './AccessSettings'
import { Appearance } from './Appearance'
import { ContractSettings, type ContractSaveOutcome } from './ContractSettings'
import { Modal } from './StudySetup'
import './settings.css'

function same(a: readonly PackId[], b: readonly PackId[]) {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

function names(chosen: readonly PackId[]) {
  return chosen.length ? chosen.map((id) => packLabels[id]).join(', ') : 'Core only'
}

// The line follows the boxes as well as what is saved, so an unsaved tick never reads as chosen.
// An absent choice is the legacy subject: the teacher still gets every tool until a list is saved.
function stateOf(saved: readonly PackId[] | undefined, chosen: readonly PackId[]) {
  if (saved !== undefined && same(saved, chosen)) {
    return chosen.length ? 'Chosen: ' + names(chosen) : 'Core only: the teacher gets no pack tools.'
  }
  if (saved === undefined && !chosen.length) return 'Not chosen yet: the teacher gets every tool.'
  return 'Not saved yet: ' + names(chosen) + '.'
}

// One Settings surface per subject. Sections are added here, so a later change to the
// class contract, review or accessibility settings does not invent another dialog.
export function SubjectSettings({
  data,
  close,
  save,
  saveContract = () => ({ changed: false }),
  saveAccess = () => false,
  askInterview,
}: {
  data: Subject
  close: () => void
  save: (packs: PackId[] | undefined) => void
  saveContract?: (contract: Omit<ClassContract, 'updatedAt'>) => ContractSaveOutcome
  saveAccess?: (access: Access | undefined) => boolean
  askInterview?: (signal: AbortSignal) => Promise<string>
}) {
  const [chosen, setChosen] = useState<PackId[]>(data.packs ?? [])
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const [note, setNote] = useState('')
  const [interviewProposal, setInterviewProposal] = useState<'ready' | 'asking'>()
  const interviewTurn = useRef<AbortController>(null)
  useEffect(() => () => interviewTurn.current?.abort(), [])
  async function proposeInterview() {
    if (!askInterview || interviewTurn.current) return
    const turn = new AbortController()
    interviewTurn.current = turn
    setNote('')
    setInterviewProposal('asking')
    try {
      const reply = (await askInterview(turn.signal)).trim()
      if (turn.signal.aborted) return
      setInterviewProposal(reply === 'interview' ? 'ready' : undefined)
      if (reply !== 'interview') setNote(reply === 'none'
        ? 'The teacher didn’t suggest Interview for this subject.'
        : 'The teacher’s suggestion couldn’t be read. Try again.')
    } catch (problem) {
      if (!turn.signal.aborted) {
        setInterviewProposal(undefined)
        setNote(typeof problem === 'string' ? problem : 'The teacher didn’t answer. Try again.')
      }
    } finally {
      interviewTurn.current = null
    }
  }
  const [contractEditing, setContractEditing] = useState(false)
  const [discardContract, setDiscardContract] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  const done = useRef<HTMLButtonElement>(null)
  const warning = useRef<HTMLButtonElement>(null)
  // The contract panel reports its own unsaved state; a save that brings it back in
  // line also closes any discard question that was already open.
  const setContractDirty = useCallback((dirty: boolean) => {
    setContractEditing(dirty)
    if (!dirty) setDiscardContract(false)
  }, [])
  // The panel stays open while the room saves, so a list that changes underneath it must show
  // in the boxes rather than leave a stale tick behind.
  useEffect(() => {
    setChosen(data.packs ?? [])
  }, [data.packs])
  useEffect(() => {
    if (confirmEmpty) warning.current?.focus()
  }, [confirmEmpty])
  // A legacy subject with nothing ticked has nothing to write, so every save compares the boxes
  // with what is saved: an unsaved list, or a list where the learner ticked something.
  const dirty = !same(data.packs ?? [], chosen)
  const legacy = data.packs === undefined
  function toggle(id: PackId) {
    setConfirmEmpty(false)
    setNote('')
    setChosen((current) =>
      current.includes(id) ? current.filter((p) => p !== id) : packOrder.filter((p) => p === id || current.includes(p)),
    )
  }
  function dismissWarning() {
    setConfirmEmpty(false)
    first.current?.focus()
  }
  function saved(packs: PackId[] | undefined, message: string) {
    save(packs)
    setConfirmEmpty(false)
    setNote(message)
    // The button that was just pressed can disappear with the warning, so focus a stable control.
    done.current?.focus()
  }
  return (
    <Modal
      title="Subject settings"
      close={close}
      className="subject-settings"
      initialFocus={first}
      onCancel={() => {
        if (confirmEmpty) return dismissWarning()
        if (discardContract) return close()
        if (contractEditing) {
          setDiscardContract(true)
          return
        }
        close()
      }}
    >
      <section aria-labelledby="settings-packs">
        <h3 id="settings-packs">Packs</h3>
        <p>Packs decide which tools and teacher instructions this subject uses. Turning one off deletes nothing.</p>
        <p className="settings-state">{stateOf(data.packs, chosen)}</p>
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
        {askInterview && !chosen.includes('interview') && (
          <div className="settings-warning">
            {interviewProposal === 'ready' ? (
              <>
                <p role="status">The teacher suggests Interview for practice interviews, stories and coding retries.</p>
                <button type="button" onClick={() => {
                  toggle('interview')
                  setInterviewProposal(undefined)
                  setNote('Interview selected. Choose Save packs to confirm.')
                }}>Select Interview</button>
              </>
            ) : (
              <>
                <button type="button" disabled={interviewProposal === 'asking'} onClick={() => void proposeInterview()}>
                  Ask teacher about the Interview pack
                </button>
                <p>{interviewProposal === 'asking' ? 'Waiting for the teacher…' : 'This shares the subject name and goal.'}</p>
              </>
            )}
          </div>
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
        {confirmEmpty && (
          <div className="settings-warning" role="alert">
            <p>
              Saving no packs means core only: your teacher gets no pack tools or instructions. Turning a pack off deletes
              nothing, and you can choose packs again here.
            </p>
            <div className="study-line">
              <button type="button" className="outline" ref={warning} onClick={dismissWarning}>
                Choose again
              </button>
              <button type="button" className="primary" onClick={() => saved([], 'Packs saved: core only. Undo is in History.')}>
                Save core only
              </button>
            </div>
          </div>
        )}
        <div className="study-line">
          <button type="button" className="outline" ref={done} onClick={close}>
            Done
          </button>
          {data.packs !== undefined && (
            <button
              type="button"
              className="outline"
              onClick={() => saved(undefined, 'Packs saved: the teacher gets every tool. Undo is in History.')}
            >
              Give the teacher every tool
            </button>
          )}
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
      <section aria-labelledby="settings-appearance">
        <h3 id="settings-appearance">Appearance</h3>
        <Appearance />
      </section>
      <ContractSettings
        contract={data.contract}
        save={saveContract}
        announce={setNote}
        setDirty={setContractDirty}
        confirming={discardContract}
        keepEditing={() => setDiscardContract(false)}
        discard={close}
      />
      <AccessSettings access={data.access} save={saveAccess} announce={setNote} />
      <p className="settings-note" role="status" aria-live="polite">
        {note}
      </p>
    </Modal>
  )
}
