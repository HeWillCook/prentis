import { useEffect } from 'react'
import { BookOpen, X } from 'lucide-react'
import type { BankEntry } from '../contracts'
import { MathText } from './MathText'
import './bank-lookup.css'

// A bank entry read beside an answer, never typed into it. It is not a dialog: the learner
// keeps typing where they were, and Escape or Close returns focus there.
export function BankLookup({
  entry,
  counts,
  at,
  close,
}: {
  entry: BankEntry
  /** Whether this lookup counts as help for the attempt (it does unless the exam provides it). */
  counts: boolean
  /** Where to sit: beside the answer field, in viewport coordinates. */
  at?: { top: number; left: number }
  close: () => void
}) {
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close])
  return (
    <aside
      className="bank-lookup"
      role="complementary"
      aria-label={'Bank · ' + entry.title}
      style={at ? { top: at.top, left: at.left } : undefined}
    >
      <div className="bank-lookup-head">
        <BookOpen aria-hidden="true" />
        <strong>
          <MathText>{entry.title}</MathText>
        </strong>
        <button type="button" className="icon" aria-label="Close reference" onClick={close}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="bank-lookup-body">
        <MathText>{entry.body}</MathText>
      </div>
      {!!entry.symbols?.length && (
        <dl className="bank-lookup-symbols">
          {entry.symbols.map((symbol) => (
            <div key={symbol.symbol}>
              <dt>
                <MathText>{symbol.symbol}</MathText>
              </dt>
              <dd>
                <MathText>{symbol.meaning}</MathText>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {entry.appliesWhen && (
        <p className="bank-lookup-when">
          <span>Applies when</span> <MathText>{entry.appliesWhen}</MathText>
        </p>
      )}
      <small className="bank-lookup-source">{entry.source.label}</small>
      {counts && (
        <small className="bank-lookup-note" role="status">
          Looked up: counts as with reference.
        </small>
      )}
    </aside>
  )
}
