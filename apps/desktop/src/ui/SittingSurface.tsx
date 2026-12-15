import { useState, type ReactNode } from 'react'
import type { Item, SittingRun, Subject } from '../contracts'
import { subjectItems } from '../app'
import { Modal } from './StudySetup'

// What a later lane renders inside the sitting's question slot. The sitting surface owns
// the frame, the count, and Submit/Abandon; the questions live in the marked region.
export type SittingQuestionSlot = {
  data: Subject
  sitting: SittingRun
  /** The served items, in sitting order. */
  items: Item[]
  answer(itemId: string, input: string): void
  flag(itemId: string, flagged?: boolean): void
  toggleClock(): void
}

export type SittingSurfaceProps = {
  data: Subject
  sitting: SittingRun
  answer(itemId: string, input: string): void
  flag(itemId: string, flagged?: boolean): void
  toggleClock(): void
  onSubmit(): void
  onAbandon(): void
  /** The question slot: a later UI lane supplies the served questions here. */
  renderQuestions?: (slot: SittingQuestionSlot) => ReactNode
}

export function SittingSurface({
  data,
  sitting,
  answer,
  flag,
  toggleClock,
  onSubmit,
  onAbandon,
  renderQuestions,
}: SittingSurfaceProps) {
  const [confirming, setConfirming] = useState<'submit' | 'abandon'>()
  const byId = new Map(subjectItems(data).map((item) => [item.id, item]))
  const items = sitting.itemIds.flatMap((id) => {
    const item = byId.get(id)
    return item ? [item] : []
  })
  const count = sitting.itemIds.length
  const slot: SittingQuestionSlot = { data, sitting, items, answer, flag, toggleClock }

  return (
    <section
      className="sitting-surface"
      aria-labelledby="sitting-heading"
      style={{ maxWidth: 860, margin: '24px auto', padding: 24 }}
    >
      <header className="sitting-head">
        <div>
          <h1 id="sitting-heading">Exam sitting</h1>
          <p>
            {count} {count === 1 ? 'question' : 'questions'}
          </p>
        </div>
        <div className="study-line">
          <button type="button" className="primary" onClick={() => setConfirming('submit')}>
            Submit
          </button>
          <button type="button" className="outline" onClick={() => setConfirming('abandon')}>
            Abandon
          </button>
        </div>
      </header>
      <section className="sitting-questions" aria-label="Questions" data-sitting-questions>
        {renderQuestions ? (
          renderQuestions(slot)
        ) : (
          <p className="sitting-slot-note">Questions will appear here.</p>
        )}
      </section>
      {confirming === 'submit' && (
        <Modal title="Submit the sitting?" close={() => setConfirming(undefined)}>
          <p>Your answers will be judged and the sitting will end.</p>
          <div className="study-line">
            <button type="button" onClick={() => setConfirming(undefined)}>
              Keep working
            </button>
            <button type="button" className="primary" onClick={onSubmit}>
              Submit sitting
            </button>
          </div>
        </Modal>
      )}
      {confirming === 'abandon' && (
        <Modal title="Abandon the sitting?" close={() => setConfirming(undefined)}>
          <p>This sitting will be marked incomplete. Your work is kept.</p>
          <div className="study-line">
            <button type="button" onClick={() => setConfirming(undefined)}>
              Keep working
            </button>
            <button type="button" className="primary" onClick={onAbandon}>
              Abandon sitting
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
